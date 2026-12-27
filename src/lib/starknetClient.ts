import { Account, CallData, RpcProvider, hash, type Call } from "starknet";
import type {
  DestinationStatus,
  GasTelemetry,
  OwnedGameToken,
} from "../types/agent";
import {
  bagOf,
  BEAST_NFT,
  DEFAULT_RPC_URL,
  DEV_TIP_ADDRESS,
  DTICKET,
  DUNGEONS,
  dungeonOf,
  formatStrkNumber,
  GAME_CORE,
  GAME_CORE_DEPLOY_BLOCK,
  hex,
  LS_SESSION_ACCOUNT_CLASS,
  LS_SESSION_ACCOUNT_SALT,
  MAX_REDEEM_PER_TX,
  mintedBlockOf,
  normalizeStarknetAddress,
  ONE_DTICKET,
  ONE_STRK,
  OZ_ACCOUNT_CLASS,
  PG_EVM_REGISTRY,
  shortGameId,
  STRK,
  SURVIVOR,
  u256,
} from "./contracts";
import { loadHistory, loadScanCache, mergeScanCache } from "./walletStorage";

const ACTION_COMMITTED = hash.getSelectorFromName("ActionCommitted");
const TRANSFER_EVENT = hash.getSelectorFromName("Transfer");
const MAX_NFTS_PER_TX = 40;
const INCLUSION_TIMEOUT_MS = 180_000;
const POLL_MS = 3_000;

const inFlightGameTokenScans = new Map<string, Promise<string[]>>();

export function isDefaultPublicRpc(rpcUrl: string): boolean {
  const trimmed = (rpcUrl || "").trim().toLowerCase();
  return !trimmed || trimmed.includes("publicnode.com");
}

function isRateLimitError(err: unknown): boolean {
  const obj =
    typeof err === "object" && err !== null ? (err as Record<string, unknown>) : null;
  const baseError =
    obj && typeof obj.baseError === "object" && obj.baseError !== null
      ? (obj.baseError as Record<string, unknown>)
      : null;
  const code = typeof baseError?.code === "number" ? baseError.code : undefined;
  if (code === -32005 || code === 429) return true;
  const text = [
    err instanceof Error ? err.message : String(err),
    typeof baseError?.message === "string" ? baseError.message : "",
  ].join(" ");
  return /(\b429\b|-32005|rate[- ]?limit|too many requests)/i.test(text);
}

function isTransientRpcError(err: unknown): boolean {
  const obj =
    typeof err === "object" && err !== null ? (err as Record<string, unknown>) : null;
  const baseError =
    obj && typeof obj.baseError === "object" && obj.baseError !== null
      ? (obj.baseError as Record<string, unknown>)
      : null;
  const code = typeof baseError?.code === "number" ? baseError.code : undefined;
  const text = [
    err instanceof Error ? err.message : String(err),
    typeof baseError?.message === "string" ? baseError.message : "",
  ].join(" ");

  if (
    /(insufficient|not deployed|is closed|reverted on starknet|invalid destination|no beasts|no survivor|enter a valid)/i.test(
      text
    )
  ) {
    return false;
  }
  if (
    code === 63 ||
    code === -32000 ||
    code === -32005 ||
    code === -32603 ||
    code === 429
  ) {
    return true;
  }
  return /(\b429\b|-32005|too many requests|rate[- ]?limit|failed to fetch|networkerror|load failed|\b502\b|\b503\b|\b504\b|timed?\s*out|econnreset|socket hang up|unexpected error|block not found)/i.test(
    text
  );
}

function isOutOfBoundsIndexError(err: unknown): boolean {
  const obj =
    typeof err === "object" && err !== null ? (err as Record<string, unknown>) : null;
  const baseError =
    obj && typeof obj.baseError === "object" && obj.baseError !== null
      ? (obj.baseError as Record<string, unknown>)
      : null;
  const text = [
    err instanceof Error ? err.message : String(err),
    typeof baseError?.message === "string" ? baseError.message : "",
    baseError?.data ? JSON.stringify(baseError.data) : "",
  ].join(" ");
  if (/out of bounds index/i.test(text)) return true;
  // Hex encoding of "ERC721Enum: out of bounds index"
  return /6f7574206f6620626f756e647320696e646578/i.test(text);
}

async function withRpcRetry<T>(
  fn: () => Promise<T>,
  attempts = 3,
  baseDelayMs = 350
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt >= attempts - 1 || !isTransientRpcError(err)) {
        throw err;
      }
      const effectiveBase = isRateLimitError(err)
        ? Math.max(baseDelayMs, 750)
        : baseDelayMs;
      const jitter = Math.floor(Math.random() * 150);
      await new Promise((r) =>
        setTimeout(r, effectiveBase * 2 ** attempt + jitter)
      );
    }
  }
  throw lastErr;
}

export function createProvider(rpcUrl = DEFAULT_RPC_URL): RpcProvider {
  const url = rpcUrl.trim() || DEFAULT_RPC_URL;
  return new RpcProvider({ nodeUrl: url, batch: false });
}

export function createAccount(
  rpcUrl: string,
  address: string,
  privateKey: string
): Account {
  const provider = createProvider(rpcUrl);
  return new Account({ provider, address, signer: privateKey });
}

interface ReceiptEvent {
  from_address?: string;
  keys?: string[];
  data?: string[];
}

