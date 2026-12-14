import { hash, type Call } from "starknet";
import type { Beast } from "../engine/beast";
import { affixes, claimableKill, describeBeast } from "../engine/beasts";
import { SLOTS, encodePacket, type Action } from "../engine/codec";
import { decode, fromSnapshot, replayLocal, step, toSnapshot } from "../engine/core/engine";
import { itemOf } from "../engine/items";
import { plan } from "../engine/policy";
import { applyStrategyRules } from "../engine/rules";
import { ensureSettingsLoaded } from "../engine/settings";
import { pinSpecials } from "../engine/specials";
import { describe, shape, slewNamed, type Chain, type Game, type Snapshot, type State } from "../engine/state";
import type {
  BeastRecord,
  BeastTier,
  DungeonMode,
  GasTelemetry,
  GearItem,
  MissionType,
  RunRecord,
  SeatActionLog,
  SeatState,
  StrategyConfig,
  SurvivingRunToken,
} from "../types/agent";
import {
  DUNGEONS,
  GAME_CORE,
  SETTLE_CHUNK,
  SETTLE_MAX_PACKETS,
  bagOf,
  dungeonOf,
  hex,
  shortGameId,
  type DungeonConfig,
} from "./contracts";
import {
  createAccount,
  createProvider,
  fetchHeldBeastTokenIds,
  fetchLiveGas,
  fetchStrkBalance,
  returnGameNfts,
  sweepAllBeasts,
} from "./starknetClient";

const ACTION_COMMITTED = hash.getSelectorFromName("ActionCommitted");
const LIVE_CHECK_MOVES = 100;
const AUDIT_INTERVAL = 25;
const MAX_SEAT_REJECTIONS = 3;
const GAS_SPIKE_WAIT_MS = 15_000;
const ROUND_PACE_MS = 1_500;
const INCLUSION_TIMEOUT_MS = 180_000;

export interface QueuedMissionGame {
  rawId: string;
  mission: MissionType;
  targetLevel: number;
}

export interface LiveRunnerStartParams {
  rpcUrl: string;
  automationAddress: string;
  privateKey: string;
  destinationAddress: string;
  destinationValid: boolean;
  strategy: StrategyConfig;
  queue: QueuedMissionGame[];
}

export type RunnerWorkerEvent =
  | { type: "seats"; seats: SeatState[] }
  | { type: "status"; text: string }
  | { type: "gas"; gas: GasTelemetry }
  | { type: "runComplete"; run: RunRecord; finishedRawId: string }
  | { type: "beastCaptured"; beasts: BeastRecord[] }
  | { type: "beastsSwept"; count: number; txHash: string }
  | { type: "survivingReady"; token: SurvivingRunToken }
  | {
      type: "survivingReturned";
      rawId: string;
      gameId: number;
      txHash: string;
      batchSize?: number;
    }
  | { type: "balanceRefresh" }
  | { type: "stopped"; reason: string };

export type RunnerWorkerCommand =
  | ({ type: "start" } & LiveRunnerStartParams)
  | { type: "pause" }
  | { type: "resume" }
  | { type: "stop" }
  | { type: "updateStrategy"; strategy: StrategyConfig };

interface NamedKillEntry {
  encounterXp: number;
  killBlock: bigint;
  beast: Beast;
}

interface SeatRuntime {
  seatIndex: number;
  rawId: string;
  shortId: number;
  dungeon: DungeonMode;
  bagId?: number;
  mission: MissionType;
  targetLevel: number;
  startedAt: string;
  game: Game;
  state: State;
  strkSpent: number;
  namedKills: NamedKillEntry[];
  claimedCount: number;
  rejections: number;
  status: SeatState["status"];
  lastAction: string;
  winProb?: number;
  fleeProb?: number;
  decisionReason: string;
  recentLogs: SeatActionLog[];
  lastEncounterKey?: string;
  lastEncounterMaxHp: number;
  lastTxHash: string;
}

interface IncludedReceipt {
  block_number: number | bigint;
  block_hash: string;
  actual_fee?: { amount?: string | bigint };
}

function randomBytesHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomBrowserHash(): string {
  return "0x" + randomBytesHex(31);
}

function randomNonce64(): bigint {
  return BigInt("0x" + randomBytesHex(8));
}

