import { hash, type Call } from "starknet";
import type { Beast } from "../engine/beast";
import { affixes, checkBeastStatus, describeBeast, type BeastStatusInfo } from "../engine/beasts";
import { SLOTS, encodePacket, type Action } from "../engine/codec";
import { decode, fromSnapshot, replayLocal, step, toSnapshot } from "../engine/core/engine";
import { itemOf } from "../engine/items";
import { plan } from "../engine/policy";
import { applyStrategyRules } from "../engine/rules";
import { ensureSettingsLoaded } from "../engine/settings";
import { describe, shape, slewNamed, type Game, type State } from "../engine/state";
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
import { parseError, type ParsedError } from "./errors";
import {
  GAME_CORE,
  SETTLE_FINALITY_BLOCKS,
  bagOf,
  dungeonOf,
  formatTimestamp,
  hex,
  shortGameId,
} from "./contracts";
import {
  checkBeastStatusWithRetry,
  decodeRevertReason,
  fetchSafeNonce,
  randomBytesHex,
  readStartOf,
  readTranscript,
  settleAndClaimGame,
  simulateCalls,
  waitForReceiptDetails,
  type IncludedReceipt,
} from "./settlement";
import {
  createAccount,
  createProvider,
  fetchHeldBeastTokenIds,
  fetchLiveGas,
  fetchStrkBalance,
  redeemDtickets,
  returnGameNfts,
  sweepAllBeasts,
} from "./starknetClient";

const LIVE_CHECK_MOVES = 100;
const AUDIT_INTERVAL = 25;
const MAX_SEAT_REJECTIONS = 3;
const GAS_SPIKE_WAIT_MS = 15_000;
const ROUND_PACE_MS = 1_500;
const CLAIM_CACHE_TTL_MS = 60_000;

export interface QueuedMissionGame {
  rawId: string;
  mission: MissionType;
  targetLevel: number;
}

export interface QueuedDticketBatch {
  count: number;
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
  pendingDtickets?: QueuedDticketBatch;
}

export type RunnerWorkerEvent =
  | { type: "seats"; seats: SeatState[] }
  | { type: "queueState"; queuedRawIds: string[]; pendingDticketsCount: number }
  | { type: "status"; text: string }
  | { type: "gas"; gas: GasTelemetry }
  | { type: "runComplete"; run: RunRecord; finishedRawId: string }
  | { type: "beastCaptured"; beasts: BeastRecord[] }
  | { type: "beastsSwept"; count: number; survivorSent?: number; txHash: string }
  | {
      type: "dticketsRedeemed";
      count: number;
      rawIds: string[];
      mission: MissionType;
      targetLevel: number;
      txHash: string;
    }
  | { type: "dticketsReady"; count: number }
  | { type: "survivingReady"; token: SurvivingRunToken }
  | {
      type: "survivingReturned";
      rawId: string;
      gameId: number;
      txHash: string;
      batchSize?: number;
    }
  | { type: "balanceRefresh" }
  | {
      type: "error";
      action: string;
      summary: string;
      hint?: string;
      contract?: string;
      entrypoint?: string;
      rpcCode?: number;
      fingerprint: string;
      raw: string;
      fatal?: boolean;
    }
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
  claimableKills: number;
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

interface PendingSettlement {
  rt: SeatRuntime;
  endingReason: string;
  settleAfterBlock: bigint;
  uniqueKills: NamedKillEntry[];
  claimableCount: number;
}