export async function waitForInclusionWithEvents(
  rpcUrl: string,
  txHash: string,
  timeoutMs = INCLUSION_TIMEOUT_MS
): Promise<{ blockNumber: bigint; events: ReceiptEvent[] }> {
  const provider = createProvider(rpcUrl);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const receipt = await provider.getTransactionReceipt(txHash).catch(() => undefined);
    if (receipt?.isSuccess() && "block_hash" in receipt.value && receipt.value.block_hash) {
      const val = receipt.value as unknown as {
        block_number?: number | string | bigint;
        events?: ReceiptEvent[];
      };
      return {
        blockNumber: BigInt(val.block_number ?? 0),
        events: val.events ?? [],
      };
    }
    if (receipt && (receipt.isReverted() || receipt.isError())) {
      throw new Error(`Transaction ${txHash} reverted on Starknet.`);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  throw new Error(`Transaction ${txHash} timed out waiting for block inclusion.`);
}

export async function waitForInclusion(
  rpcUrl: string,
  txHash: string,
  timeoutMs = INCLUSION_TIMEOUT_MS
): Promise<void> {
  await waitForInclusionWithEvents(rpcUrl, txHash, timeoutMs);
}

function isContractNotFoundError(err: unknown): boolean {
  const obj =
    typeof err === "object" && err !== null ? (err as Record<string, unknown>) : null;
  const baseError =
    obj && typeof obj.baseError === "object" && obj.baseError !== null
      ? (obj.baseError as Record<string, unknown>)
      : null;
  const baseData =
    baseError && typeof baseError.data === "object" && baseError.data !== null
      ? (baseError.data as Record<string, unknown>)
      : null;
  const objData =
    obj && typeof obj.data === "object" && obj.data !== null
      ? (obj.data as Record<string, unknown>)
      : null;
  const codes = [
    obj?.code,
    baseError?.code,
    baseData?.code,
    objData?.code,
  ];
  if (codes.some((c) => c === 20 || c === "20")) {
    return true;
  }
  const text = [
    err instanceof Error ? err.message : String(err),
    typeof baseError?.message === "string" ? baseError.message : "",
  ].join(" ");
  return /(contract not found|is not deployed|CONTRACT_NOT_FOUND)/i.test(text);
}

export async function checkAccountDeployed(
  rpcUrl: string,
  address: string
): Promise<boolean | null> {
  const norm = normalizeStarknetAddress(address);
  if (!norm) return false;
  try {
    await withRpcRetry(() => createProvider(rpcUrl).getClassHashAt(norm));
    return true;
  } catch (err) {
    if (isContractNotFoundError(err)) return false;
    return null;
  }
}

export async function isAccountDeployed(
  rpcUrl: string,
  address: string
): Promise<boolean> {
  return (await checkAccountDeployed(rpcUrl, address)) === true;
}

export function deriveLootSurvivorAccountAddress(evmAddress: string): string | null {
  const trimmed = evmAddress.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(trimmed)) return null;
  const raw = hash.calculateContractAddressFromHash(
    LS_SESSION_ACCOUNT_SALT,
    LS_SESSION_ACCOUNT_CLASS,
    [trimmed.toLowerCase()],
    0
  );
  return normalizeStarknetAddress(raw);
}

export async function lookupRegistryStarknetAddress(
  rpcUrl: string,
  evmAddress: string
): Promise<string | null> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(evmAddress.trim())) return null;
  const provider = createProvider(rpcUrl);
  try {
    const res = await provider.callContract({
      contractAddress: PG_EVM_REGISTRY,
      entrypoint: "get_starknet_address",
      calldata: [evmAddress.toLowerCase()],
    });
    const raw = res?.[0];
    if (!raw || BigInt(raw) === 0n) return null;
    return normalizeStarknetAddress(raw);
  } catch {
    return null;
  }
}

async function isEvmOwnerOfAccount(
  rpcUrl: string,
  accountAddress: string,
  evmAddress: string
): Promise<boolean> {
  try {
    const res = await createProvider(rpcUrl).callContract({
      contractAddress: accountAddress,
      entrypoint: "get_owner",
      calldata: [],
    });
    return BigInt(res?.[0] ?? 0) === BigInt(evmAddress.toLowerCase());
  } catch {
    return false;
  }
}

export async function resolveLootSurvivorGameAccount(
  rpcUrl: string,
  evmAddress: string
): Promise<{ address: string; status: DestinationStatus } | null> {
  const derived = deriveLootSurvivorAccountAddress(evmAddress);
  if (derived && (await isAccountDeployed(rpcUrl, derived))) {
    const ownerMatch = await isEvmOwnerOfAccount(rpcUrl, derived, evmAddress);
    return {
      address: derived,
      status: ownerMatch ? "registry_verified" : "deployed_manual",
    };
  }

  const regAddr = await lookupRegistryStarknetAddress(rpcUrl, evmAddress);
  if (regAddr && (await isAccountDeployed(rpcUrl, regAddr))) {
    return { address: regAddr, status: "registry_verified" };
  }

  return null;
}

export async function verifyDestinationAddress(
  rpcUrl: string,
  dest: string,
  evmSigner?: string
): Promise<{ normalized: string | null; status: DestinationStatus }> {
  const trimmed = dest.trim();
  if (!trimmed) return { normalized: null, status: "empty" };
  const normalized = normalizeStarknetAddress(trimmed);
  if (!normalized) return { normalized: null, status: "invalid" };

  const deployed = await isAccountDeployed(rpcUrl, normalized);
  if (!deployed) return { normalized, status: "invalid" };

  if (evmSigner && /^0x[0-9a-fA-F]{40}$/.test(evmSigner)) {
    if (await isEvmOwnerOfAccount(rpcUrl, normalized, evmSigner)) {
      return { normalized, status: "registry_verified" };
    }
    try {
      const res = await createProvider(rpcUrl).callContract({
        contractAddress: PG_EVM_REGISTRY,
        entrypoint: "is_associated",
        calldata: [evmSigner.toLowerCase(), normalized],
      });
      if (BigInt(res?.[0] ?? 0) === 1n) {
        return { normalized, status: "registry_verified" };
      }
    } catch {
      // Fallback to deployed_manual if registry read fails
    }
  }

  return { normalized, status: "deployed_manual" };
}

export function classifyGasStatus(
  l2Gfri: number,
  l1DataGfri: number,
  maxL2: number,
  maxL1Data: number
): GasTelemetry["status"] {
  if ((maxL2 > 0 && l2Gfri > maxL2) || (maxL1Data > 0 && l1DataGfri > maxL1Data)) {
    return "spike";
  }
  if (
    (maxL2 > 0 && l2Gfri >= maxL2 * 0.8) ||
    (maxL1Data > 0 && l1DataGfri >= maxL1Data * 0.8) ||
    l2Gfri > 45 ||
    l1DataGfri > 3000
  ) {
    return "high";
  }
  if (l2Gfri > 25 || l1DataGfri > 1500) {
    return "moderate";
  }
  return "cheap";
}