function decodeRevertReason(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  const hexes = [...text.matchAll(/revert_error":"([^"]+)"/g)].flatMap((m) =>
    m[1].split(/,\s*/)
  );
  const words = hexes
    .map((h) => {
      if (!/^0x[0-9a-f]+$/i.test(h)) return h;
      const body = h.slice(2).padStart(h.length % 2 ? h.length + 1 : h.length, "0");
      let out = "";
      for (let i = 0; i < body.length; i += 2) {
        const code = parseInt(body.slice(i, i + 2), 16);
        if (code >= 0x20 && code <= 0x7e) out += String.fromCharCode(code);
      }
      return out;
    })
    .filter((w) => w && w !== "ENTRYPOINT_FAILED");
  return words.length ? words.join("; ") : text.slice(0, 240);
}

const startCache = new Map<string, Snapshot>();

async function waitForReceiptDetails(
  rpcUrl: string,
  txHash: string
): Promise<IncludedReceipt> {
  const provider = createProvider(rpcUrl);
  const deadline = Date.now() + INCLUSION_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const receipt = await provider.getTransactionReceipt(txHash).catch(() => undefined);
    if (receipt?.isSuccess() && "block_hash" in receipt.value && receipt.value.block_hash) {
      return receipt.value as unknown as IncludedReceipt;
    }
    if (receipt && (receipt.isReverted() || receipt.isError())) {
      throw new Error(`Transaction ${txHash} reverted on Starknet.`);
    }
    await new Promise((r) => setTimeout(r, 3_000));
  }
  throw new Error(`Transaction ${txHash} timed out waiting for block inclusion.`);
}

async function readTranscript(
  rpcUrl: string,
  id: string
): Promise<{ packets: bigint[]; chain: Chain }> {
  const provider = createProvider(rpcUrl);
  const fromRes = await provider.callContract({
    contractAddress: GAME_CORE,
    entrypoint: "minted_at_block_number",
    calldata: [id],
  });
  const fromBlock = Number(fromRes[0] ?? 0);
  const packets: bigint[] = [];
  const chain: Chain = { blocks: [], hashes: [], rolling: 0n };

  for (let token: string | undefined, first = true; first || token; first = false) {
    const page = await provider.getEvents({
      address: GAME_CORE,
      keys: [[ACTION_COMMITTED], [id]],
      from_block: { block_number: fromBlock },
      to_block: "latest",
      chunk_size: 500,
      continuation_token: token,
    });
    for (const e of page.events) {
      const count = Number(e.data[0] ?? 0);
      for (const packet of e.data.slice(1, 1 + count)) {
        packets.push(BigInt(packet));
        chain.blocks.push(BigInt(e.block_number ?? 0));
        chain.hashes.push(e.block_hash ?? "0x0");
      }
      if (e.data.length > 0) {
        chain.rolling = BigInt(e.data[e.data.length - 1]);
      }
    }
    token = page.continuation_token;
  }

  return { packets, chain };
}

async function readStartOf(rpcUrl: string, id: string): Promise<Snapshot> {
  let cached = startCache.get(id);
  if (!cached) {
    const provider = createProvider(rpcUrl);
    const [overrideRes, replayRes] = await Promise.all([
      provider.callContract({
        contractAddress: GAME_CORE,
        entrypoint: "get_start_override",
        calldata: [id],
      }),
      provider.callContract({
        contractAddress: GAME_CORE,
        entrypoint: "replay_transcript",
        calldata: [id, "0", "0", "0", "0"],
      }),
    ]);
    const specials = overrideRes[2] ?? "0x0";
    const { decodeAdventurer, decodeBag } = await import("../engine/codec");
    const adventurer = decodeAdventurer(BigInt(replayRes[3]));
    cached = {
      adventurer,
      bag: decodeBag(BigInt(replayRes[4])),
      over: false,
      specials,
    };
    startCache.set(id, cached);
  }
  pinSpecials(id, cached.specials ?? 0n);
  return cached;
}

async function auditReplay(rpcUrl: string, game: Game): Promise<string | undefined> {
  if (!game.chain || game.packets.length === 0) return undefined;
  const provider = createProvider(rpcUrl);
  const { decodeAdventurer, decodeBag } = await import("../engine/codec");
  const blocks = game.packets.map((_, i) => game.chain!.blocks[i].toString());
  const luckHashes = game.chain.hashes;
  const calldata = [
    game.id,
    String(game.packets.length),
    ...game.packets.map(String),
    String(blocks.length),
    ...blocks,
    String(luckHashes.length),
    ...luckHashes,
    "0",
  ];
  try {
    const out = await provider.callContract({
      contractAddress: GAME_CORE,
      entrypoint: "replay_transcript",
      calldata,
    });
    const adv = decodeAdventurer(BigInt(out[3]));
    const bag = decodeBag(BigInt(out[4]));
    const contractOver = adv.health === 0 && game.packets.length > 0;
    const contractSnap = { adventurer: adv, bag, over: contractOver };
    const local = replayLocal(game.start, game.id, game.packets, luckHashes);
    const same =
      JSON.stringify([local.adventurer, local.bag]) ===
      JSON.stringify([contractSnap.adventurer, contractSnap.bag]);
    return same
      ? undefined
      : `move ${game.packets.length} drift: contract HP ${contractSnap.adventurer.health} vs local ${local.adventurer.health}`;
  } catch (err) {
    const msg = decodeRevertReason(err);
    if (/out of gas/i.test(msg)) return undefined;
    throw err;
  }
}

async function simulateCalls(
  rpcUrl: string,
  sender: string,
  txs: Call[][]
): Promise<{ revert: string | null }[]> {
  const provider = createProvider(rpcUrl);
  const nonce = BigInt(await provider.getNonceForAddress(sender));
  const none = { max_amount: "0x0", max_price_per_unit: "0x0" };
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "starknet_simulateTransactions",
      params: {
        block_id: "latest",
        simulation_flags: ["SKIP_VALIDATE", "SKIP_FEE_CHARGE"],
        transactions: txs.map((calls, i) => ({
          type: "INVOKE",
          version: "0x3",
          sender_address: sender,
          calldata: [
            hex(BigInt(calls.length)),
            ...calls.flatMap((c) => [
              c.contractAddress,
              hash.getSelectorFromName(c.entrypoint),
              hex(BigInt((c.calldata as string[]).length)),
              ...(c.calldata as string[]),
            ]),
          ],
          signature: [],
          nonce: hex(nonce + BigInt(i)),
          resource_bounds: { l1_gas: none, l2_gas: none, l1_data_gas: none },
          tip: "0x0",
          paymaster_data: [],
          account_deployment_data: [],
          nonce_data_availability_mode: "L1",
          fee_data_availability_mode: "L1",
        })),
      },
    }),
  });
  const body = (await res.json()) as {
    error?: unknown;
    result?: { transaction_trace?: { execute_invocation?: { revert_reason?: string } } }[];
  };
  if (!body.result) {
    throw new Error(`simulation failed: ${JSON.stringify(body.error).slice(0, 200)}`);
  }
  return body.result.map((r) => ({
    revert:
      r.transaction_trace?.execute_invocation?.revert_reason
        ?.replace(/\s+/g, " ")
        .slice(-200) ?? null,
  }));
}