function randomBrowserHash(): string {
  return "0x" + randomBytesHex(31);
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
    claimableKills: rt.claimableKills,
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
            captureStatus: state.beast.captureStatus,
            isOwnEvolution: state.beast.isOwnEvolution,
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
  private pendingSettlements: PendingSettlement[] = [];
  private queue: QueuedMissionGame[] = [];
  private pendingDtickets: QueuedDticketBatch[] = [];
  private inFlightMintCount = 0;
  private openingRawId: string | null = null;
  private claimCache = new Map<string, { info: BeastStatusInfo; fetchedAt: number }>();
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
      const activeIds = new Set([
        ...this.seats.map((s) => s.rawId),
        ...this.finishedList.map((s) => s.rawId),
        ...(this.openingRawId ? [this.openingRawId] : []),
      ]);
      this.queue = params.queue.filter((item) => !activeIds.has(item.rawId));
      if (params.pendingDtickets && params.pendingDtickets.count > 0) {
        this.pendingDtickets.push(params.pendingDtickets);
      }
      this.emitSeats();
      this.emitQueueState();
      this.emit({
        type: "status",
        text: `Applied updated live config & queue (${this.queue.length} pending${
          this.pendingDtickets.length > 0
            ? `, ${this.pendingDtickets.reduce((s, d) => s + d.count, 0)} DTICKET to mint`
            : ""
        })`,
      });
      return;
    }

    this.params = params;
    this.strategy = params.strategy;
    this.queue = [...params.queue];
    this.pendingDtickets =
      params.pendingDtickets && params.pendingDtickets.count > 0
        ? [params.pendingDtickets]
        : [];
    this.inFlightMintCount = 0;
    this.openingRawId = null;
    this.seats = [];
    this.finishedList = [];
    this.pendingReturns = [];
    this.pendingSettlements = [];
    this.running = true;
    this.paused = false;
    this.stopRequested = false;
    this.rpcErrorStreak = 0;
    this.emitQueueState();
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

  private emitError(action: string, err: unknown, fatal = false): ParsedError {
    const parsed = parseError(err, action);
    this.emit({
      type: "error",
      action,
      summary: parsed.summary,
      hint: parsed.hint,
      contract: parsed.contract,
      entrypoint: parsed.entrypoint,
      rpcCode: parsed.rpcCode,
      fingerprint: parsed.fingerprint,
      raw: parsed.raw,
      fatal,
    });
    return parsed;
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

  private emitQueueState(): void {
    const queuedRawIds = [
      ...(this.openingRawId ? [this.openingRawId] : []),
      ...this.queue.map((q) => q.rawId),
    ];
    const pendingDticketsCount =
      this.inFlightMintCount +
      this.pendingDtickets.reduce((s, d) => s + d.count, 0);
    this.emit({
      type: "queueState",
      queuedRawIds,
      pendingDticketsCount,
    });
  }

  private async sleepInterruptible(ms: number): Promise<void> {
    const end = Date.now() + ms;
    while (Date.now() < end && !this.stopRequested) {
      await new Promise((r) => setTimeout(r, Math.min(500, Math.max(0, end - Date.now()))));
    }
  }

  private async waitForMintFinality(mintBlock: bigint, label: string): Promise<void> {
    if (mintBlock <= 0n || !this.params) return;
    const provider = createProvider(this.params.rpcUrl);
    const targetBlock = mintBlock + BigInt(SETTLE_FINALITY_BLOCKS);
    while (!this.stopRequested) {
      const currentBlock = await provider
        .getBlockNumber()
        .then((b) => BigInt(b))
        .catch(() => 0n);
      if (currentBlock >= targetBlock) return;
      if (currentBlock > 0n) {
        const rem = Number(targetBlock - currentBlock);
        this.emit({
          type: "status",
          text: `${label} (${rem} block${rem === 1 ? "" : "s"} left, ~${rem * 2}-${rem * 3}s)...`,
        });
      } else {
        this.emit({
          type: "status",
          text: `${label} (waiting for Starknet 10-block finality)...`,
        });
      }
      await this.sleepInterruptible(3_000);
    }
  }

  private async openSeat(entry: QueuedMissionGame, seatIndex: number): Promise<SeatRuntime> {
    const { rawId, mission, targetLevel } = entry;
    const params = this.params!;
    const dungeon = dungeonOf(rawId);
    if (!dungeon) throw new Error(`Unknown dungeon for game ${rawId}`);
    await ensureSettingsLoaded(params.rpcUrl, [rawId]);
    if (dungeon === "beastMode") {
      const provider = createProvider(params.rpcUrl);
      const [mintRes, blockNum] = await Promise.all([
        provider
          .callContract({
            contractAddress: GAME_CORE,
            entrypoint: "minted_at_block_number",
            calldata: [rawId],
          })
          .catch(() => ["0x0"]),
        provider.getBlockNumber().catch(() => 0),
      ]);
      const mintBlock = BigInt(mintRes[0] ?? 0);
      if (mintBlock > 0n && BigInt(blockNum) < mintBlock + BigInt(SETTLE_FINALITY_BLOCKS)) {
        await this.waitForMintFinality(
          mintBlock,
          `Waiting for Beast Mode #${shortGameId(rawId)} stat-roll finality`
        );
      }
    }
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

    const seenKeys = new Set<string>();
    const uniqueKills = namedKills.filter((k) => {
      const a = affixes(dungeon, k.beast);
      const key = `${a.species}:${a.prefix}:${a.suffix}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    let claimableKills = 0;
    for (const k of uniqueKills) {
      try {
        const a = affixes(dungeon, k.beast);
        const info = await checkBeastStatusWithRetry(
          params.rpcUrl,
          dungeon,
          params.automationAddress,
          a,
          k.killBlock,
          params.destinationAddress
        );
        if (info.claimable) claimableKills += 1;
      } catch {
        // Ignore transient RPC error during resume count initialization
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
      startedAt: formatTimestamp(),
      game,
      state,
      strkSpent: 0,
      namedKills,
      claimableKills,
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

  private async openSeatWithRetry(entry: QueuedMissionGame, seatIndex: number): Promise<SeatRuntime> {
    const delays = [1500, 2500, 4000];
    let lastErr: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        return await this.openSeat(entry, seatIndex);
      } catch (err) {
        lastErr = err;
        if (this.stopRequested || attempt >= delays.length) break;
        await this.sleepInterruptible(delays[attempt]);
      }
    }
    throw lastErr;
  }

  private async markCollectable(rt: SeatRuntime): Promise<void> {
    const b = rt.state.beast;
    if (!b?.specialPrefix || !this.params) return;
    const a = affixes(rt.dungeon, b);
    const ck = `${rt.dungeon}:${a.species}:${a.prefix}:${a.suffix}`;
    const cached = this.claimCache.get(ck);
    if (!cached || Date.now() - cached.fetchedAt > CLAIM_CACHE_TTL_MS) {
      try {
        const info = await checkBeastStatus(
          this.params.rpcUrl,
          rt.dungeon,
          this.params.automationAddress,
          a,
          null,
          this.params.destinationAddress
        );
        this.claimCache.set(ck, { info, fetchedAt: Date.now() });
      } catch {
        // Transient RPC failure: don't poison cache, treat optimistically for this tick
        b.captureStatus = "capturable";
        b.isOwnEvolution = false;
        b.isCollectable = true;
        return;
      }
    }
    const entry = this.claimCache.get(ck)!.info;
    b.captureStatus = entry.status;
    b.isOwnEvolution = entry.isOwnEvolution;
    b.isCollectable = entry.claimable;
  }

  private pushSeatLog(rt: SeatRuntime, log: SeatActionLog): void {
    rt.recentLogs = [...rt.recentLogs.slice(-11), log];
  }

  private async handleTargetReached(rt: SeatRuntime): Promise<void> {
    const params = this.params!;
    const strategy = this.strategy!;
    const reachedAt = formatTimestamp();
    rt.status = "target_reached";
    rt.lastAction = `Target Lv. ${rt.targetLevel} Reached`;
    rt.decisionReason = `Reached Lv. ${rt.state.level} safely with ${rt.state.health}/${rt.state.maxHealth} HP`;
    this.pushSeatLog(rt, {
      move: rt.game.packets.length,
      action: "Target Reached",
      detail: rt.decisionReason,
      outcome: "good",
      timestamp: new Date().toLocaleTimeString(),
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
      const parsed = this.emitError("Auto-Return Games", err);
      this.emit({
        type: "status",
        text: `Batch auto-return failed: ${parsed.summary}. Available in Wallet tab.`,
      });
    }
  }

  private async queueDeadSeatSettlement(rt: SeatRuntime, endingReason: string): Promise<void> {
    const params = this.params!;

    rt.status = "settling";

    // Deduplicate named kills matching CLI bot logic
    const seenKeys = new Set<string>();
    const uniqueKills = rt.namedKills.filter((k) => {
      const a = affixes(rt.dungeon, k.beast);
      const key = `${a.species}:${a.prefix}:${a.suffix}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

    if (uniqueKills.length === 0 || !rt.game.chain) {
      this.finishedList = this.finishedList.filter((f) => f.rawId !== rt.rawId);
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
        settlementStrk: 0,
        totalStrk: +rt.strkSpent.toFixed(4),
        namedSlain: rt.namedKills.length,
        claimed: 0,
        beasts: [],
        ending: endingReason,
        txHash: rt.lastTxHash || "0x0",
      };
      this.emit({ type: "runComplete", run: runRecord, finishedRawId: rt.rawId });
      this.emitSeats();
      this.emit({ type: "balanceRefresh" });
      return;
    }

    rt.lastAction = "Checking Claims";
    if (!this.finishedList.some((f) => f.rawId === rt.rawId)) {
      this.finishedList.push(rt);
    }
    this.emitSeats();

    let claimableCount = 0;
    try {
      for (const k of uniqueKills) {
        const a = affixes(rt.dungeon, k.beast);
        const info = await checkBeastStatusWithRetry(
          params.rpcUrl,
          rt.dungeon,
          params.automationAddress,
          a,
          k.killBlock,
          params.destinationAddress
        );
        if (info.claimable) claimableCount += 1;
      }
    } catch {
      // If RPC check fails transiently, queue for settlement anyway so nothing is missed
      claimableCount = uniqueKills.length;
    }

    if (claimableCount === 0) {
      this.finishedList = this.finishedList.filter((f) => f.rawId !== rt.rawId);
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
        settlementStrk: 0,
        totalStrk: +rt.strkSpent.toFixed(4),
        namedSlain: rt.namedKills.length,
        claimed: 0,
        beasts: [],
        ending: endingReason,
        txHash: rt.lastTxHash || "0x0",
      };
      this.emit({ type: "runComplete", run: runRecord, finishedRawId: rt.rawId });
      this.emitSeats();
      this.emit({ type: "balanceRefresh" });
      return;
    }

    const lastBlock = rt.game.chain.blocks.at(-1) ?? 0n;
    const settleAfterBlock = lastBlock + BigInt(SETTLE_FINALITY_BLOCKS);

    rt.status = "settling";
    rt.lastAction = `Waiting Finality (0/${SETTLE_FINALITY_BLOCKS} blk)`;
    rt.decisionReason = `Waiting ${SETTLE_FINALITY_BLOCKS} blocks for Starknet finality before verifying & claiming ${claimableCount} beast${claimableCount > 1 ? "s" : ""}`;

    if (!this.finishedList.some((f) => f.rawId === rt.rawId)) {
      this.finishedList.push(rt);
    }
    this.pendingSettlements.push({
      rt,
      endingReason,
      settleAfterBlock,
      uniqueKills,
      claimableCount,
    });
    this.emitSeats();
    this.emit({
      type: "status",
      text: `Queued #${rt.shortId} for beast settlement (${claimableCount} claimable after ${SETTLE_FINALITY_BLOCKS}-block finality)...`,
    });
  }

  private async processPendingSettlements(waitForAll = false): Promise<void> {
    const params = this.params;
    const strategy = this.strategy;
    if (!params || !strategy || this.pendingSettlements.length === 0) return;

    const provider = createProvider(params.rpcUrl);

    while (this.pendingSettlements.length > 0) {
      let currentBlock = 0n;
      try {
        currentBlock = BigInt(await provider.getBlockNumber());
      } catch {
        if (!waitForAll || this.stopRequested) break;
        await this.sleepInterruptible(4_000);
        continue;
      }

      const ready: PendingSettlement[] = [];
      const waiting: PendingSettlement[] = [];

      for (const p of this.pendingSettlements) {
        if (currentBlock >= p.settleAfterBlock) {
          ready.push(p);
        } else {
          const rem = Number(p.settleAfterBlock - currentBlock);
          const elapsed = Math.max(0, SETTLE_FINALITY_BLOCKS - rem);
          p.rt.lastAction = `Finalizing (${elapsed}/${SETTLE_FINALITY_BLOCKS} blk)`;
          waiting.push(p);
        }
      }

      if (ready.length > 0) {
        const readyIds = new Set(ready.map((r) => r.rt.rawId));
        this.pendingSettlements = this.pendingSettlements.filter(
          (p) => !readyIds.has(p.rt.rawId)
        );

        for (const item of ready) {
          const { rt, endingReason, uniqueKills, claimableCount } = item;
          rt.status = "settling";
          rt.lastAction = "Verifying & Claiming...";
          this.emitSeats();

          try {
            const res = await settleAndClaimGame({
              rpcUrl: params.rpcUrl,
              privateKey: params.privateKey,
              owner: params.automationAddress,
              destinationAddress: params.destinationAddress,
              rawId: rt.rawId,
              shortId: rt.shortId,
              dungeon: rt.dungeon,
              bagId: rt.bagId,
              packets: rt.game.packets,
              blocks: rt.game.chain?.blocks ?? [],
              uniqueKills,
              waitForFinality: false,
              onProgress: (text) => {
                rt.lastAction = text;
                this.emit({ type: "status", text });
                this.emitSeats();
              },
            });

            this.finishedList = this.finishedList.filter((f) => f.rawId !== rt.rawId);
            rt.claimedCount = res.claimedBeasts.length;
            if (res.lastTxHash) rt.lastTxHash = res.lastTxHash;

            if (res.claimedBeasts.length > 0) {
              this.emit({ type: "beastCaptured", beasts: res.claimedBeasts });
              for (const k of uniqueKills) {
                const a = affixes(rt.dungeon, k.beast);
                this.claimCache.delete(`${rt.dungeon}:${a.species}:${a.prefix}:${a.suffix}`);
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
              settlementStrk: +res.settlementStrk.toFixed(4),
              totalStrk: +(rt.strkSpent + res.settlementStrk).toFixed(4),
              namedSlain: rt.namedKills.length,
              claimed: res.claimedBeasts.length,
              unclaimedCount: res.skippedCount > 0 ? res.skippedCount : undefined,
              beasts: res.runBeasts,
              ending: endingReason,
              txHash: rt.lastTxHash || "0x0",
            };
            this.emit({ type: "runComplete", run: runRecord, finishedRawId: rt.rawId });
            this.emitSeats();

            if (
              strategy.autoSweepBeasts &&
              res.claimedBeasts.length > 0 &&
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
                  this.emit({
                    type: "beastsSwept",
                    count: swept.count,
                    survivorSent: swept.survivorSent,
                    txHash: swept.txHash,
                  });
                } catch (err) {
                  const parsed = this.emitError("Auto-Sweep Beasts", err);
                  this.emit({
                    type: "status",
                    text: `Auto-sweep deferred: ${parsed.summary}`,
                  });
                }
              }
            }

            this.emit({ type: "balanceRefresh" });
          } catch (err) {
            this.finishedList = this.finishedList.filter((f) => f.rawId !== rt.rawId);
            const parsed = this.emitError("Settle & Claim", err);
            const errMsg = parsed.summary;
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
              settlementStrk: 0,
              totalStrk: +rt.strkSpent.toFixed(4),
              namedSlain: rt.namedKills.length,
              claimed: 0,
              unclaimedCount: claimableCount,
              settlementError: errMsg,
              beasts: [],
              ending: endingReason,
              txHash: rt.lastTxHash || "0x0",
            };
            this.emit({ type: "runComplete", run: runRecord, finishedRawId: rt.rawId });
            this.emitSeats();
            this.emit({
              type: "status",
              text: `Settlement failed on #${rt.shortId}: ${errMsg}. Open Beasts tab to retry claim.`,
            });
          }

          this.emitSeats();
        }
      }

      if (!waitForAll || this.pendingSettlements.length === 0 || this.stopRequested) {
        break;
      }

      this.emitSeats();
      this.emit({
        type: "status",
        text: `Waiting for Starknet finality on ${waiting.length} ended run${waiting.length > 1 ? "s" : ""} before claiming beasts...`,
      });
      await this.sleepInterruptible(4_000);
    }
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

        // 1b. Settle any ended runs whose 11-block Starknet finality has passed
        await this.processPendingSettlements(false);

        // 1c. Batch-mint any queued DTICKETs upfront (chunks of up to 10/tx for lowest gas)
        if (this.pendingDtickets.length > 0 && !this.stopRequested) {
          let gasBlocked = false;
          try {
            const gas = await fetchLiveGas(
              params.rpcUrl,
              strategy.maxL2Gfri,
              strategy.maxL1DataGfri
            );
            this.emit({ type: "gas", gas });
            if (gas.status === "spike") {
              gasBlocked = true;
              this.emit({
                type: "status",
                text: `Gas spike (L2 ${gas.l2Gfri.toFixed(1)}/${strategy.maxL2Gfri} · L1 ${gas.l1DataGfri.toFixed(1)}/${strategy.maxL1DataGfri} gfri) - waiting to mint DTICKETs`,
              });
            }
          } catch {
            // Proceed if transient gas read fails
          }

          if (gasBlocked) {
            await this.sleepInterruptible(GAS_SPIKE_WAIT_MS);
            continue;
          }

          const { strk } = await fetchStrkBalance(
            params.rpcUrl,
            params.automationAddress
          ).catch(() => ({ strk: 0, wei: 0n }));

          if (strk < strategy.strkFloor) {
            const skipped = this.pendingDtickets.reduce((s, d) => s + d.count, 0);
            if (skipped > 0) this.emit({ type: "dticketsReady", count: skipped });
            if (this.seats.length === 0 && this.queue.length === 0) {
              stopReason = `STRK balance (${strk.toFixed(2)}) is below safety floor (${strategy.strkFloor} STRK)`;
              break;
            }
            this.emit({
              type: "status",
              text: `STRK floor reached (${strk.toFixed(2)} < ${strategy.strkFloor}): skipping DTICKET mint`,
            });
            this.pendingDtickets = [];
            this.emitQueueState();
          } else {
            let abortForError = false;
            while (!this.stopRequested && !this.paused && this.pendingDtickets.length > 0) {
              const batch = this.pendingDtickets.shift()!;
              this.inFlightMintCount = batch.count;
              this.emitQueueState();
              try {
                this.emit({
                  type: "status",
                  text: `Minting ${batch.count} Beast Mode game${batch.count > 1 ? "s" : ""} from DTICKETs...`,
                });
                const res = await redeemDtickets(
                  params.rpcUrl,
                  params.privateKey,
                  params.automationAddress,
                  batch.count,
                  (text) => this.emit({ type: "status", text })
                );
                this.inFlightMintCount = 0;
                if (res.rawIds.length === 0) {
                  this.emit({
                    type: "status",
                    text: "Minted DTICKETs confirmed, but could not locate minted game IDs on RPC - rescan Wallet Games",
                  });
                } else {
                  for (const rawId of res.rawIds) {
                    this.queue.push({
                      rawId,
                      mission: batch.mission,
                      targetLevel: batch.targetLevel,
                    });
                  }
                }
                this.emitQueueState();
                this.emit({
                  type: "dticketsRedeemed",
                  count: res.count,
                  rawIds: res.rawIds,
                  mission: batch.mission,
                  targetLevel: batch.targetLevel,
                  txHash: res.txHash,
                });
                this.emit({ type: "balanceRefresh" });
                if (res.rawIds.length > 0 && res.mintBlock > 0n && !this.stopRequested) {
                  await this.waitForMintFinality(
                    res.mintBlock,
                    `Minted ${res.count} Beast Mode game${res.count > 1 ? "s" : ""} - waiting for Starknet block finality before launching all runs`
                  );
                }
                this.emit({ type: "dticketsReady", count: batch.count });
              } catch (err) {
                this.inFlightMintCount = 0;
                this.emitQueueState();
                this.emit({ type: "dticketsReady", count: batch.count });
                const isFatalMint = this.seats.length === 0 && this.queue.length === 0;
                const parsed = this.emitError("DTICKET Mint", err, isFatalMint);
                const msg = parsed.summary;
                this.emit({
                  type: "status",
                  text: `DTICKET mint failed: ${msg}`,
                });
                if (isFatalMint) {
                  stopReason = `DTICKET mint failed: ${msg}`;
                  abortForError = true;
                  break;
                }
              }
            }
            if (abortForError) break;
          }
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
              this.openingRawId = rawId;
              const idx = nextSeatIndex();
              usedSeatIndexes.add(idx);
              try {
                this.emit({
                  type: "status",
                  text: `Opening game #${shortGameId(rawId)} (${entry.mission === "level_grind" ? `Lv.${entry.targetLevel} Skip` : "Beast Farm"}) into Seat ${idx}...`,
                });
                const rt = await this.openSeatWithRetry(entry, idx);
                usedSeatIndexes.delete(idx);
                this.openingRawId = null;

                if (rt.state.over) {
                  await this.queueDeadSeatSettlement(
                    rt,
                    `Already ended on-chain at Lv. ${rt.state.level}`
                  );
                  this.emitQueueState();
                  continue;
                }

                if (
                  rt.mission === "level_grind" &&
                  rt.state.level >= rt.targetLevel &&
                  !rt.state.beast
                ) {
                  await this.handleTargetReached(rt);
                  this.emitQueueState();
                  continue;
                }

                this.seats.push(rt);
                this.emitSeats();
                this.emitQueueState();
              } catch (err) {
                usedSeatIndexes.delete(idx);
                this.openingRawId = null;
                this.emitQueueState();
                const parsed = this.emitError("Open Seat", err);
                this.emit({
                  type: "status",
                  text: `Skipped game ${rawId.slice(-8)}: ${parsed.summary}`,
                });
              }
            }
          }
        }

        if (this.seats.length === 0) {
          if (this.queue.length === 0 && this.pendingDtickets.length === 0) {
            if (this.pendingSettlements.length > 0 && !this.stopRequested) {
              await this.processPendingSettlements(true);
            }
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
            const parsed = this.emitError("Local Move", err);
            const msg = parsed.summary;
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
              await this.queueDeadSeatSettlement(rt, `Halted locally: ${msg}`);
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
          const nonce = await fetchSafeNonce(provider, params.automationAddress);
          const { transaction_hash } = await account.execute(
            batchMoves.map((m) => m.call),
            { tip: 0n, nonce }
          );
          lastTxHash = transaction_hash;
          receipt = await waitForReceiptDetails(params.rpcUrl, transaction_hash);
          this.rpcErrorStreak = 0;
        } catch (err) {
          const parsed = this.emitError("Execute Round", err);
          const reason = parsed.summary;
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
                  const nonce2 = await fetchSafeNonce(provider, params.automationAddress);
                  const { transaction_hash } = await account.execute(
                    batchMoves.map((m) => m.call),
                    { tip: 0n, nonce: nonce2 }
                  );
                  lastTxHash = transaction_hash;
                  receipt = await waitForReceiptDetails(params.rpcUrl, transaction_hash);
                  this.rpcErrorStreak = 0;
                } catch (err2) {
                  this.rpcErrorStreak += 1;
                  const parsed2 = this.emitError("Execute Round", err2);
                  this.emit({
                    type: "status",
                    text: `Round retry failed: ${parsed2.summary}`,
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
              await this.queueDeadSeatSettlement(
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
          if (after.over) {
            rt.status = "settling";
            rt.lastAction = "Run Ended";
          } else if (
            rt.mission === "level_grind" &&
            after.level >= rt.targetLevel &&
            !after.beast
          ) {
            rt.status = "target_reached";
            rt.lastAction = `Target Lv. ${rt.targetLevel} Reached`;
          }

          const lastMoveType = actions[actions.length - 1]?.type ?? "";
          if (before.beast && slewNamed(before, after, lastMoveType)) {
            if (before.beast.isCollectable) {
              rt.claimableKills += 1;
            }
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
              const driftedSeat = toAudit[i];
              this.emit({
                type: "status",
                text: `Stopped #${driftedSeat.shortId} due to state mismatch (${drift})`,
              });
              this.seats.splice(this.seats.indexOf(driftedSeat), 1);
              await this.queueDeadSeatSettlement(
                driftedSeat,
                `Stopped due to state mismatch (${drift})`
              );
              this.emitSeats();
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
            await this.queueDeadSeatSettlement(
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
      const parsed = this.emitError("Live Runner", err, true);
      stopReason = `Runner error: ${parsed.summary}`;
    } finally {
      if (this.pendingSettlements.length > 0 && !this.stopRequested) {
        await this.processPendingSettlements(true);
      }
      if (this.pendingSettlements.length > 0) {
        for (const p of this.pendingSettlements) {
          this.finishedList = this.finishedList.filter((f) => f.rawId !== p.rt.rawId);
          this.emit({
            type: "runComplete",
            run: {
              id: p.rt.shortId,
              rawId: p.rt.rawId,
              startedAt: p.rt.startedAt,
              dungeon: p.rt.dungeon,
              bagId: p.rt.bagId,
              mission: p.rt.mission,
              targetLevel: p.rt.mission === "level_grind" ? p.rt.targetLevel : undefined,
              outcome: "died",
              level: p.rt.state.level,
              moves: p.rt.game.packets.length,
              gameplayStrk: +p.rt.strkSpent.toFixed(4),
              settlementStrk: 0,
              totalStrk: +p.rt.strkSpent.toFixed(4),
              namedSlain: p.rt.namedKills.length,
              claimed: 0,
              unclaimedCount: p.claimableCount,
              settlementError: "Stopped before finality; claim from Beasts tab.",
              beasts: [],
              ending: p.endingReason,
              txHash: p.rt.lastTxHash || "0x0",
            },
            finishedRawId: p.rt.rawId,
          });
        }
        this.pendingSettlements = [];
      }
      if (
        this.pendingReturns.length > 0 &&
        this.strategy?.autoReturnSurviving &&
        params.destinationValid &&
        params.destinationAddress
      ) {
        await this.flushPendingReturns();
      }
      for (const s of this.seats) {
        if (s.status === "active" || s.status === "combat") {
          s.status = "paused";
        }
      }
      this.running = false;
      this.paused = false;
      this.stopRequested = false;
      this.queue = [];
      this.pendingDtickets = [];
      this.inFlightMintCount = 0;
      this.openingRawId = null;
      this.emitSeats();
      this.emitQueueState();
      this.emit({ type: "stopped", reason: stopReason });
    }
  }
}