export async function fetchLiveGas(
  rpcUrl: string,
  maxL2: number,
  maxL1Data: number
): Promise<GasTelemetry> {
  const provider = createProvider(rpcUrl);
  const block = (await provider.getBlockWithTxHashes("latest")) as {
    l2_gas_price?: { price_in_fri?: string };
    l1_data_gas_price?: { price_in_fri?: string };
  };
  const gfri = (hexVal?: string) => (hexVal ? Number(BigInt(hexVal)) / 1e9 : 0);
  const l2Gfri = +gfri(block.l2_gas_price?.price_in_fri).toFixed(1);
  const l1DataGfri = +gfri(block.l1_data_gas_price?.price_in_fri).toFixed(1);

  return {
    l2Gfri,
    l1DataGfri,
    status: classifyGasStatus(l2Gfri, l1DataGfri, maxL2, maxL1Data),
    estStrkPerMove: +(
      Math.max(l2Gfri, 1) * 0.00059 +
      l1DataGfri * 0.0000016
    ).toFixed(4),
    updatedAt: new Date().toLocaleTimeString(),
  };
}

export async function fetchStrkBalance(
  rpcUrl: string,
  address: string
): Promise<{ wei: bigint; strk: number }> {
  const norm = normalizeStarknetAddress(address);
  if (!norm) return { wei: 0n, strk: 0 };
  const [low, high] = await withRpcRetry(() =>
    createProvider(rpcUrl).callContract({
      contractAddress: STRK,
      entrypoint: "balance_of",
      calldata: [norm],
    })
  );
  const wei = BigInt(low) + (BigInt(high) << 128n);
  return { wei, strk: formatStrkNumber(wei) };
}

export async function fetchDticketBalance(
  rpcUrl: string,
  address: string
): Promise<{ wei: bigint; tokens: number; whole: number }> {
  const norm = normalizeStarknetAddress(address);
  if (!norm) return { wei: 0n, tokens: 0, whole: 0 };
  const [low, high] = await withRpcRetry(() =>
    createProvider(rpcUrl).callContract({
      contractAddress: DTICKET,
      entrypoint: "balance_of",
      calldata: [norm],
    })
  );
  const wei = BigInt(low) + (BigInt(high) << 128n);
  return {
    wei,
    tokens: formatStrkNumber(wei),
    whole: Number(wei / ONE_DTICKET),
  };
}

export async function fetchSurvivorBalance(
  rpcUrl: string,
  address: string
): Promise<{ wei: bigint; tokens: number }> {
  const norm = normalizeStarknetAddress(address);
  if (!norm) return { wei: 0n, tokens: 0 };
  const [low, high] = await withRpcRetry(() =>
    createProvider(rpcUrl).callContract({
      contractAddress: SURVIVOR,
      entrypoint: "balance_of",
      calldata: [norm],
    })
  );
  const wei = BigInt(low) + (BigInt(high) << 128n);
  return { wei, tokens: formatStrkNumber(wei) };
}

export async function fetchHeldBeastTokenIds(
  rpcUrl: string,
  owner: string
): Promise<bigint[]> {
  const norm = normalizeStarknetAddress(owner);
  if (!norm) return [];
  const provider = createProvider(rpcUrl);
  const CHUNK = 4;

  const enumerate = async (): Promise<bigint[]> => {
    const countRes = await withRpcRetry(() =>
      provider.callContract({
        contractAddress: BEAST_NFT,
        entrypoint: "balance_of",
        calldata: [norm],
      })
    );
    const count = Number(BigInt(countRes[0] ?? 0));
    if (count <= 0) return [];

    const ids: bigint[] = [];
    for (let start = 0; start < count; start += CHUNK) {
      const batch = Array.from(
        { length: Math.min(CHUNK, count - start) },
        (_, k) => start + k
      );
      const results = await Promise.all(
        batch.map((idx) =>
          withRpcRetry(() =>
            provider.callContract({
              contractAddress: BEAST_NFT,
              entrypoint: "token_of_owner_by_index",
              calldata: [norm, hex(BigInt(idx)), "0x0"],
            })
          )
        )
      );
      for (const r of results) {
        ids.push(BigInt(r[0]) + (BigInt(r[1] ?? "0x0") << 128n));
      }
    }
    return ids;
  };

  try {
    return await enumerate();
  } catch (err) {
    if (!isOutOfBoundsIndexError(err)) throw err;
    // Single resync retry when balance changes mid-enumeration or node state lags
    return await enumerate();
  }
}

async function enumerateGamesViaTransferEvents(
  provider: RpcProvider,
  ownerNorm: string,
  fromBlock: number,
  seedHeldIds?: string[]
): Promise<{ ids: string[]; maxEventBlock: number }> {
  let maxEventBlock = fromBlock;

  const fetchPages = async (keys: string[][]) => {
    const out: Array<{
      keys?: string[];
      block_number?: number;
      transaction_index?: number;
      event_index?: number;
    }> = [];
    for (
      let token: string | undefined, first = true;
      first || token;
      first = false
    ) {
      const page = await withRpcRetry(() =>
        provider.getEvents({
          address: GAME_CORE,
          keys,
          from_block: { block_number: fromBlock },
          to_block: "latest",
          chunk_size: 1000,
          continuation_token: token,
        })
      );
      for (const ev of page.events) {
        if (typeof ev.block_number === "number" && ev.block_number > maxEventBlock) {
          maxEventBlock = ev.block_number;
        }
        out.push(ev);
      }
      token = page.continuation_token;
    }
    return out;
  };

  const [inEvents, outEvents] = await Promise.all([
    fetchPages([[TRANSFER_EVENT], [], [ownerNorm]]),
    fetchPages([[TRANSFER_EVENT], [ownerNorm]]),
  ]);

  const lastOp = new Map<string, { order: bigint; dir: 1 | -1 }>();
  if (seedHeldIds) {
    for (const raw of seedHeldIds) {
      const normId = normalizeStarknetAddress(raw);
      if (normId) lastOp.set(normId, { order: -1n, dir: 1 });
    }
  }

  const record = (
    ev: {
      keys?: string[];
      block_number?: number;
      transaction_index?: number;
      event_index?: number;
    },
    dir: 1 | -1
  ) => {
    if (!ev.keys || ev.keys.length < 4) return;
    try {
      const low = BigInt(ev.keys[3]);
      const high = BigInt(ev.keys[4] ?? "0x0");
      const id = "0x" + (low + (high << 128n)).toString(16).padStart(64, "0");
      const order =
        BigInt(ev.block_number ?? 0) * 1_000_000n +
        BigInt(ev.transaction_index ?? 0) * 1_000n +
        BigInt(ev.event_index ?? 0);
      const prev = lastOp.get(id);
      if (!prev || order >= prev.order) {
        lastOp.set(id, { order, dir });
      }
    } catch {
      // Skip malformed event key
    }
  };

  for (const ev of inEvents) record(ev, 1);
  for (const ev of outEvents) record(ev, -1);

  const ids: string[] = [];
  for (const [id, state] of lastOp) {
    if (state.dir === 1) ids.push(id);
  }
  return { ids, maxEventBlock };
}

