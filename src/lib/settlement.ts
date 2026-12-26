import { hash, type Call, type RpcProvider } from "starknet";
import type { Beast } from "../engine/beast";
import { affixes, checkBeastStatus, describeBeast, type Affixes, type BeastStatusInfo } from "../engine/beasts";
import { decodeAdventurer, decodeBag } from "../engine/codec";
import { decode, fromSnapshot, replayLocal, step, toSnapshot } from "../engine/core/engine";
import { ensureSettingsLoaded } from "../engine/settings";
import { pinSpecials } from "../engine/specials";
import { describe, slewNamed, type Chain, type Snapshot } from "../engine/state";
import type {
  BeastRecord,
  DungeonMode,
  PendingClaimBeast,
  PendingClaimGame,
  RunRecord,
} from "../types/agent";
import {
  CLAIM_BATCH_SIZE,
  DUNGEONS,
  GAME_CORE,
  SETTLE_CHUNK,
  SETTLE_FINALITY_BLOCKS,
  SETTLE_MAX_PACKETS,
  bagOf,
  dungeonOf,
  formatTimestamp,
  hex,
  mintedBlockOf,
  shortGameId,
  type DungeonConfig,
} from "./contracts";
import { parseError } from "./errors";
import {
  createAccount,
  createProvider,
  fetchAllHeldGameTokenIds,
  isDefaultPublicRpc,
} from "./starknetClient";
import { loadScanCache, mergeScanCache } from "./walletStorage";

const ACTION_COMMITTED = hash.getSelectorFromName("ActionCommitted");
const INCLUSION_TIMEOUT_MS = 180_000;

export interface IncludedReceipt {
  block_number: number | bigint;
  block_hash: string;
  actual_fee?: { amount?: string | bigint };
}

export interface NamedKillInput {
  encounterXp: number;
  killBlock: bigint;
  beast: Beast;
}

export interface SettleAndClaimParams {
  rpcUrl: string;
  privateKey: string;
  owner: string;
  destinationAddress?: string;
  rawId: string;
  shortId: number;
  dungeon: DungeonMode;
  bagId?: number;
  packets: bigint[];
  blocks: bigint[];
  uniqueKills: NamedKillInput[];
  waitForFinality?: boolean;
  shouldAbort?: () => boolean;
  onProgress?: (msg: string) => void;
}

export interface SettleAndClaimResult {
  claimedBeasts: BeastRecord[];
  runBeasts: RunRecord["beasts"];
  skippedCount: number;
  settlementStrk: number;
  lastTxHash: string;
}

const startCache = new Map<string, Snapshot>();

export function randomBytesHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomNonce64(): bigint {
  return BigInt("0x" + randomBytesHex(8));
}

export function decodeRevertReason(err: unknown): string {
  return parseError(err).summary;
}

export async function fetchSafeNonce(
  provider: RpcProvider,
  address: string
): Promise<string> {
  try {
    return await provider.getNonceForAddress(address, "pre_confirmed" as never);
  } catch {
    return await provider.getNonceForAddress(address);
  }
}

