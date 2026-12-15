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
  DUNGEONS,
  dungeonOf,
  formatStrkNumber,
  GAME_CORE,
  hex,
  LS_SESSION_ACCOUNT_CLASS,
  LS_SESSION_ACCOUNT_SALT,
  normalizeStarknetAddress,
  ONE_STRK,
  OZ_ACCOUNT_CLASS,
  PG_EVM_REGISTRY,
  shortGameId,
  STRK,
  u256,
} from "./contracts";

const ACTION_COMMITTED = hash.getSelectorFromName("ActionCommitted");
const MAX_NFTS_PER_TX = 40;
const INCLUSION_TIMEOUT_MS = 180_000;
const POLL_MS = 3_000;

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

export async function waitForInclusion(
  rpcUrl: string,
  txHash: string,
  timeoutMs = INCLUSION_TIMEOUT_MS
): Promise<void> {
  const provider = createProvider(rpcUrl);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const receipt = await provider.getTransactionReceipt(txHash).catch(() => undefined);
    if (receipt?.isSuccess() && "block_hash" in receipt.value && receipt.value.block_hash) {
      return;
    }
    if (receipt && (receipt.isReverted() || receipt.isError())) {
      throw new Error(`Transaction ${txHash} reverted on Starknet.`);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  throw new Error(`Transaction ${txHash} timed out waiting for block inclusion.`);
}

export async function isAccountDeployed(
  rpcUrl: string,
  address: string
): Promise<boolean> {
  const norm = normalizeStarknetAddress(address);
  if (!norm) return false;
  try {
    await createProvider(rpcUrl).getClassHashAt(norm);
    return true;
  } catch {
    return false;
  }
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
  const [low, high] = await createProvider(rpcUrl).callContract({
    contractAddress: STRK,
    entrypoint: "balance_of",
    calldata: [norm],
  });
  const wei = BigInt(low) + (BigInt(high) << 128n);
  return { wei, strk: formatStrkNumber(wei) };
}

export async function fetchHeldBeastTokenIds(
  rpcUrl: string,
  owner: string
): Promise<bigint[]> {
  const norm = normalizeStarknetAddress(owner);
  if (!norm) return [];
  const provider = createProvider(rpcUrl);
  const countRes = await provider.callContract({
    contractAddress: BEAST_NFT,
    entrypoint: "balance_of",
    calldata: [norm],
  });
  const count = Number(BigInt(countRes[0] ?? 0));
  if (count <= 0) return [];

  const ids: bigint[] = [];
  const CHUNK = 8;
  for (let start = 0; start < count; start += CHUNK) {
    const batch = Array.from(
      { length: Math.min(CHUNK, count - start) },
      (_, k) => start + k
    );
    const results = await Promise.all(
      batch.map((idx) =>
        provider.callContract({
          contractAddress: BEAST_NFT,
          entrypoint: "token_of_owner_by_index",
          calldata: [norm, hex(BigInt(idx)), "0x0"],
        })
      )
    );
    for (const r of results) {
      ids.push(BigInt(r[0]) + (BigInt(r[1] ?? "0x0") << 128n));
    }
  }
  return ids;
}

export async function fetchAllHeldGameTokenIds(
  rpcUrl: string,
  owner: string
): Promise<string[]> {
  const norm = normalizeStarknetAddress(owner);
  if (!norm) return [];
  const provider = createProvider(rpcUrl);
  const countRes = await provider.callContract({
    contractAddress: GAME_CORE,
    entrypoint: "balance_of",
    calldata: [norm],
  });
  const count = Number(BigInt(countRes[0] ?? 0));
  if (count <= 0) return [];

  const ids: string[] = [];
  const CHUNK = 8;
  for (let start = 0; start < count; start += CHUNK) {
    const batch = Array.from(
      { length: Math.min(CHUNK, count - start) },
      (_, k) => start + k
    );
    const results = await Promise.all(
      batch.map((idx) =>
        provider.callContract({
          contractAddress: GAME_CORE,
          entrypoint: "token_of_owner_by_index",
          calldata: [norm, hex(BigInt(idx)), "0x0"],
        })
      )
    );
    for (const r of results) {
      const id = BigInt(r[0]) + (BigInt(r[1] ?? "0x0") << 128n);
      ids.push("0x" + id.toString(16).padStart(64, "0"));
    }
  }
  return ids;
}

export async function scanOwnedGameNfts(
  rpcUrl: string,
  owner: string
): Promise<OwnedGameToken[]> {
  const norm = normalizeStarknetAddress(owner);
  if (!norm) return [];
  const provider = createProvider(rpcUrl);
  const candidateIds = [...new Set(await fetchAllHeldGameTokenIds(rpcUrl, norm))];
  if (candidateIds.length === 0) return [];

  const owned: OwnedGameToken[] = [];
  const CHUNK = 8;
  for (let i = 0; i < candidateIds.length; i += CHUNK) {
    const slice = candidateIds.slice(i, i + CHUNK);
    const items = await Promise.all(
      slice.map(async (id): Promise<OwnedGameToken | null> => {
        const dungeon = dungeonOf(id);
        if (!dungeon) return null;

        const [verifiedRes, mintedRes] = await Promise.all([
          provider
            .callContract({
              contractAddress: GAME_CORE,
              entrypoint: "is_verified",
              calldata: [id],
            })
            .catch(() => ["0x0"]),
          provider
            .callContract({
              contractAddress: GAME_CORE,
              entrypoint: "minted_at_block_number",
              calldata: [id],
            })
            .catch(() => ["0x0"]),
        ]);
        if (BigInt(verifiedRes[0] ?? 0) === 1n) return null;

        const fromBlock = Number(mintedRes[0] ?? 0);
        const packets: bigint[] = [];
        const hashes: string[] = [];
        let eventsOk = true;
        try {
          for (let token: string | undefined, first = true; first || token; first = false) {
            const page = await provider.getEvents({
              address: GAME_CORE,
              keys: [[ACTION_COMMITTED], [id]],
              from_block: { block_number: fromBlock },
              to_block: "latest",
              chunk_size: 500,
              continuation_token: token,
            });
            for (const ev of page.events) {
              const count = Number(ev.data[0] ?? 0);
              for (const packet of ev.data.slice(1, 1 + count)) {
                packets.push(BigInt(packet));
                hashes.push(ev.block_hash ?? "0x0");
              }
            }
            token = page.continuation_token;
          }
        } catch {
          eventsOk = false;
        }

        let currentLevel: number | undefined = eventsOk && packets.length === 0 ? 1 : undefined;
        const moves = eventsOk ? packets.length : undefined;

        if (packets.length > 0) {
          try {
            const [
              { ensureSettingsLoaded },
              { decodeAdventurer, decodeBag },
              { pinSpecials },
              { replayLocal },
              { levelOf },
            ] = await Promise.all([
              import("../engine/settings"),
              import("../engine/codec"),
              import("../engine/specials"),
              import("../engine/core/engine"),
              import("../engine/items"),
            ]);

            await ensureSettingsLoaded(rpcUrl, [id]);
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
            pinSpecials(id, specials);
            const startSnap = {
              adventurer: decodeAdventurer(BigInt(replayRes[3])),
              bag: decodeBag(BigInt(replayRes[4])),
              over: false,
              specials,
            };
            const snap = replayLocal(startSnap, id, packets, hashes);
            if (snap.over) return null;
            currentLevel = levelOf(snap.adventurer.xp);
          } catch {
            // Keep game with moves count even if replay lookup hits transient RPC error
          }
        }

        const bag = dungeon === "lootBag" ? bagOf(id) : undefined;
        return {
          tokenId: shortGameId(id),
          rawId: id,
          dungeon,
          bagId: bag,
          currentLevel,
          moves,
          selected: false,
          estimatedValueNote: DUNGEONS[dungeon].name,
        };
      })
    );
    for (const item of items) {
      if (item) owned.push(item);
    }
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

async function executeAndWait(
  rpcUrl: string,
  address: string,
  privateKey: string,
  calls: Call[]
): Promise<string> {
  if (!(await isAccountDeployed(rpcUrl, address))) {
    throw new Error("Automation wallet must be deployed on Mainnet before sending transactions.");
  }
  const provider = createProvider(rpcUrl);
  const account = new Account({ provider, address, signer: privateKey });
  const nonce = await provider.getNonceForAddress(address);
  const { transaction_hash } = await account.execute(calls, { tip: 0n, nonce });
  await waitForInclusion(rpcUrl, transaction_hash);
  return transaction_hash;
}

export async function sweepAllBeasts(
  rpcUrl: string,
  privateKey: string,
  owner: string,
  destination: string
): Promise<{ count: number; txHash: string }> {
  const dest = await assertValidDestination(rpcUrl, destination);
  const ids = await fetchHeldBeastTokenIds(rpcUrl, owner);
  if (ids.length === 0) {
    throw new Error("No beasts held in automation wallet to sweep.");
  }
  const calls: Call[] = ids.map((id) => ({
    contractAddress: BEAST_NFT,
    entrypoint: "transfer_from",
    calldata: [owner, dest, ...u256(id)],
  }));
  const txHash = await executeAndWait(rpcUrl, owner, privateKey, calls);
  return { count: ids.length, txHash };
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

export async function withdrawAllAssets(
  rpcUrl: string,
  privateKey: string,
  owner: string,
  destination: string
): Promise<{ beasts: number; games: number; strkSent: number; txHash: string }> {
  const dest = await assertValidDestination(rpcUrl, destination);
  if (!(await isAccountDeployed(rpcUrl, owner))) {
    throw new Error(
      "Automation wallet is not deployed yet. Deploy it first to transfer assets out."
    );
  }

  const provider = createProvider(rpcUrl);
  const account = new Account({ provider, address: owner, signer: privateKey });

  // Always read fresh on-chain ERC-721 enumerable holdings so no beast or game NFT is missed.
  const [beastIds, gameIds] = await Promise.all([
    fetchHeldBeastTokenIds(rpcUrl, owner),
    fetchAllHeldGameTokenIds(rpcUrl, owner),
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

  const strkRes = await fetchStrkBalance(rpcUrl, owner);

  // Estimate fee with a placeholder STRK transfer so we leave enough STRK for gas.
  const estimateCalls: Call[] = [
    ...nftCalls,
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