export async function fetchAllHeldGameTokenIds(
  rpcUrl: string,
  owner: string
): Promise<string[]> {
  const norm = normalizeStarknetAddress(owner);
  if (!norm) return [];
  const key = `${rpcUrl.trim() || DEFAULT_RPC_URL}|${norm}`;
  const existing = inFlightGameTokenScans.get(key);
  if (existing) return existing;

  const task = (async (): Promise<string[]> => {
    const provider = createProvider(rpcUrl);
    const countRes = await withRpcRetry(() =>
      provider.callContract({
        contractAddress: GAME_CORE,
        entrypoint: "balance_of",
        calldata: [norm],
      })
    );
    const count = Number(BigInt(countRes[0] ?? 0));
    if (count <= 0) {
      await mergeScanCache(norm, { heldGameIds: [] });
      return [];
    }

    const enumerateByIndex = async (): Promise<string[]> => {
      const CHUNK = 4;
      const run = async (targetCount: number): Promise<string[]> => {
        const ids: string[] = [];
        for (let start = 0; start < targetCount; start += CHUNK) {
          const batch = Array.from(
            { length: Math.min(CHUNK, targetCount - start) },
            (_, k) => start + k
          );
          const results = await Promise.all(
            batch.map((idx) =>
              withRpcRetry(() =>
                provider.callContract({
                  contractAddress: GAME_CORE,
                  entrypoint: "token_of_owner_by_index",
                  calldata: [norm, hex(BigInt(idx)), "0x0"],
                })
              )
            )
          );
          for (const r of results) {
            const id = BigInt(r[0]) + (BigInt(r[1] ?? "0x0") << 128n);
            ids.push("0x" + id.toString(16).padStart(64, "0"));
          }
        }
        return ids;
      };

      try {
        return await run(count);
      } catch (err) {
        if (!isOutOfBoundsIndexError(err)) throw err;
        const freshRes = await withRpcRetry(() =>
          provider.callContract({
            contractAddress: GAME_CORE,
            entrypoint: "balance_of",
            calldata: [norm],
          })
        );
        const freshCount = Number(BigInt(freshRes[0] ?? 0));
        if (freshCount <= 0) return [];
        return await run(freshCount);
      }
    };

    if (count <= 24) {
      return await enumerateByIndex();
    }

    // For large wallets (e.g. 750–1,100+ historical games), Transfer getEvents uses
    // far fewer RPC calls than per-index enumeration and avoids PublicNode -32005 caps.
    const cache = await loadScanCache(norm);
    if (cache && cache.transferLastBlock > 0 && cache.heldGameIds.length > 0) {
      try {
        const fromBlock = Math.max(
          GAME_CORE_DEPLOY_BLOCK,
          cache.transferLastBlock - 50
        );
        const inc = await enumerateGamesViaTransferEvents(
          provider,
          norm,
          fromBlock,
          cache.heldGameIds
        );
        if (inc.ids.length === count) {
          const latestBlock = await withRpcRetry(() =>
            provider.getBlockNumber()
          ).catch(() => Math.max(inc.maxEventBlock, cache.transferLastBlock));
          await mergeScanCache(norm, {
            transferLastBlock: Math.max(GAME_CORE_DEPLOY_BLOCK, latestBlock - 20),
            heldGameIds: inc.ids,
          });
          return inc.ids;
        }
      } catch {
        // Fall through to full Transfer event scan
      }
    }

    try {
      const full = await enumerateGamesViaTransferEvents(
        provider,
        norm,
        GAME_CORE_DEPLOY_BLOCK
      );
      if (full.ids.length === count) {
        const latestBlock = await withRpcRetry(() =>
          provider.getBlockNumber()
        ).catch(() => full.maxEventBlock);
        await mergeScanCache(norm, {
          transferLastBlock: Math.max(GAME_CORE_DEPLOY_BLOCK, latestBlock - 20),
          heldGameIds: full.ids,
        });
        return full.ids;
      }
    } catch {
      // Fall through to token_of_owner_by_index fallback
    }

    return await enumerateByIndex();
  })().finally(() => {
    inFlightGameTokenScans.delete(key);
  });

  inFlightGameTokenScans.set(key, task);
  return task;
}