export async function waitForReceiptDetails(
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

export async function readTranscript(
  rpcUrl: string,
  id: string
): Promise<{ packets: bigint[]; chain: Chain }> {
  const provider = createProvider(rpcUrl);
  let fromBlock = mintedBlockOf(id);
  if (fromBlock === 0) {
    const fromRes = await provider.callContract({
      contractAddress: GAME_CORE,
      entrypoint: "minted_at_block_number",
      calldata: [id],
    });
    fromBlock = Number(fromRes[0] ?? 0);
  }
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

export async function readStartOf(rpcUrl: string, id: string): Promise<Snapshot> {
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

export async function simulateCalls(
  rpcUrl: string,
  sender: string,
  txs: Call[][]
): Promise<{ revert: string | null }[]> {
  const provider = createProvider(rpcUrl);
  const nonce = BigInt(await fetchSafeNonce(provider, sender));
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

export async function checkBeastStatusWithRetry(
  rpcUrl: string,
  dungeon: DungeonMode,
  owner: string,
  k: Affixes,
  killBlock: bigint | null,
  mainWalletAddress?: string
): Promise<BeastStatusInfo> {
  const delays = [400, 900];
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await checkBeastStatus(
        rpcUrl,
        dungeon,
        owner,
        k,
        killBlock,
        mainWalletAddress
      );
    } catch (err) {
      lastErr = err;
      if (attempt < delays.length) {
        await new Promise((r) => setTimeout(r, delays[attempt]));
      }
    }
  }
  throw lastErr;
}

export function buildVerifyCalls(
  id: string,
  packets: bigint[],
  blocks: bigint[],
  done: number,
  nonce: bigint,
  single = SETTLE_MAX_PACKETS,
  chunk = SETTLE_CHUNK
): Call[][] {
  if (done >= packets.length) return [];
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
  if (done === 0 && single > 0 && packets.length <= single) {
    return [[gameCall("verify_game", span(0, packets.length))]];
  }
  const chunks: string[][] = [];
  for (let from = done; from < packets.length; from += chunk) {
    chunks.push([hex(nonce), ...span(from, Math.min(from + chunk, packets.length))]);
  }
  return [
    ...chunks.map((c) => [gameCall("verify_actions", c)]),
    ...chunks.map((c) => [gameCall("apply_actions", c)]),
  ];
}

export function buildClaimCall(dungeon: DungeonConfig, id: string, xp: number): Call {
  return {
    contractAddress: dungeon.address,
    entrypoint: dungeon.claim,
    calldata: [id, hex(BigInt(xp))],
  };
}

function chunkItems<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export async function settleAndClaimGame(
  params: SettleAndClaimParams
): Promise<SettleAndClaimResult> {
  const {
    rpcUrl,
    privateKey,
    owner,
    destinationAddress,
    rawId,
    shortId,
    dungeon,
    bagId,
    packets,
    blocks,
    uniqueKills,
    waitForFinality = false,
    shouldAbort,
    onProgress,
  } = params;

  const provider = createProvider(rpcUrl);
  const account = createAccount(rpcUrl, owner, privateKey);

  // Step A: Re-verify claimability on-chain with retries
  const claimableEntries: {
    xp: number;
    beast: Beast;
    status: "capturable" | "evolving";
  }[] = [];

  for (const k of uniqueKills) {
    const a = affixes(dungeon, k.beast);
    const info = await checkBeastStatusWithRetry(
      rpcUrl,
      dungeon,
      owner,
      a,
      k.killBlock,
      destinationAddress
    );
    if (info.status === "capturable" || info.status === "evolving") {
      claimableEntries.push({
        xp: k.encounterXp,
        beast: k.beast,
        status: info.status,
      });
    }
  }

  if (claimableEntries.length === 0) {
    return {
      claimedBeasts: [],
      runBeasts: [],
      skippedCount: 0,
      settlementStrk: 0,
      lastTxHash: "",
    };
  }

  // Ensure Starknet 10-block hash lookback finality (+1 safety block)
  const lastBlock = blocks.at(-1) ?? 0n;
  const targetBlock = lastBlock + BigInt(SETTLE_FINALITY_BLOCKS);
  let currentBlock = BigInt(await provider.getBlockNumber());
  if (currentBlock < targetBlock) {
    if (!waitForFinality) {
      throw new Error(
        `Waiting for Starknet block finality (${Number(targetBlock - currentBlock)} blocks left)`
      );
    }
    while (currentBlock < targetBlock) {
      if (shouldAbort?.()) {
        throw new Error("Settlement aborted before block finality.");
      }
      const rem = Number(targetBlock - currentBlock);
      onProgress?.(
        `Waiting for Starknet finality on #${shortId} (${rem} block${rem === 1 ? "" : "s"} remaining)...`
      );
      await new Promise((r) => setTimeout(r, 4_000));
      currentBlock = BigInt(await provider.getBlockNumber());
    }
  }

  let settlementStrk = 0;
  let lastTxHash = "";

  // Step B: Verify transcript on GAME_CORE (separate from claiming)
  const [verifiedRes, checkpointRes] = await Promise.all([
    provider.callContract({
      contractAddress: GAME_CORE,
      entrypoint: "is_verified",
      calldata: [rawId],
    }),
    provider.callContract({
      contractAddress: GAME_CORE,
      entrypoint: "get_replay_checkpoint",
      calldata: [rawId],
    }),
  ]);
  const alreadyVerified = BigInt(verifiedRes[0] ?? 0) === 1n;
  const done = alreadyVerified ? packets.length : Number(checkpointRes[3] ?? 0);

  if (done < packets.length) {
    let verifyTxs = buildVerifyCalls(rawId, packets, blocks, done, randomNonce64());
    if (done === 0 && packets.length <= SETTLE_MAX_PACKETS && verifyTxs.length === 1) {
      const sim = await simulateCalls(rpcUrl, owner, verifyTxs).catch(() => null);
      if (sim && sim[0]?.revert) {
        if (/block number out of range/i.test(sim[0].revert)) {
          throw new Error(`Block finality not yet reached: ${sim[0].revert}`);
        }
        // Single verify_game exceeded step/gas limit or failed simulation; use chunked verify/apply
        verifyTxs = buildVerifyCalls(
          rawId,
          packets,
          blocks,
          done,
          randomNonce64(),
          0,
          SETTLE_CHUNK
        );
      }
    }

    for (let i = 0; i < verifyTxs.length; i++) {
      onProgress?.(
        verifyTxs.length === 1
          ? `Verifying game #${shortId} (${packets.length} moves)...`
          : `Verifying game #${shortId} (step ${i + 1}/${verifyTxs.length})...`
      );
      const nonce = await fetchSafeNonce(provider, owner);
      const { transaction_hash } = await account.execute(verifyTxs[i], { tip: 0n, nonce });
      const receipt = await waitForReceiptDetails(rpcUrl, transaction_hash);
      lastTxHash = transaction_hash;
      settlementStrk += Number(BigInt(receipt.actual_fee?.amount ?? 0n)) / 1e18;
    }
  }

  // Step C: Claim beasts in safe isolated batches with per-call fallback
  const dungeonCfg = DUNGEONS[dungeon];
  const batches = chunkItems(claimableEntries, CLAIM_BATCH_SIZE);
  const claimedEntries: typeof claimableEntries = [];
  let skippedCount = 0;

  for (let bIdx = 0; bIdx < batches.length; bIdx++) {
    const batch = batches[bIdx];
    const calls = batch.map((e) => buildClaimCall(dungeonCfg, rawId, e.xp));

    let toExecute: typeof batch = [];
    const batchSim = await simulateCalls(rpcUrl, owner, [calls]).catch(() => null);
    if (batchSim && batchSim[0]?.revert === null) {
      toExecute = batch;
    } else if (batchSim && batchSim[0]?.revert) {
      const indivSim = await simulateCalls(
        rpcUrl,
        owner,
        calls.map((c) => [c])
      ).catch(() => null);
      if (indivSim) {
        batch.forEach((entry, idx) => {
          if (indivSim[idx]?.revert === null) {
            toExecute.push(entry);
          } else {
            skippedCount += 1;
          }
        });
      } else {
        toExecute = batch;
      }
    } else {
      toExecute = batch;
    }

    if (toExecute.length === 0) continue;

    onProgress?.(
      batches.length > 1
        ? `Claiming ${toExecute.length} beasts on #${shortId} (batch ${bIdx + 1}/${batches.length})...`
        : `Claiming ${toExecute.length} beast${toExecute.length > 1 ? "s" : ""} on #${shortId}...`
    );
    const execCalls = toExecute.map((e) => buildClaimCall(dungeonCfg, rawId, e.xp));
    const nonce = await fetchSafeNonce(provider, owner);
    const { transaction_hash } = await account.execute(execCalls, { tip: 0n, nonce });
    const receipt = await waitForReceiptDetails(rpcUrl, transaction_hash);
    lastTxHash = transaction_hash;
    settlementStrk += Number(BigInt(receipt.actual_fee?.amount ?? 0n)) / 1e18;
    claimedEntries.push(...toExecute);
  }

  const now = formatTimestamp();
  const claimedBeasts: BeastRecord[] = [];
  const runBeasts: RunRecord["beasts"] = [];

  for (const c of claimedEntries) {
    const d = describeBeast(dungeon, c.beast);
    const captureKind = c.status === "evolving" ? "yoinked" : "minted";
    claimedBeasts.push({
      id: `${shortId}-${c.xp}-${d.species}`,
      species: d.kind,
      prefix: d.prefix,
      suffix: d.suffix,
      tier: d.tier,
      level: c.beast.level,
      attackType: d.attackType,
      collection: dungeon,
      status: "held",
      captureKind,
      gameId: shortId,
      bagId,
      caughtAt: now,
    });
    runBeasts.push({
      tier: d.tier,
      prefix: d.prefix,
      suffix: d.suffix,
      species: d.kind,
      level: c.beast.level,
      attackType: d.attackType,
      captureKind,
    });
  }

  return {
    claimedBeasts,
    runBeasts,
    skippedCount,
    settlementStrk,
    lastTxHash,
  };
}

export async function scanOutstandingBeastClaims(
  rpcUrl: string,
  owner: string,
  destinationAddress?: string,
  onProgress?: (msg: string) => void,
  opts?: { silent?: boolean }
): Promise<PendingClaimGame[]> {
  const provider = createProvider(rpcUrl);
  const [currentBlockNum, allIds, scanCache] = await Promise.all([
    provider.getBlockNumber(),
    fetchAllHeldGameTokenIds(rpcUrl, owner),
    loadScanCache(owner),
  ]);
  const currentBlock = BigInt(currentBlockNum);
  const skipSettled = new Set<string>(scanCache?.settledClaimGameIds ?? []);
  const uncachedIds = [...new Set(allIds)]
    .filter((id) => Boolean(dungeonOf(id)) && !skipSettled.has(id))
    .sort((a, b) => mintedBlockOf(b) - mintedBlockOf(a));
  if (uncachedIds.length === 0) return [];

  const uniqueIds = isDefaultPublicRpc(rpcUrl)
    ? uncachedIds.slice(0, opts?.silent ? 60 : 120)
    : uncachedIds;

  const pendingGames: PendingClaimGame[] = [];
  const newlyDead = new Set<string>();
  const newlySettled = new Set<string>();
  let flushedCount = 0;

  const flushCache = async (force = false) => {
    if (newlyDead.size === 0 && newlySettled.size === 0) return;
    if (!force && newlySettled.size - flushedCount < 16) return;
    flushedCount = newlySettled.size;
    await mergeScanCache(owner, {
      addDeadGameIds: newlyDead,
      addSettledClaimGameIds: newlySettled,
    });
  };

  const CHUNK = 4;

  try {
    for (let i = 0; i < uniqueIds.length; i += CHUNK) {
      const slice = uniqueIds.slice(i, i + CHUNK);
      onProgress?.(
        `Scanning game NFTs (${Math.min(i + slice.length, uniqueIds.length)}/${uniqueIds.length})...`
      );

      const results = await Promise.all(
        slice.map(async (rawId): Promise<PendingClaimGame | null> => {
          const dungeon = dungeonOf(rawId);
          if (!dungeon) return null;

          try {
            const [verifiedRes, transcript] = await Promise.all([
              provider.callContract({
                contractAddress: GAME_CORE,
                entrypoint: "is_verified",
                calldata: [rawId],
              }),
              readTranscript(rpcUrl, rawId),
            ]);
            const { packets, chain } = transcript;
            if (packets.length === 0) return null;

            await ensureSettingsLoaded(rpcUrl, [rawId]);
            const start = await readStartOf(rpcUrl, rawId);

            let local = fromSnapshot(start);
            let state = describe(toSnapshot(local), rawId);
            const namedKills: NamedKillInput[] = [];

            for (let j = 0; j < packets.length; j++) {
              const packet = packets[j];
              const blockHash = chain.hashes[j];
              const actions = decode(packet);
              const lastMove = actions[actions.length - 1]?.type ?? "";
              const before = state;
              local = step(local, rawId, packet, blockHash);
              state = describe(toSnapshot(local), rawId);
              if (before.beast && slewNamed(before, state, lastMove)) {
                namedKills.push({
                  encounterXp: before.xp,
                  killBlock: chain.blocks[j],
                  beast: before.beast,
                });
              }
            }

            if (!state.over) return null;

            if (namedKills.length === 0) {
              newlyDead.add(rawId);
              newlySettled.add(rawId);
              return null;
            }

            const seenKeys = new Set<string>();
            const uniqueKills = namedKills.filter((k) => {
              const a = affixes(dungeon, k.beast);
              const key = `${a.species}:${a.prefix}:${a.suffix}`;
              if (seenKeys.has(key)) return false;
              seenKeys.add(key);
              return true;
            });

            const isVerified = BigInt(verifiedRes[0] ?? 0) === 1n;
            const claimableBeasts: PendingClaimBeast[] = [];
            let allChecksClean = true;

            for (const k of uniqueKills) {
              if (isVerified) {
                const slainRes = await provider
                  .callContract({
                    contractAddress: GAME_CORE,
                    entrypoint: "get_slain_beast",
                    calldata: [rawId, hex(BigInt(k.encounterXp))],
                  })
                  .catch(() => {
                    allChecksClean = false;
                    return null;
                  });
                if (slainRes && BigInt(slainRes[0] ?? 1) !== 0n) {
                  continue;
                }
              }

              const a = affixes(dungeon, k.beast);
              let info: BeastStatusInfo;
              try {
                info = await checkBeastStatusWithRetry(
                  rpcUrl,
                  dungeon,
                  owner,
                  a,
                  k.killBlock,
                  destinationAddress
                );
              } catch {
                allChecksClean = false;
                continue;
              }
              if (info.status === "capturable" || info.status === "evolving") {
                const d = describeBeast(dungeon, k.beast);
                claimableBeasts.push({
                  encounterXp: k.encounterXp,
                  killBlock: k.killBlock.toString(),
                  species: d.kind,
                  prefix: d.prefix,
                  suffix: d.suffix,
                  tier: d.tier,
                  level: k.beast.level,
                  attackType: d.attackType,
                  status: info.status,
                  beast: k.beast,
                });
              }
            }

            if (claimableBeasts.length === 0) {
              newlyDead.add(rawId);
              if (allChecksClean) {
                newlySettled.add(rawId);
              }
              return null;
            }

            let donePackets = packets.length;
            if (!isVerified) {
              const cp = await provider
                .callContract({
                  contractAddress: GAME_CORE,
                  entrypoint: "get_replay_checkpoint",
                  calldata: [rawId],
                })
                .catch(() => ["0x0", "0x0", "0x0", "0x0"]);
              donePackets = Number(cp[3] ?? 0);
            }

            const lastBlock = chain.blocks.at(-1) ?? 0n;
            const targetBlock = lastBlock + BigInt(SETTLE_FINALITY_BLOCKS);
            const blocksUntilReady =
              targetBlock > currentBlock ? Number(targetBlock - currentBlock) : 0;

            return {
              rawId,
              gameId: shortGameId(rawId),
              dungeon,
              bagId: dungeon === "lootBag" ? bagOf(rawId) : undefined,
              level: state.level,
              moves: packets.length,
              isVerified,
              donePackets,
              lastActionBlock: lastBlock.toString(),
              blocksUntilReady,
              packets: packets.map((p) => p.toString()),
              blocks: chain.blocks.map((b) => b.toString()),
              claimableBeasts,
            };
          } catch {
            return null;
          }
        })
      );

      for (const r of results) {
        if (r) pendingGames.push(r);
      }
      await flushCache();
    }
  } finally {
    await flushCache(true);
  }

  return pendingGames;
}

export async function claimOutstandingGameBeasts(
  rpcUrl: string,
  privateKey: string,
  owner: string,
  destinationAddress: string | undefined,
  pendingGame: PendingClaimGame,
  onProgress?: (msg: string) => void
): Promise<SettleAndClaimResult> {
  return settleAndClaimGame({
    rpcUrl,
    privateKey,
    owner,
    destinationAddress,
    rawId: pendingGame.rawId,
    shortId: pendingGame.gameId,
    dungeon: pendingGame.dungeon,
    bagId: pendingGame.bagId,
    packets: pendingGame.packets.map((p) => BigInt(p)),
    blocks: pendingGame.blocks.map((b) => BigInt(b)),
    uniqueKills: pendingGame.claimableBeasts.map((b) => ({
      encounterXp: b.encounterXp,
      killBlock: BigInt(b.killBlock),
      beast: b.beast as Beast,
    })),
    waitForFinality: true,
    onProgress,
  });
}

// Keep replayLocal import used if needed by callers
export { replayLocal };