export function buildSettleCalls(
  dungeon: DungeonConfig,
  id: string,
  packets: bigint[],
  blocks: bigint[],
  claims: number[],
  done: number,
  nonce: bigint,
  single = SETTLE_MAX_PACKETS,
  chunk = SETTLE_CHUNK
): Call[][] {
  const claimCalls: Call[] = claims.map((xp) => ({
    contractAddress: dungeon.address,
    entrypoint: dungeon.claim,
    calldata: [id, hex(BigInt(xp))],
  }));
  const span = (from: number, to: number) =>
    [packets, blocks].flatMap((list) => [
      hex(BigInt(to - from)),
      ...list.slice(from, to).map(hex),
    ]);
  const gameCall = (entrypoint: string, calldata: string[]): Call => ({
    contractAddress: GAME_CORE,
    entrypoint,
    calldata: [id, ...calldata],
  });
  if (done >= packets.length) return claimCalls.length ? [claimCalls] : [];
  if (done === 0 && packets.length <= single) {
    return [[gameCall("verify_game", span(0, packets.length)), ...claimCalls]];
  }
  const chunks: string[][] = [];
  for (let from = done; from < packets.length; from += chunk) {
    chunks.push([hex(nonce), ...span(from, Math.min(from + chunk, packets.length))]);
  }
  const txs: Call[][] = [
    ...chunks.map((c) => [gameCall("verify_actions", c)]),
    ...chunks.map((c) => [gameCall("apply_actions", c)]),
  ];
  txs[txs.length - 1].push(...claimCalls);
  return txs;
}

function summarizeAction(actions: Action[]): string {
  const last = actions[actions.length - 1];
  const extras = actions.length - 1;
  const base =
    last.type === "attack"
      ? "Attack"
      : last.type === "flee"
        ? "Flee"
        : last.type === "explore"
          ? "Explore"
          : last.type === "equip"
            ? `Equip ${itemOf(last.item)?.name ?? "Gear"}`
            : last.type;
  return extras > 0 ? `${base} (+${extras})` : base;
}

function mapGearSlots(local: Game["local"]): (GearItem | null)[] {
  return SLOTS.map((slot) => {
    const raw = local.adventurer.equipment[slot];
    if (!raw || raw.id === 0) return null;
    const info = itemOf(raw.id);
    if (!info) return null;
    const g = Math.min(20, raw.xp === 0 ? 1 : Math.floor(Math.sqrt(raw.xp)));
    return {
      slot,
      name: info.name,
      tier: info.tier as BeastTier,
      greatness: g,
    };
  });
}

function toSeatState(rt: SeatRuntime): SeatState {
  const { state, game, dungeon } = rt;
  const enc = state.beast ? describeBeast(dungeon, state.beast) : null;
  if (state.beast && enc) {
    const key = `${game.packets.length}:${state.beast.id}:${state.beast.level}:${state.beast.specialPrefix ?? ""}`;
    if (rt.lastEncounterKey !== key) {
      rt.lastEncounterKey = key;
      rt.lastEncounterMaxHp = Math.max(state.beast.health, 1);
    } else {
      rt.lastEncounterMaxHp = Math.max(rt.lastEncounterMaxHp, state.beast.health);
    }
  } else {
    rt.lastEncounterKey = undefined;
    rt.lastEncounterMaxHp = 0;
  }

  return {
    seatIndex: rt.seatIndex,
    gameId: rt.shortId,
    rawId: rt.rawId,
    dungeon,
    bagId: rt.bagId,
    mission: rt.mission,
    targetLevel: rt.mission === "level_grind" ? rt.targetLevel : undefined,
    status: rt.status,
    level: state.level,
    xp: state.xp,
    nextLevelXp: (state.level + 1) ** 2,
    hp: state.health,
    maxHp: state.maxHealth,
    gold: state.gold,
    moves: game.packets.length,
    strkSpent: +rt.strkSpent.toFixed(4),
    namedKills: rt.namedKills.length,
    claimedCount: rt.claimedCount,
    stats: {
      str: state.stats.strength,
      dex: state.stats.dexterity,
      vit: state.stats.vitality,
      int: state.stats.intelligence,
      wis: state.stats.wisdom,
      cha: state.stats.charisma,
    },
    gear: mapGearSlots(game.local),
    encounter:
      state.beast && enc
        ? {
            species: enc.kind,
            prefix: enc.prefix || undefined,
            suffix: enc.suffix || undefined,
            tier: enc.tier,
            level: state.beast.level,
            hp: state.beast.health,
            maxHp: Math.max(rt.lastEncounterMaxHp, state.beast.health),
            attackType: enc.attackType,
            isNamed: Boolean(state.beast.specialPrefix),
            isCollectable: state.beast.isCollectable,
          }
        : null,
    lastAction: rt.lastAction,
    winProb: rt.winProb,
    fleeProb: rt.fleeProb,
    decisionReason: rt.decisionReason,
    recentLogs: rt.recentLogs,
  };
}

export class LiveRunner {
  private emit: (event: RunnerWorkerEvent) => void;
  private running = false;
  private paused = false;
  private stopRequested = false;
  private params: LiveRunnerStartParams | null = null;
  private strategy: StrategyConfig | null = null;
  private seats: SeatRuntime[] = [];
  private finishedList: SeatRuntime[] = [];
  private pendingReturns: SeatRuntime[] = [];
  private queue: QueuedMissionGame[] = [];
  private claimCache = new Map<string, boolean>();
  private rpcErrorStreak = 0;

  constructor(emit: (event: RunnerWorkerEvent) => void) {
    this.emit = emit;
  }

  start(params: LiveRunnerStartParams): void {
    if (this.running) {
      this.stopRequested = false;
      this.paused = false;
      this.params = params;
      this.strategy = params.strategy;

      const byId = new Map(params.queue.map((item) => [item.rawId, item]));
      for (const seat of this.seats) {
        const updated = byId.get(seat.rawId);
        if (updated) {
          seat.mission = updated.mission;
          seat.targetLevel = updated.targetLevel;
        }
      }
      const activeIds = new Set(this.seats.map((s) => s.rawId));
      this.queue = params.queue.filter((item) => !activeIds.has(item.rawId));
      this.emitSeats();
      this.emit({
        type: "status",
        text: `Applied updated live config & queue (${this.queue.length} pending)`,
      });
      return;
    }

    this.params = params;
    this.strategy = params.strategy;
    this.queue = [...params.queue];
    this.seats = [];
    this.finishedList = [];
    this.pendingReturns = [];
    this.running = true;
    this.paused = false;
    this.stopRequested = false;
    this.rpcErrorStreak = 0;
    void this.runLoop();
  }