export async function scanOwnedGameNfts(
  rpcUrl: string,
  owner: string,
  preloadedIds?: string[]
): Promise<OwnedGameToken[]> {
  const norm = normalizeStarknetAddress(owner);
  if (!norm) return [];
  const provider = createProvider(rpcUrl);
  const allIds = [
    ...new Set(preloadedIds ?? (await fetchAllHeldGameTokenIds(rpcUrl, norm))),
  ];
  if (allIds.length === 0) return [];

  const [scanCache, history] = await Promise.all([
    loadScanCache(norm),
    loadHistory(norm).catch(() => null),
  ]);
  const skipDead = new Set<string>([
    ...(scanCache?.deadGameIds ?? []),
    ...(history?.finishedGameIds ?? []),
  ]);

  const uncachedCandidates = allIds
    .filter((id) => Boolean(dungeonOf(id)) && !skipDead.has(id))
    .sort((a, b) => mintedBlockOf(b) - mintedBlockOf(a));

  if (uncachedCandidates.length === 0) return [];

  const candidateIds = isDefaultPublicRpc(rpcUrl)
    ? uncachedCandidates.slice(0, 120)
    : uncachedCandidates;

  const newlyDead = new Set<string>();
  const newlySettledClaims = new Set<string>();
  let flushedDeadCount = 0;

  const flushCache = async (force = false) => {
    if (newlyDead.size === 0 && newlySettledClaims.size === 0) return;
    if (!force && newlyDead.size - flushedDeadCount < 24) return;
    flushedDeadCount = newlyDead.size;
    await mergeScanCache(norm, {
      addDeadGameIds: newlyDead,
      addSettledClaimGameIds: newlySettledClaims,
    });
  };

  const owned: OwnedGameToken[] = [];

  try {
    // Step A: Batch game_over_batch (100 IDs per RPC call) to skip finished runs cheaply
    const liveCandidates: string[] = [];
    const OVER_BATCH = 100;
    for (let i = 0; i < candidateIds.length; i += OVER_BATCH) {
      const slice = candidateIds.slice(i, i + OVER_BATCH);
      try {
        const res = await withRpcRetry(() =>
          provider.callContract({
            contractAddress: GAME_CORE,
            entrypoint: "game_over_batch",
            calldata: [String(slice.length), ...slice],
          })
        );
        const len = Number(BigInt(res[0] ?? 0));
        if (len === slice.length) {
          for (let j = 0; j < slice.length; j++) {
            if (BigInt(res[1 + j] ?? 0) !== 0n) {
              newlyDead.add(slice[j]);
            } else {
              liveCandidates.push(slice[j]);
            }
          }
          continue;
        }
      } catch {
        // Degrade cleanly if game_over_batch fails on a custom RPC
      }
      liveCandidates.push(...slice);
    }

    await flushCache();
    if (liveCandidates.length === 0) return [];

    // Step B: Batch ActionCommitted getEvents (15 games per RPC call)
    const EVENT_BATCH = 15;
    const packetsByGame = new Map<
      string,
      { packets: bigint[]; hashes: string[]; ok: boolean }
    >();

    for (let i = 0; i < liveCandidates.length; i += EVENT_BATCH) {
      const slice = liveCandidates.slice(i, i + EVENT_BATCH);
      const mintBlocks = await Promise.all(
        slice.map(async (id) => {
          const decoded = mintedBlockOf(id);
          if (decoded > 0) return decoded;
          const res = await withRpcRetry(() =>
            provider.callContract({
              contractAddress: GAME_CORE,
              entrypoint: "minted_at_block_number",
              calldata: [id],
            })
          ).catch(() => ["0x0"]);
          return Number(res[0] ?? 0);
        })
      );
      const positiveBlocks = mintBlocks.filter((b) => b > 0);
      const minBlock =
        positiveBlocks.length > 0
          ? Math.min(...positiveBlocks)
          : GAME_CORE_DEPLOY_BLOCK;

      for (const id of slice) {
        packetsByGame.set(id, { packets: [], hashes: [], ok: true });
      }

      try {
        for (
          let token: string | undefined, first = true;
          first || token;
          first = false
        ) {
          const page = await withRpcRetry(() =>
            provider.getEvents({
              address: GAME_CORE,
              keys: [[ACTION_COMMITTED], slice],
              from_block: { block_number: minBlock },
              to_block: "latest",
              chunk_size: 1000,
              continuation_token: token,
            })
          );
          for (const ev of page.events) {
            const rawKey = ev.keys?.[1];
            const normId = rawKey ? normalizeStarknetAddress(rawKey) : null;
            if (!normId) continue;
            const bucket = packetsByGame.get(normId);
            if (!bucket) continue;
            const count = Number(ev.data[0] ?? 0);
            for (const packet of ev.data.slice(1, 1 + count)) {
              bucket.packets.push(BigInt(packet));
              bucket.hashes.push(ev.block_hash ?? "0x0");
            }
          }
          token = page.continuation_token;
        }
      } catch {
        // Fall back to marking this batch unreadable so games remain visible safely
        for (const id of slice) {
          const bucket = packetsByGame.get(id);
          if (bucket) bucket.ok = false;
        }
      }
    }

    // Separate unstarted games (0 RPC calls needed!) from started games that need replay
    const startedGames: Array<{
      id: string;
      packets: bigint[];
      hashes: string[];
    }> = [];
    for (const id of liveCandidates) {
      const dungeon = dungeonOf(id);
      if (!dungeon) continue;
      const bucket = packetsByGame.get(id);
      if (!bucket || !bucket.ok || bucket.packets.length === 0) {
        const isUnstarted = Boolean(bucket && bucket.ok && bucket.packets.length === 0);
        owned.push({
          tokenId: shortGameId(id),
          rawId: id,
          dungeon,
          bagId: dungeon === "lootBag" ? bagOf(id) : undefined,
          currentLevel: isUnstarted ? 1 : undefined,
          moves: bucket && bucket.ok ? 0 : undefined,
          selected: false,
          estimatedValueNote: DUNGEONS[dungeon].name,
        });
      } else {
        startedGames.push({
          id,
          packets: bucket.packets,
          hashes: bucket.hashes,
        });
      }
    }

    // Step C: Replay only games with committed moves (CHUNK = 4)
    if (startedGames.length > 0) {
      const [
        { ensureSettingsLoaded },
        { decode, fromSnapshot, step, toSnapshot },
        { decodeAdventurer, decodeBag },
        { pinSpecials },
        { describe, slewNamed },
      ] = await Promise.all([
        import("../engine/settings"),
        import("../engine/core/engine"),
        import("../engine/codec"),
        import("../engine/specials"),
        import("../engine/state"),
      ]);

      await ensureSettingsLoaded(
        rpcUrl,
        startedGames.map((g) => g.id)
      ).catch(() => undefined);

      const CHUNK = 4;
      for (let i = 0; i < startedGames.length; i += CHUNK) {
        const slice = startedGames.slice(i, i + CHUNK);
        const items = await Promise.all(
          slice.map(async ({ id, packets, hashes }): Promise<OwnedGameToken | null> => {
            const dungeon = dungeonOf(id);
            if (!dungeon) return null;

            const verifiedRes = await withRpcRetry(() =>
              provider.callContract({
                contractAddress: GAME_CORE,
                entrypoint: "is_verified",
                calldata: [id],
              })
            ).catch(() => ["0x0"]);
            if (BigInt(verifiedRes[0] ?? 0) === 1n) {
              newlyDead.add(id);
              return null;
            }

            let currentLevel: number | undefined;
            try {
              const [overrideRes, replayRes] = await Promise.all([
                withRpcRetry(() =>
                  provider.callContract({
                    contractAddress: GAME_CORE,
                    entrypoint: "get_start_override",
                    calldata: [id],
                  })
                ),
                withRpcRetry(() =>
                  provider.callContract({
                    contractAddress: GAME_CORE,
                    entrypoint: "replay_transcript",
                    calldata: [id, "0", "0", "0", "0"],
                  })
                ),
              ]);

              const specials = overrideRes[2] ?? "0x0";
              pinSpecials(id, specials);
              const startSnap = {
                adventurer: decodeAdventurer(BigInt(replayRes[3])),
                bag: decodeBag(BigInt(replayRes[4])),
                over: false,
                specials,
              };
              let local = fromSnapshot(startSnap);
              let state = describe(toSnapshot(local), id);
              let namedKillCount = 0;

              for (let j = 0; j < packets.length; j++) {
                const packet = packets[j];
                const actions = decode(packet);
                const lastMove = actions[actions.length - 1]?.type ?? "";
                const before = state;
                local = step(local, id, packet, hashes[j]);
                state = describe(toSnapshot(local), id);
                if (before.beast && slewNamed(before, state, lastMove)) {
                  namedKillCount += 1;
                }
              }

              if (state.over) {
                newlyDead.add(id);
                if (namedKillCount === 0) {
                  newlySettledClaims.add(id);
                }
                return null;
              }
              currentLevel = state.level;
            } catch {
              // Keep game with moves count even if replay lookup hits transient RPC error
            }

            return {
              tokenId: shortGameId(id),
              rawId: id,
              dungeon,
              bagId: dungeon === "lootBag" ? bagOf(id) : undefined,
              currentLevel,
              moves: packets.length,
              selected: false,
              estimatedValueNote: DUNGEONS[dungeon].name,
            };
          })
        );

        for (const item of items) {
          if (item) owned.push(item);
        }
        await flushCache();
      }
    }
  } finally {
    await flushCache(true);
  }

  return owned;
}

