import { BEAST_NFT, DUNGEONS, normalizeStarknetAddress, u256 } from "../lib/contracts";
import { createProvider } from "../lib/starknetClient";
import type { BeastCaptureStatus, BeastTier, DungeonMode } from "../types/agent";
import {
  ABSTRACT_BY_COLLECTION,
  ABSTRACT_NAMES,
  LOOT_NAMES,
  NAMES,
  PREFIXES,
  SUFFIXES,
} from "./beast";

const TYPES = ["Magic", "Blade", "Bludgeon"] as const;
const ABSTRACT_TYPES = ["Bludgeon", "Blade", "Magic"] as const;
const KINDS: Record<DungeonMode, string[]> = {
  beastMode: NAMES,
  lootBag: LOOT_NAMES,
  abstract: ABSTRACT_NAMES,
};

export interface Affixes {
  species: number;
  collectionId?: number;
  prefix: number;
  suffix: number;
}

export interface DescribedBeast {
  collection: DungeonMode;
  species: number;
  kind: string;
  name: string;
  prefix: string;
  suffix: string;
  tier: BeastTier;
  attackType: "Blade" | "Bludgeon" | "Magic";
}

export function affixes(
  dungeon: DungeonMode,
  beast: { id: number; specialPrefix: string | null; specialSuffix: string | null }
): Affixes {
  const prefix = PREFIXES.indexOf(beast.specialPrefix ?? "") + 1;
  const suffix = SUFFIXES.indexOf(beast.specialSuffix ?? "") + 1;
  if (dungeon === "abstract") {
    const collectionId = Math.floor((beast.id - 1) / 5) + 1;
    return { species: ABSTRACT_BY_COLLECTION[collectionId - 1], collectionId, prefix, suffix };
  }
  if (dungeon === "lootBag") {
    const group = Math.floor((beast.id - 1) / 5);
    const sub = (beast.id - 1) % 5 >= 3 ? 1 : 0;
    return { species: DUNGEONS.lootBag.firstSpecies + group * 2 + sub, prefix, suffix };
  }
  return { species: DUNGEONS[dungeon].firstSpecies + beast.id - 1, prefix, suffix };
}

export function describeBeast(
  dungeon: DungeonMode,
  beast: { id: number; tier: number; type: "Magic" | "Blade" | "Bludgeon"; specialPrefix: string | null; specialSuffix: string | null }
): DescribedBeast {
  const a = affixes(dungeon, beast);
  const d = DUNGEONS[dungeon];
  const index = Math.max(0, a.species - d.firstSpecies);
  const perType = d.speciesCount / TYPES.length;
  const kind = KINDS[dungeon][index] ?? NAMES[beast.id - 1] ?? `Beast #${a.species}`;
  const prefix = beast.specialPrefix ?? "";
  const suffix = beast.specialSuffix ?? "";
  const tierVal = (
    d ? Math.floor((index % perType) / (perType / 5)) + 1 : beast.tier
  ) as BeastTier;
  const attackType = (
    d ? (dungeon === "abstract" ? ABSTRACT_TYPES : TYPES)[Math.floor(index / perType)] : beast.type
  ) as "Blade" | "Bludgeon" | "Magic";
  return {
    collection: dungeon,
    species: a.species,
    kind,
    name: prefix && suffix ? `"${prefix} ${suffix}" ${kind}` : kind,
    prefix,
    suffix,
    tier: tierVal,
    attackType,
  };
}

export interface BeastStatusInfo {
  status: BeastCaptureStatus;
  claimable: boolean;
  isOwnEvolution?: boolean;
  staker?: string;
  stakedAtBlock?: bigint;
  transformsAt?: number;
}

export function takeable(
  owner: string,
  killBlock: bigint,
  stake: { staker: string; block: bigint }
): boolean {
  return BigInt(stake.staker) !== BigInt(owner) && killBlock > stake.block;
}

export async function checkBeastStatus(
  rpcUrl: string,
  dungeon: DungeonMode,
  owner: string,
  k: Affixes,
  killBlock: bigint | null,
  mainWalletAddress?: string
): Promise<BeastStatusInfo> {
  if (k.prefix <= 0 || k.suffix <= 0) {
    return { status: "uncapturable", claimable: false };
  }
  const provider = createProvider(rpcUrl);
  const dAddr = DUNGEONS[dungeon].address;

  if (dungeon === "abstract" && k.collectionId != null) {
    const res = await provider.callContract({
      contractAddress: dAddr,
      entrypoint: "is_beast_collectable",
      calldata: [String(k.collectionId), String(k.prefix), String(k.suffix)],
    });
    const open = BigInt(res[0] ?? 0) === 1n;
    return { status: open ? "capturable" : "uncapturable", claimable: open };
  }

  const mintedRes = await provider.callContract({
    contractAddress: BEAST_NFT,
    entrypoint: "is_minted",
    calldata: [String(k.species), String(k.prefix), String(k.suffix)],
  });
  if (BigInt(mintedRes[0] ?? 0) === 0n) {
    return { status: "capturable", claimable: true };
  }

  if (dungeon === "beastMode") {
    return { status: "uncapturable", claimable: false };
  }

  const tokenRes = await provider.callContract({
    contractAddress: BEAST_NFT,
    entrypoint: "get_token_id_by_affixes",
    calldata: [String(k.species), String(k.prefix), String(k.suffix)],
  });
  const token = BigInt(tokenRes[0] ?? 0) + (BigInt(tokenRes[1] ?? "0x0") << 128n);
  if (token === 0n) {
    return { status: "capturable", claimable: true };
  }

  const holderRes = await provider.callContract({
    contractAddress: BEAST_NFT,
    entrypoint: "owner_of",
    calldata: u256(token),
  });
  if (BigInt(holderRes[0] ?? 0) !== BigInt(dAddr)) {
    return { status: "uncapturable", claimable: false };
  }

  const stakeRes = await provider.callContract({
    contractAddress: dAddr,
    entrypoint: "beast_stake",
    calldata: u256(token),
  });
  const staker = stakeRes[0] ?? "0x0";
  const transformsAt = Number(BigInt(stakeRes[2] ?? 0));
  const stakedAtBlock = BigInt(stakeRes[4] ?? 0);

  const normOwner = normalizeStarknetAddress(owner);
  const normMain = mainWalletAddress ? normalizeStarknetAddress(mainWalletAddress) : null;
  const stakerVal = BigInt(staker);
  if (
    (normOwner && stakerVal === BigInt(normOwner)) ||
    (normMain && stakerVal === BigInt(normMain))
  ) {
    return {
      status: "uncapturable",
      claimable: false,
      isOwnEvolution: true,
      staker,
      stakedAtBlock,
      transformsAt,
    };
  }

  if (killBlock === null || killBlock > stakedAtBlock) {
    return {
      status: "evolving",
      claimable: true,
      staker,
      stakedAtBlock,
      transformsAt,
    };
  }

  return {
    status: "uncapturable",
    claimable: false,
    staker,
    stakedAtBlock,
    transformsAt,
  };
}

export async function claimableKill(
  rpcUrl: string,
  dungeon: DungeonMode,
  owner: string,
  k: Affixes,
  killBlock: bigint,
  mainWalletAddress?: string
): Promise<boolean> {
  const info = await checkBeastStatus(
    rpcUrl,
    dungeon,
    owner,
    k,
    killBlock,
    mainWalletAddress
  );
  return info.claimable;
}