  updateStrategy(strategy: StrategyConfig): void {
    this.strategy = strategy;
    if (this.running) {
      this.emit({ type: "status", text: "Synced strategy update to live runner" });
    }
    this.emitSeats();
  }

  pause(): void {
    this.paused = true;
    for (const s of this.seats) {
      if (s.status !== "target_reached" && s.status !== "settling") {
        s.status = "paused";
      }
    }
    this.emitSeats();
    this.emit({ type: "status", text: "Runner paused by user" });
  }

  resume(): void {
    this.paused = false;
    for (const s of this.seats) {
      if (s.status === "paused" || s.status === "gas_paused") {
        s.status = s.state.beast ? "combat" : "active";
      }
    }
    this.emitSeats();
    this.emit({ type: "status", text: "Runner resumed" });
  }

  stop(): void {
    this.stopRequested = true;
    this.paused = false;
    this.emit({ type: "status", text: "Stopping gracefully after current step..." });
  }

  private emitSeats(): void {
    if (!this.strategy) return;
    const all = [...this.seats, ...this.finishedList].sort(
      (a, b) => a.seatIndex - b.seatIndex
    );
    this.emit({
      type: "seats",
      seats: all.map((s) => toSeatState(s)),
    });
  }

  private async sleepInterruptible(ms: number): Promise<void> {
    const end = Date.now() + ms;
    while (Date.now() < end && !this.stopRequested) {
      await new Promise((r) => setTimeout(r, Math.min(500, Math.max(0, end - Date.now()))));
    }
  }

  private async openSeat(entry: QueuedMissionGame, seatIndex: number): Promise<SeatRuntime> {
    const { rawId, mission, targetLevel } = entry;
    const params = this.params!;
    const dungeon = dungeonOf(rawId);
    if (!dungeon) throw new Error(`Unknown dungeon for game ${rawId}`);
    await ensureSettingsLoaded(params.rpcUrl, [rawId]);
    const [{ packets, chain }, start] = await Promise.all([
      readTranscript(params.rpcUrl, rawId),
      readStartOf(params.rpcUrl, rawId),
    ]);

    let local = fromSnapshot(start);
    const namedKills: NamedKillEntry[] = [];
    let state = describe(toSnapshot(local), rawId);

    for (let i = 0; i < packets.length; i++) {
      const packet = packets[i];
      const blockHash = chain.hashes[i];
      const actions = decode(packet);
      const lastMove = actions[actions.length - 1]?.type ?? "";
      const before = state;
      local = step(local, rawId, packet, blockHash);
      state = describe(toSnapshot(local), rawId);
      if (before.beast && slewNamed(before, state, lastMove)) {
        namedKills.push({
          encounterXp: before.xp,
          killBlock: chain.blocks[i],
          beast: before.beast,
        });
      }
    }

    const game: Game = { id: rawId, seed: 0, packets, start, local, chain };
    const bagId = dungeon === "lootBag" ? bagOf(rawId) : undefined;
    const shortId = shortGameId(rawId);

    return {
      seatIndex,
      rawId,
      shortId,
      dungeon,
      bagId,
      mission,
      targetLevel,
      startedAt: new Date().toLocaleTimeString(),
      game,
      state,
      strkSpent: 0,
      namedKills,
      claimedCount: 0,
      rejections: 0,
      status: state.beast ? "combat" : "active",
      lastAction: packets.length ? `Resumed (${packets.length} moves)` : "Initialized",
      decisionReason: "Loaded on-chain state cleanly",
      recentLogs: (local.log ?? []).slice(-8).map((line, idx) => ({
        move: packets.length,
        action: "Resume",
        detail: line,
        outcome: idx === 0 ? "neutral" : "good",
        timestamp: new Date().toLocaleTimeString(),
      })),
      lastEncounterMaxHp: state.beast?.health ?? 0,
      lastTxHash: "",
    };
  }

  private async markCollectable(rt: SeatRuntime): Promise<void> {
    const b = rt.state.beast;
    if (!b?.specialPrefix || !this.params) return;
    const a = affixes(rt.dungeon, b);
    const ck = `${rt.dungeon}:${a.species}:${a.prefix}:${a.suffix}`;
    if (!this.claimCache.has(ck)) {
      const block = rt.game.chain?.blocks.at(-1) ?? 0n;
      const open = await claimableKill(
        this.params.rpcUrl,
        rt.dungeon,
        this.params.automationAddress,
        a,
        block
      ).catch(() => true);
      this.claimCache.set(ck, open);
    }
    b.isCollectable = this.claimCache.get(ck)!;
  }

  private pushSeatLog(rt: SeatRuntime, log: SeatActionLog): void {
    rt.recentLogs = [...rt.recentLogs.slice(-11), log];
  }

  private async handleTargetReached(rt: SeatRuntime): Promise<void> {
    const params = this.params!;
    const strategy = this.strategy!;
    const reachedAt = new Date().toLocaleTimeString();
    rt.status = "target_reached";
    rt.lastAction = `Target Lv. ${rt.targetLevel} Reached`;
    rt.decisionReason = `Reached Lv. ${rt.state.level} safely with ${rt.state.health}/${rt.state.maxHealth} HP`;
    this.pushSeatLog(rt, {
      move: rt.game.packets.length,
      action: "Target Reached",
      detail: rt.decisionReason,
      outcome: "good",
      timestamp: reachedAt,
    });

    if (!this.finishedList.some((f) => f.rawId === rt.rawId)) {
      this.finishedList.push(rt);
    }
    this.emit({
      type: "survivingReady",
      token: {
        gameId: rt.shortId,
        rawId: rt.rawId,
        dungeon: rt.dungeon,
        bagId: rt.bagId,
        level: rt.state.level,
        hp: rt.state.health,
        maxHp: rt.state.maxHealth,
        gold: rt.state.gold,
        targetLevel: rt.targetLevel,
        reachedAt,
      },
    });
    this.emitSeats();

    if (strategy.autoReturnSurviving && params.destinationValid && params.destinationAddress) {
      if (!this.pendingReturns.some((r) => r.rawId === rt.rawId)) {
        this.pendingReturns.push(rt);
      }
      const batchLimit = Math.max(1, strategy.returnBatchSize || 4);
      const moreLevelGrindsRemaining =
        this.seats.some((s) => s.mission === "level_grind") ||
        this.queue.some((q) => q.mission === "level_grind");

      if (this.pendingReturns.length >= batchLimit || !moreLevelGrindsRemaining) {
        await this.flushPendingReturns();
      } else {
        rt.lastAction = "Queued for Return";
        this.emitSeats();
        this.emit({
          type: "status",
          text: `Level ${rt.state.level} reached on #${rt.shortId}; queued for batch return (${this.pendingReturns.length}/${batchLimit})`,
        });
      }
    }
  }