export async function deployAutomationAccount(
  rpcUrl: string,
  privateKey: string,
  publicKey: string,
  address: string
): Promise<string> {
  if (await isAccountDeployed(rpcUrl, address)) {
    return "already-deployed";
  }
  const { strk } = await fetchStrkBalance(rpcUrl, address);
  if (strk < 0.25) {
    throw new Error("Deposit at least 0.5-1 STRK first to pay account deployment gas.");
  }
  const account = createAccount(rpcUrl, address, privateKey);
  const { transaction_hash } = await account.deployAccount({
    classHash: OZ_ACCOUNT_CLASS,
    constructorCalldata: CallData.compile({ publicKey }),
    addressSalt: publicKey,
  });
  await waitForInclusion(rpcUrl, transaction_hash);
  return transaction_hash;
}

async function assertValidDestination(rpcUrl: string, destination: string): Promise<string> {
  const norm = normalizeStarknetAddress(destination);
  if (!norm) throw new Error("Destination Starknet address is missing or invalid.");
  if (!(await isAccountDeployed(rpcUrl, norm))) {
    throw new Error(
      "Destination Starknet address is not deployed on Mainnet. Refusing transfer to protect your assets."
    );
  }
  return norm;
}

async function executeAndWaitWithReceipt(
  rpcUrl: string,
  address: string,
  privateKey: string,
  calls: Call[]
): Promise<{ txHash: string; blockNumber: bigint; events: ReceiptEvent[] }> {
  if (!(await isAccountDeployed(rpcUrl, address))) {
    throw new Error("Automation wallet must be deployed on Mainnet before sending transactions.");
  }
  const provider = createProvider(rpcUrl);
  const account = new Account({ provider, address, signer: privateKey });
  const nonce = await provider.getNonceForAddress(address);
  const { transaction_hash } = await account.execute(calls, { tip: 0n, nonce });
  const { blockNumber, events } = await waitForInclusionWithEvents(rpcUrl, transaction_hash);
  return { txHash: transaction_hash, blockNumber, events };
}

async function executeAndWait(
  rpcUrl: string,
  address: string,
  privateKey: string,
  calls: Call[]
): Promise<string> {
  const { txHash } = await executeAndWaitWithReceipt(rpcUrl, address, privateKey, calls);
  return txHash;
}

function extractMintedGameIdsFromEvents(
  events: ReceiptEvent[] | undefined,
  owner: string
): string[] {
  if (!events || events.length === 0) return [];
  const coreBig = BigInt(GAME_CORE);
  const ownerBig = BigInt(owner);
  const transferBig = BigInt(TRANSFER_EVENT);
  const seen = new Set<string>();
  const out: string[] = [];

  for (const ev of events) {
    if (!ev.from_address || !ev.keys || ev.keys.length < 4) continue;
    try {
      if (BigInt(ev.from_address) !== coreBig) continue;
      if (BigInt(ev.keys[0]) !== transferBig) continue;
      if (BigInt(ev.keys[1]) !== 0n) continue;
      if (BigInt(ev.keys[2]) !== ownerBig) continue;
      const low = BigInt(ev.keys[3]);
      const high = BigInt(ev.keys[4] ?? "0x0");
      const rawId = "0x" + (low + (high << 128n)).toString(16).padStart(64, "0");
      if (!seen.has(rawId)) {
        seen.add(rawId);
        out.push(rawId);
      }
    } catch {
      // Ignore malformed event keys
    }
  }
  return out;
}

export async function sweepSurvivorTokens(
  rpcUrl: string,
  privateKey: string,
  owner: string,
  destination: string
): Promise<{ amount: number; txHash: string }> {
  const dest = await assertValidDestination(rpcUrl, destination);
  if (!(await isAccountDeployed(rpcUrl, owner))) {
    throw new Error(
      "Automation wallet is not deployed yet. Deploy it first to transfer SURVIVOR out."
    );
  }
  const bal = await fetchSurvivorBalance(rpcUrl, owner);
  if (bal.wei === 0n) {
    throw new Error("No SURVIVOR tokens held in automation wallet to transfer.");
  }
  const calls: Call[] = [
    {
      contractAddress: SURVIVOR,
      entrypoint: "transfer",
      calldata: [dest, ...u256(bal.wei)],
    },
  ];
  const txHash = await executeAndWait(rpcUrl, owner, privateKey, calls);
  return { amount: bal.tokens, txHash };
}

export async function sweepAllBeasts(
  rpcUrl: string,
  privateKey: string,
  owner: string,
  destination: string
): Promise<{ count: number; survivorSent: number; txHash: string }> {
  const dest = await assertValidDestination(rpcUrl, destination);
  const [ids, survivorRes] = await Promise.all([
    fetchHeldBeastTokenIds(rpcUrl, owner),
    fetchSurvivorBalance(rpcUrl, owner).catch(() => ({ wei: 0n, tokens: 0 })),
  ]);
  if (ids.length === 0 && survivorRes.wei === 0n) {
    throw new Error("No beasts or SURVIVOR held in automation wallet to sweep.");
  }
  const calls: Call[] = [
    ...ids.map((id) => ({
      contractAddress: BEAST_NFT,
      entrypoint: "transfer_from",
      calldata: [owner, dest, ...u256(id)],
    })),
    ...(survivorRes.wei > 0n
      ? [
          {
            contractAddress: SURVIVOR,
            entrypoint: "transfer",
            calldata: [dest, ...u256(survivorRes.wei)],
          },
        ]
      : []),
  ];
  const txHash = await executeAndWait(rpcUrl, owner, privateKey, calls);
  return { count: ids.length, survivorSent: survivorRes.tokens, txHash };
}

export async function returnGameNfts(
  rpcUrl: string,
  privateKey: string,
  owner: string,
  destination: string,
  rawIds: string[]
): Promise<{ count: number; txHash: string }> {
  const dest = await assertValidDestination(rpcUrl, destination);
  const validIds = rawIds.filter((id) => /^0x[0-9a-fA-F]+$/.test(id));
  if (validIds.length === 0) {
    throw new Error("No on-chain game IDs provided to return.");
  }
  const allCalls: Call[] = validIds.map((id) => ({
    contractAddress: GAME_CORE,
    entrypoint: "transfer_from",
    calldata: [owner, dest, ...u256(BigInt(id))],
  }));
  let lastTxHash = "";
  for (let i = 0; i < allCalls.length; i += MAX_NFTS_PER_TX) {
    const chunk = allCalls.slice(i, i + MAX_NFTS_PER_TX);
    lastTxHash = await executeAndWait(rpcUrl, owner, privateKey, chunk);
  }
  return { count: validIds.length, txHash: lastTxHash };
}

export async function redeemDtickets(
  rpcUrl: string,
  privateKey: string,
  owner: string,
  count: number,
  onProgress?: (msg: string) => void
): Promise<{ count: number; rawIds: string[]; mintBlock: bigint; txHash: string }> {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error("Enter a valid ticket count (at least 1).");
  }
  if (!(await isAccountDeployed(rpcUrl, owner))) {
    throw new Error("Automation wallet must be deployed on Mainnet before redeeming tickets.");
  }

  const provider = createProvider(rpcUrl);
  const beastMode = DUNGEONS.beastMode.address;
  const [closedRes, costRes, bal, beforeList] = await Promise.all([
    provider
      .callContract({
        contractAddress: beastMode,
        entrypoint: "is_closed",
        calldata: [],
      })
      .catch(() => ["0x0"]),
    provider
      .callContract({
        contractAddress: beastMode,
        entrypoint: "cost_to_play",
        calldata: [],
      })
      .catch(() => [hex(ONE_DTICKET)]),
    fetchDticketBalance(rpcUrl, owner),
    fetchAllHeldGameTokenIds(rpcUrl, owner).catch(() => null as string[] | null),
  ]);

  if (BigInt(closedRes[0] ?? 0) !== 0n) {
    throw new Error("Beast Mode dungeon is currently closed.");
  }

  const unitCost = BigInt(costRes[0] ?? ONE_DTICKET);
  const totalCost = unitCost * BigInt(count);
  if (bal.wei < totalCost) {
    throw new Error("Insufficient DTICKET balance in automation wallet.");
  }

  const beforeIds = beforeList ? new Set(beforeList) : null;
  const mintedIds: string[] = [];
  const mintedSeen = new Set<string>();
  const totalBatches = Math.ceil(count / MAX_REDEEM_PER_TX);
  let remaining = count;
  let batchNum = 0;
  let lastTxHash = "";
  let lastMintBlock = 0n;
  while (remaining > 0) {
    batchNum += 1;
    const chunkCount = Math.min(remaining, MAX_REDEEM_PER_TX);
    onProgress?.(
      totalBatches > 1
        ? `Minting ${chunkCount} Beast Mode game${chunkCount > 1 ? "s" : ""} from DTICKETs (batch ${batchNum}/${totalBatches})...`
        : `Minting ${chunkCount} Beast Mode game${chunkCount > 1 ? "s" : ""} from DTICKETs...`
    );
    const recipients = Array<string>(chunkCount).fill(owner);
    const calls: Call[] = [
      {
        contractAddress: DTICKET,
        entrypoint: "approve",
        calldata: [beastMode, ...u256(unitCost * BigInt(chunkCount))],
      },
      {
        contractAddress: beastMode,
        entrypoint: "new_game_batch",
        calldata: [hex(BigInt(chunkCount)), ...recipients, "0x0"],
      },
    ];
    const execRes = await executeAndWaitWithReceipt(rpcUrl, owner, privateKey, calls);
    lastTxHash = execRes.txHash;
    if (execRes.blockNumber > lastMintBlock) {
      lastMintBlock = execRes.blockNumber;
    }
    for (const id of extractMintedGameIdsFromEvents(execRes.events, owner)) {
      if (!mintedSeen.has(id)) {
        mintedSeen.add(id);
        mintedIds.push(id);
      }
    }
    remaining -= chunkCount;
  }

  // Fallback to balance diff only if pre-scan succeeded and receipt event parsing missed any IDs
  if (mintedIds.length < count && beforeIds !== null) {
    for (let attempt = 0; attempt < 2 && mintedIds.length < count; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 1500));
      const afterList = await fetchAllHeldGameTokenIds(rpcUrl, owner).catch(() => []);
      for (const id of afterList) {
        if (!beforeIds.has(id) && !mintedSeen.has(id)) {
          mintedSeen.add(id);
          mintedIds.push(id);
        }
      }
    }
  }

  return { count, rawIds: mintedIds, mintBlock: lastMintBlock, txHash: lastTxHash };
}