  private async flushPendingReturns(): Promise<void> {
    const params = this.params;
    const batch = [...this.pendingReturns];
    this.pendingReturns = [];
    if (batch.length === 0 || !params?.destinationValid || !params.destinationAddress) {
      return;
    }

    for (const rt of batch) {
      rt.status = "settling";
      rt.lastAction = batch.length > 1 ? "Batch Returning..." : "Returning NFT...";
    }
    this.emitSeats();
    this.emit({
      type: "status",
      text:
        batch.length > 1
          ? `Returning ${batch.length} surviving game NFTs in 1 multicall tx...`
          : `Level ${batch[0].state.level} reached on #${batch[0].shortId}; returning NFT to your Loot Survivor account...`,
    });

    try {
      const res = await returnGameNfts(
        params.rpcUrl,
        params.privateKey,
        params.automationAddress,
        params.destinationAddress,
        batch.map((r) => r.rawId)
      );
      const perGameFee = +(0.04 / Math.max(1, batch.length)).toFixed(4);
      const returnedIds = new Set(batch.map((r) => r.rawId));
      this.finishedList = this.finishedList.filter((f) => !returnedIds.has(f.rawId));

      batch.forEach((rt, idx) => {
        rt.lastTxHash = res.txHash;
        const runRecord: RunRecord = {
          id: rt.shortId,
          rawId: rt.rawId,
          startedAt: rt.startedAt,
          dungeon: rt.dungeon,
          bagId: rt.bagId,
          mission: "level_grind",
          targetLevel: rt.targetLevel,
          outcome: "returned",
          level: rt.state.level,
          moves: rt.game.packets.length,
          gameplayStrk: +rt.strkSpent.toFixed(4),
          settlementStrk: perGameFee,
          totalStrk: +(rt.strkSpent + perGameFee).toFixed(4),
          namedSlain: rt.namedKills.length,
          claimed: 0,
          beasts: [],
          ending: `Reached Lv. ${rt.state.level} safely (${rt.state.health}/${rt.state.maxHealth} HP). ${
            batch.length > 1
              ? `Batch-returned (${batch.length} in 1 tx)`
              : "Returned"
          } to your wallet.`,
          txHash: res.txHash,
        };
        this.emit({ type: "runComplete", run: runRecord, finishedRawId: rt.rawId });
        this.emit({
          type: "survivingReturned",
          rawId: rt.rawId,
          gameId: rt.shortId,
          txHash: res.txHash,
          batchSize: idx === 0 ? batch.length : 0,
        });
      });

      this.emitSeats();
      this.emit({ type: "balanceRefresh" });
    } catch (err) {
      for (const rt of batch) {
        rt.status = "target_reached";
        rt.lastAction = "Target Reached (Return Failed)";
        if (!this.finishedList.some((f) => f.rawId === rt.rawId)) {
          this.finishedList.push(rt);
        }
      }
      this.emitSeats();
      this.emit({
        type: "status",
        text: `Batch auto-return failed: ${decodeRevertReason(err)}. Available in Wallet tab.`,
      });
    }
  }