export async function withdrawAllAssets(
  rpcUrl: string,
  privateKey: string,
  owner: string,
  destination: string
): Promise<{
  beasts: number;
  games: number;
  strkSent: number;
  dticketsSent: number;
  survivorSent: number;
  txHash: string;
}> {
  const dest = await assertValidDestination(rpcUrl, destination);
  if (!(await isAccountDeployed(rpcUrl, owner))) {
    throw new Error(
      "Automation wallet is not deployed yet. Deploy it first to transfer assets out."
    );
  }

  const provider = createProvider(rpcUrl);
  const account = new Account({ provider, address: owner, signer: privateKey });

  // Always read fresh on-chain ERC-721 enumerable holdings and ERC-20 token balances so nothing is missed.
  const [beastIds, gameIds, dticketRes, survivorRes] = await Promise.all([
    fetchHeldBeastTokenIds(rpcUrl, owner),
    fetchAllHeldGameTokenIds(rpcUrl, owner),
    fetchDticketBalance(rpcUrl, owner).catch(() => ({ wei: 0n, tokens: 0, whole: 0 })),
    fetchSurvivorBalance(rpcUrl, owner).catch(() => ({ wei: 0n, tokens: 0 })),
  ]);

  const nftCalls: Call[] = [
    ...beastIds.map((id) => ({
      contractAddress: BEAST_NFT,
      entrypoint: "transfer_from",
      calldata: [owner, dest, ...u256(id)],
    })),
    ...gameIds.map((id) => ({
      contractAddress: GAME_CORE,
      entrypoint: "transfer_from",
      calldata: [owner, dest, ...u256(BigInt(id))],
    })),
  ];

  // Execute overflow NFT chunks before the final tx so step limits are never exceeded.
  let lastTxHash = "";
  while (nftCalls.length > MAX_NFTS_PER_TX) {
    const chunk = nftCalls.splice(0, MAX_NFTS_PER_TX);
    const chunkNonce = await provider.getNonceForAddress(owner);
    const { transaction_hash } = await account.execute(chunk, { tip: 0n, nonce: chunkNonce });
    await waitForInclusion(rpcUrl, transaction_hash);
    lastTxHash = transaction_hash;
  }

  const dticketCalls: Call[] =
    dticketRes.wei > 0n
      ? [
          {
            contractAddress: DTICKET,
            entrypoint: "transfer",
            calldata: [dest, ...u256(dticketRes.wei)],
          },
        ]
      : [];

  const survivorCalls: Call[] =
    survivorRes.wei > 0n
      ? [
          {
            contractAddress: SURVIVOR,
            entrypoint: "transfer",
            calldata: [dest, ...u256(survivorRes.wei)],
          },
        ]
      : [];

  const strkRes = await fetchStrkBalance(rpcUrl, owner);

  // Estimate fee with a placeholder STRK transfer so we leave enough STRK for gas.
  const estimateCalls: Call[] = [
    ...nftCalls,
    ...dticketCalls,
    ...survivorCalls,
    {
      contractAddress: STRK,
      entrypoint: "transfer",
      calldata: [dest, ...u256(1n)],
    },
  ];
  const fee = await account.estimateInvokeFee(estimateCalls, { tip: 0n });
  const safetyBuffer = fee.overall_fee * 2n + ONE_STRK / 20n;
  const sendableWei = strkRes.wei > safetyBuffer ? strkRes.wei - safetyBuffer : 0n;

  const finalCalls: Call[] = [
    ...nftCalls,
    ...dticketCalls,
    ...survivorCalls,
    ...(sendableWei > 0n
      ? [
          {
            contractAddress: STRK,
            entrypoint: "transfer",
            calldata: [dest, ...u256(sendableWei)],
          },
        ]
      : []),
  ];

  if (finalCalls.length === 0) {
    if (lastTxHash) {
      return {
        beasts: beastIds.length,
        games: gameIds.length,
        strkSent: 0,
        dticketsSent: 0,
        survivorSent: 0,
        txHash: lastTxHash,
      };
    }
    throw new Error("Nothing withdrawable found (STRK balance below gas reserve).");
  }

  const nonce = await provider.getNonceForAddress(owner);
  const { transaction_hash } = await account.execute(finalCalls, { tip: 0n, nonce });
  await waitForInclusion(rpcUrl, transaction_hash);

  return {
    beasts: beastIds.length,
    games: gameIds.length,
    strkSent: formatStrkNumber(sendableWei),
    dticketsSent: dticketRes.tokens,
    survivorSent: survivorRes.tokens,
    txHash: transaction_hash,
  };
}

export async function sendStrkTip(
  rpcUrl: string,
  privateKey: string,
  owner: string,
  amountStrk: number
): Promise<{ amountStrk: number; txHash: string }> {
  if (!Number.isFinite(amountStrk) || amountStrk <= 0) {
    throw new Error("Enter a valid tip amount greater than 0 STRK.");
  }
  const recipient = normalizeStarknetAddress(DEV_TIP_ADDRESS);
  if (!recipient) {
    throw new Error("Developer tip address is invalid.");
  }
  if (!(await isAccountDeployed(rpcUrl, owner))) {
    throw new Error("Automation wallet must be deployed on Mainnet before sending a tip.");
  }

  const tipWei = BigInt(Math.round(amountStrk * 1e6)) * 10n ** 12n;
  if (tipWei <= 0n) {
    throw new Error("Tip amount is too small.");
  }

  const strkRes = await fetchStrkBalance(rpcUrl, owner);
  const gasBuffer = ONE_STRK / 20n;
  if (strkRes.wei < tipWei + gasBuffer) {
    throw new Error(
      `Insufficient STRK (keeps 0.05 STRK gas reserve; max tip ~${Math.max(0, strkRes.strk - 0.05).toFixed(2)} STRK).`
    );
  }

  const txHash = await executeAndWait(rpcUrl, owner, privateKey, [
    {
      contractAddress: STRK,
      entrypoint: "transfer",
      calldata: [recipient, ...u256(tipWei)],
    },
  ]);

  return { amountStrk, txHash };
}