  private async settleDeadSeat(rt: SeatRuntime, endingReason: string): Promise<void> {
    const params = this.params!;
    const strategy = this.strategy!;
    const provider = createProvider(params.rpcUrl);
    const account = createAccount(params.rpcUrl, params.automationAddress, params.privateKey);

    rt.status = "settling";
    rt.lastAction = "Checking Claims";
    this.emitSeats();

    // Deduplicate named kills matching CLI bot logic
    const seenKeys = new Set<string>();
    const uniqueKills = rt.namedKills.filter((k) => {
      const a = affixes(rt.dungeon, k.beast);
      const key = `${a.species}:${a.prefix}:${a.suffix}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    const claimableEntries: { xp: number; beast: Beast }[] = [];
    for (const k of uniqueKills) {
      const a = affixes(rt.dungeon, k.beast);
      const ok = await claimableKill(
        params.rpcUrl,
        rt.dungeon,
        params.automationAddress,
        a,
        k.killBlock
      ).catch(() => false);
      if (ok) claimableEntries.push({ xp: k.encounterXp, beast: k.beast });
    }

    let settlementStrk = 0;
    let lastSettleTx = rt.lastTxHash;
    const capturedBeasts: BeastRecord[] = [];
    const runBeasts: RunRecord["beasts"] = [];

    if (claimableEntries.length > 0 && rt.game.chain) {
      this.emit({
        type: "status",
        text: `Settling #${rt.shortId} (${claimableEntries.length} claimable beast${claimableEntries.length > 1 ? "s" : ""})...`,
      });
      try {
        const [verifiedRes, checkpointRes] = await Promise.all([
          provider.callContract({
            contractAddress: GAME_CORE,
            entrypoint: "is_verified",
            calldata: [rt.rawId],
          }),
          provider.callContract({
            contractAddress: GAME_CORE,
            entrypoint: "get_replay_checkpoint",
            calldata: [rt.rawId],
          }),
        ]);
        const done =
          BigInt(verifiedRes[0] ?? 0) === 1n
            ? rt.game.packets.length
            : Number(checkpointRes[3] ?? 0);
        const txs = buildSettleCalls(
          DUNGEONS[rt.dungeon],
          rt.rawId,
          rt.game.packets,
          rt.game.chain.blocks,
          claimableEntries.map((c) => c.xp),
          done,
          randomNonce64()
        );

        for (const calls of txs) {
          const nonce = await provider.getNonceForAddress(params.automationAddress);
          const { transaction_hash } = await account.execute(calls, { tip: 0n, nonce });
          const receipt = await waitForReceiptDetails(params.rpcUrl, transaction_hash);
          lastSettleTx = transaction_hash;
          settlementStrk += Number(BigInt(receipt.actual_fee?.amount ?? 0n)) / 1e18;
        }

        rt.claimedCount = claimableEntries.length;
        const now = new Date().toLocaleTimeString();
        for (const c of claimableEntries) {
          const d = describeBeast(rt.dungeon, c.beast);
          const rec: BeastRecord = {
            id: `${rt.shortId}-${c.xp}-${d.species}`,
            species: d.kind,
            prefix: d.prefix,
            suffix: d.suffix,
            tier: d.tier,
            level: c.beast.level,
            attackType: d.attackType,
            collection: rt.dungeon,
            status: "held",
            gameId: rt.shortId,
            bagId: rt.bagId,
            caughtAt: now,
          };
          capturedBeasts.push(rec);
          runBeasts.push({
            tier: d.tier,
            prefix: d.prefix,
            suffix: d.suffix,
            species: d.kind,
            level: c.beast.level,
            attackType: d.attackType,
          });
        }
        if (capturedBeasts.length > 0) {
          this.emit({ type: "beastCaptured", beasts: capturedBeasts });
        }
        // Invalidate claim cache for claimed species/affixes
        for (const c of claimableEntries) {
          const a = affixes(rt.dungeon, c.beast);
          this.claimCache.delete(`${rt.dungeon}:${a.species}:${a.prefix}:${a.suffix}`);
        }
      } catch (err) {
        this.emit({
          type: "status",
          text: `Settlement error on #${rt.shortId}: ${decodeRevertReason(err)}`,
        });
      }
    }

    const runRecord: RunRecord = {
      id: rt.shortId,
      rawId: rt.rawId,
      startedAt: rt.startedAt,
      dungeon: rt.dungeon,
      bagId: rt.bagId,
      mission: rt.mission,
      targetLevel: rt.mission === "level_grind" ? rt.targetLevel : undefined,
      outcome: "died",
      level: rt.state.level,
      moves: rt.game.packets.length,
      gameplayStrk: +rt.strkSpent.toFixed(4),
      settlementStrk: +settlementStrk.toFixed(4),
      totalStrk: +(rt.strkSpent + settlementStrk).toFixed(4),
      namedSlain: rt.namedKills.length,
      claimed: rt.claimedCount,
      beasts: runBeasts,
      ending: endingReason,
      txHash: lastSettleTx || "0x0",
    };

    this.emit({ type: "runComplete", run: runRecord, finishedRawId: rt.rawId });

    if (
      strategy.autoSweepBeasts &&
      rt.claimedCount > 0 &&
      params.destinationValid &&
      params.destinationAddress &&
      strategy.beastBatchSize > 0
    ) {
      const heldIds = await fetchHeldBeastTokenIds(
        params.rpcUrl,
        params.automationAddress
      ).catch(() => [] as bigint[]);
      if (heldIds.length >= strategy.beastBatchSize) {
        this.emit({
          type: "status",
          text: `Batch threshold (${heldIds.length}/${strategy.beastBatchSize}) reached; sweeping beasts to your account...`,
        });
        try {
          const swept = await sweepAllBeasts(
            params.rpcUrl,
            params.privateKey,
            params.automationAddress,
            params.destinationAddress
          );
          this.emit({ type: "beastsSwept", count: swept.count, txHash: swept.txHash });
        } catch (err) {
          this.emit({
            type: "status",
            text: `Auto-sweep deferred: ${decodeRevertReason(err)}`,
          });
        }
      }
    }

    this.emit({ type: "balanceRefresh" });
  }

  private async runLoop(): Promise<void> {
    const params = this.params!;
    let stopReason = "All queued games processed";
    const usedSeatIndexes = new Set<number>();

    const nextSeatIndex = () => {
      for (let i = 1; i <= 16; i++) {
        if (!this.seats.some((s) => s.seatIndex === i) && !usedSeatIndexes.has(i)) {
          return i;
        }
      }
      return this.seats.length + 1;
    };

    try {
      while (!this.stopRequested) {
        const strategy = this.strategy!;

        // 1. Pause loop
        if (this.paused) {
          await this.sleepInterruptible(500);
          continue;
        }

        // 2. Fill empty seats up to parallelSeats (strictly owned queue + STRK floor check)
        const targetSeats = Math.max(1, Math.min(8, strategy.parallelSeats));
        if (this.queue.length > 0 && this.seats.length < targetSeats) {
          const { strk } = await fetchStrkBalance(
            params.rpcUrl,
            params.automationAddress
          ).catch(() => ({ strk: 0, wei: 0n }));

          if (strk < strategy.strkFloor) {
            if (this.seats.length === 0) {
              stopReason = `STRK balance (${strk.toFixed(2)}) is below safety floor (${strategy.strkFloor} STRK)`;
              break;
            }
            this.emit({
              type: "status",
              text: `STRK floor reached (${strk.toFixed(2)} < ${strategy.strkFloor}): finishing active seats without opening new ones`,
            });
          } else {
            while (!this.stopRequested && this.queue.length > 0 && this.seats.length < targetSeats) {
              const entry = this.queue.shift()!;
              const { rawId } = entry;
              const idx = nextSeatIndex();
              usedSeatIndexes.add(idx);
              try {
                this.emit({
                  type: "status",
                  text: `Opening game #${shortGameId(rawId)} (${entry.mission === "level_grind" ? `Lv.${entry.targetLevel} Skip` : "Beast Farm"}) into Seat ${idx}...`,
                });
                const rt = await this.openSeat(entry, idx);
                usedSeatIndexes.delete(idx);

                if (rt.state.over) {
                  await this.settleDeadSeat(
                    rt,
                    `Already ended on-chain at Lv. ${rt.state.level}`
                  );
                  continue;
                }

                if (
                  rt.mission === "level_grind" &&
                  rt.state.level >= rt.targetLevel &&
                  !rt.state.beast
                ) {
                  await this.handleTargetReached(rt);
                  continue;
                }

                this.seats.push(rt);
                this.emitSeats();
              } catch (err) {
                usedSeatIndexes.delete(idx);
                this.emit({
                  type: "status",
                  text: `Skipped game ${rawId.slice(-8)}: ${decodeRevertReason(err)}`,
                });
              }
            }
          }
        }

        if (this.seats.length === 0) {
          if (this.queue.length === 0) {
            stopReason = "All selected owned games finished";
          }
          break;
        }

        // 3. Gas Price Gate
        try {
          const gas = await fetchLiveGas(
            params.rpcUrl,
            strategy.maxL2Gfri,
            strategy.maxL1DataGfri
          );
          this.emit({ type: "gas", gas });
          if (gas.status === "spike") {
            for (const s of this.seats) s.status = "gas_paused";
            this.emitSeats();
            this.emit({
              type: "status",
              text: `Gas spike (L2 ${gas.l2Gfri.toFixed(1)}/${strategy.maxL2Gfri} · L1 ${gas.l1DataGfri.toFixed(1)}/${strategy.maxL1DataGfri} gfri) - pausing 15s`,
            });
            await this.sleepInterruptible(GAS_SPIKE_WAIT_MS);
            continue;
          }
        } catch {
          // Keep going on transient gas read hiccup
        }

        // 4. Plan actions + mark collectability per seat
        await Promise.all(this.seats.map((s) => this.markCollectable(s)));

        const plannedMoves: {
          rt: SeatRuntime;
          actions: Action[];
          packet: bigint;
          call: Call;
        }[] = [];

        for (const rt of [...this.seats]) {
          try {
            applyStrategyRules(strategy, rt.dungeon, rt.mission);
            const decision = plan(rt.state);
            const actions = shape(rt.state, decision.actions);
            const packet = encodePacket(actions);
            // Dry-run local packet before risking RPC tx
            step(rt.game.local, rt.game.id, packet, randomBrowserHash());
            const first = rt.game.packets.length ? rt.game.chain!.rolling : 0n;
            rt.winProb = decision.winProb;
            rt.fleeProb = decision.fleeProb;
            rt.decisionReason = decision.why;
            rt.status = rt.state.beast ? "combat" : "active";
            plannedMoves.push({
              rt,
              actions,
              packet,
              call: {
                contractAddress: GAME_CORE,
                entrypoint: "commit_actions",
                calldata: [rt.rawId, hex(first), "0x1", hex(packet)],
              },
            });
          } catch (err) {
            const msg = decodeRevertReason(err);
            rt.rejections += 1;
            this.pushSeatLog(rt, {
              move: rt.game.packets.length,
              action: "Local Error",
              detail: msg,
              outcome: "bad",
              timestamp: new Date().toLocaleTimeString(),
            });
            if (rt.rejections >= MAX_SEAT_REJECTIONS) {
              this.seats.splice(this.seats.indexOf(rt), 1);
              await this.settleDeadSeat(rt, `Halted locally: ${msg}`);
            }
          }
        }

        if (plannedMoves.length === 0 || this.stopRequested) {
          await this.sleepInterruptible(500);
          continue;
        }

        this.emitSeats();
        this.emit({
          type: "status",
          text: `Committing batched multicall for ${plannedMoves.length} active seat${plannedMoves.length > 1 ? "s" : ""}...`,
        });

        // 5. Submit batched commit_actions multicall (with per-seat revert isolation)
        const provider = createProvider(params.rpcUrl);
        const account = createAccount(
          params.rpcUrl,
          params.automationAddress,
          params.privateKey
        );

        let batchMoves = [...plannedMoves];
        let receipt: IncludedReceipt | null = null;
        let lastTxHash = "";

        try {
          const nonce = await provider.getNonceForAddress(params.automationAddress);
          const { transaction_hash } = await account.execute(
            batchMoves.map((m) => m.call),
            { tip: 0n, nonce }
          );
          lastTxHash = transaction_hash;
          receipt = await waitForReceiptDetails(params.rpcUrl, transaction_hash);
          this.rpcErrorStreak = 0;
        } catch (err) {
          const reason = decodeRevertReason(err);
          if (batchMoves.length > 1) {
            const sim = await simulateCalls(
              params.rpcUrl,
              params.automationAddress,
              batchMoves.map((m) => [m.call])
            ).catch(() => null);

            if (sim && sim.some((r) => r.revert === null) && sim.some((r) => r.revert !== null)) {
              const surviving: typeof batchMoves = [];
              batchMoves.forEach((m, idx) => {
                const rev = sim[idx]?.revert;
                if (rev) {
                  m.rt.rejections += 1;
                  this.pushSeatLog(m.rt, {
                    move: m.rt.game.packets.length,
                    action: "Rejected",
                    detail: rev,
                    outcome: "bad",
                    timestamp: new Date().toLocaleTimeString(),
                  });
                } else {
                  surviving.push(m);
                }
              });
              batchMoves = surviving;
              if (batchMoves.length > 0) {
                try {
                  const nonce2 = await provider.getNonceForAddress(params.automationAddress);
                  const { transaction_hash } = await account.execute(
                    batchMoves.map((m) => m.call),
                    { tip: 0n, nonce: nonce2 }
                  );
                  lastTxHash = transaction_hash;
                  receipt = await waitForReceiptDetails(params.rpcUrl, transaction_hash);
                  this.rpcErrorStreak = 0;
                } catch (err2) {
                  this.rpcErrorStreak += 1;
                  this.emit({
                    type: "status",
                    text: `Round retry failed: ${decodeRevertReason(err2)}`,
                  });
                }
              }
            } else {
              this.rpcErrorStreak += 1;
              this.emit({ type: "status", text: `Batch failed: ${reason}` });
            }
          } else {
            this.rpcErrorStreak += 1;
            const only = batchMoves[0];
            only.rt.rejections += 1;
            this.pushSeatLog(only.rt, {
              move: only.rt.game.packets.length,
              action: "Tx Error",
              detail: reason,
              outcome: "bad",
              timestamp: new Date().toLocaleTimeString(),
            });
            this.emit({ type: "status", text: `Seat ${only.rt.seatIndex} error: ${reason}` });
          }
        }

        if (!receipt) {
          for (const m of batchMoves) {
            if (m.rt.rejections >= MAX_SEAT_REJECTIONS && this.seats.includes(m.rt)) {
              this.seats.splice(this.seats.indexOf(m.rt), 1);
              await this.settleDeadSeat(
                m.rt,
                `Stopped after ${MAX_SEAT_REJECTIONS} rejected moves`
              );
            }
          }
          if (this.rpcErrorStreak >= 5) {
            stopReason = "Stopped after 5 consecutive RPC/tx errors";
            break;
          }
          await this.sleepInterruptible(4_000);
          continue;
        }

        // 6. Apply included block entropy locally to every committed seat
        const blockNum = BigInt(receipt.block_number);
        const totalFeeStrk = Number(BigInt(receipt.actual_fee?.amount ?? 0n)) / 1e18;
        const perSeatStrk = totalFeeStrk / Math.max(1, batchMoves.length);
        const nowTime = new Date().toLocaleTimeString();

        for (const m of batchMoves) {
          const { rt, actions, packet } = m;
          const chain = rt.game.chain!;
          chain.rolling = BigInt(
            hash.computePoseidonHashOnElements([
              rt.game.packets.length
                ? chain.rolling
                : BigInt(hash.computePoseidonHashOnElements([BigInt(rt.game.id)])),
              packet,
              blockNum,
            ])
          );
          rt.game.packets.push(packet);
          chain.blocks.push(blockNum);
          chain.hashes.push(receipt.block_hash);

          const before = rt.state;
          rt.game.local = step(rt.game.local, rt.game.id, packet, receipt.block_hash);
          const after = describe(toSnapshot(rt.game.local), rt.rawId);
          rt.state = after;
          rt.strkSpent += perSeatStrk;
          rt.rejections = 0;
          rt.lastTxHash = lastTxHash;
          rt.lastAction = summarizeAction(actions);

          const lastMoveType = actions[actions.length - 1]?.type ?? "";
          if (before.beast && slewNamed(before, after, lastMoveType)) {
            rt.namedKills.push({
              encounterXp: before.xp,
              killBlock: blockNum,
              beast: before.beast,
            });
          }

          const logLines = rt.game.local.log ?? [];
          const detail = logLines.length
            ? logLines.slice(-2).join(" · ")
            : rt.decisionReason;
          const outcome: SeatActionLog["outcome"] = after.over
            ? "bad"
            : after.level > before.level || (!after.beast && before.beast)
              ? "good"
              : after.health < before.health
                ? "warn"
                : "neutral";

          this.pushSeatLog(rt, {
            move: rt.game.packets.length,
            action: rt.lastAction,
            detail,
            outcome,
            timestamp: nowTime,
          });
        }

        this.emitSeats();

        // 7. Periodic contract audit on early/checkpoint moves
        const toAudit = batchMoves
          .map((m) => m.rt)
          .filter(
            (rt) =>
              !rt.state.over &&
              rt.game.packets.length <= LIVE_CHECK_MOVES &&
              (rt.game.packets.length === 1 || rt.game.packets.length % AUDIT_INTERVAL === 0)
          );
        if (toAudit.length > 0) {
          const drifts = await Promise.all(
            toAudit.map((rt) => auditReplay(params.rpcUrl, rt.game).catch(() => undefined))
          );
          for (let i = 0; i < toAudit.length; i++) {
            const drift = drifts[i];
            if (drift && this.seats.includes(toAudit[i])) {
              this.emit({
                type: "status",
                text: `Stopped #${toAudit[i].shortId} due to state mismatch (${drift})`,
              });
              this.seats.splice(this.seats.indexOf(toAudit[i]), 1);
            }
          }
        }

        // 8. Check dead seats or Leveling Skip target completions
        for (const rt of [...this.seats]) {
          if (rt.state.over) {
            this.seats.splice(this.seats.indexOf(rt), 1);
            const killer = rt.state.beast
              ? ` against ${rt.state.beast.name} Lv.${rt.state.beast.level}`
              : "";
            await this.settleDeadSeat(
              rt,
              `Died at Lv. ${rt.state.level} after ${rt.lastAction}${killer}`
            );
            continue;
          }

          if (
            rt.mission === "level_grind" &&
            rt.state.level >= rt.targetLevel &&
            !rt.state.beast
          ) {
            this.seats.splice(this.seats.indexOf(rt), 1);
            await this.handleTargetReached(rt);
          }
        }

        this.emitSeats();
        if (!this.stopRequested) {
          await this.sleepInterruptible(ROUND_PACE_MS);
        }
      }

      if (this.stopRequested) {
        stopReason = "Stopped by user";
      }
    } catch (err) {
      stopReason = `Runner error: ${decodeRevertReason(err)}`;
    } finally {
      if (
        this.pendingReturns.length > 0 &&
        this.strategy?.autoReturnSurviving &&
        params.destinationValid &&
        params.destinationAddress
      ) {
        await this.flushPendingReturns();
      }
      this.running = false;
      this.paused = false;
      this.stopRequested = false;
      this.emitSeats();
      this.emit({ type: "stopped", reason: stopReason });
    }
  }
}
