import type { DungeonMode } from "../types/agent";

export const DEFAULT_RPC_URL = "https://starknet-rpc.publicnode.com";
export const OZ_ACCOUNT_CLASS =
  "0x061dac032f228abef9c6626f995015233097ae253a7f72d68552db02f2971b8f";
export const STRK =
  "0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d";
export const DTICKET =
  "0x0452810188c4cb3aebd63711a3b445755bc0d6c4f27b923fdd99b1a118858136";
export const SURVIVOR =
  "0x042dd777885ad2c116be96d4d634abc90a26a790ffb5871e037dd5ae7d2ec86b";
export const GAME_CORE =
  "0x03cafe867e9f5dc7ccf73471b98c1d6d6d54804744cef9626accd217b6ad1dd2";
export const GAME_CORE_DEPLOY_BLOCK = 16_000_000;
export const BEAST_NFT =
  "0x00f739e402e52830a736335a0f47d58ec78ba067443c9c6930da182eab2ff8b0";
export const PG_EVM_REGISTRY =
  "0x00c865a977617dc70027c0a7b455ed5a34d1ad615267d8bf5359747a56b31337";
export const LS_SESSION_ACCOUNT_CLASS =
  "0x5b73fb61b1d43327bf6bc8eb5ba1f83ae5ff8a798edcb575a04e6d6f365aed7";
export const LS_SESSION_ACCOUNT_SALT =
  "0x28c0d654fe3920e7ad3c57ec34c195476b373ecd1537a37f5c4fb5234987ed0";
export const DEV_TIP_ADDRESS =
  "0x06167FF0D3dbc201201D2644e79A1F6Bc06F8449ddBE652085b42e3025a27243";

export const SYNTHETIC = 5n << 244n;
export const ONE_STRK = 10n ** 18n;
export const ONE_DTICKET = 10n ** 18n;
export const ONE_SURVIVOR = 10n ** 18n;
export const MAX_REDEEM_PER_TX = 10;
export const SETTLE_MAX_PACKETS = 120;
export const SETTLE_CHUNK = 80;
export const SETTLE_FINALITY_BLOCKS = 11;
export const CLAIM_BATCH_SIZE = 15;

export interface DungeonRuleOverrides {
  healthFloor?: number;
  fightRisk?: number;
  namedFightRisk?: number;
  rareFightRisk?: number;
  weaponCatchUp?: number;
}

export interface DungeonConfig {
  name: string;
  address: string;
  settingsIds: number[];
  claim: "claim_beast" | "claim_collectable";
  firstSpecies: number;
  speciesCount: number;
  rules?: DungeonRuleOverrides;
}

export const DUNGEONS: Record<DungeonMode, DungeonConfig> = {
  beastMode: {
    name: "Beast Mode",
    address:
      "0x075ca042091b8e1418d0510b8d6519a89222ef5f7bbceb0ff760bb3c62c98174",
    settingsIds: [2],
    claim: "claim_beast",
    firstSpecies: 1,
    speciesCount: 75,
  },
  lootBag: {
    name: "Loot Dungeon",
    address:
      "0x03921001b64ad6af2bae27b95c27c465fc8921d9c537f4821eb3023b5889622f",
    settingsIds: [6],
    claim: "claim_collectable",
    firstSpecies: 78,
    speciesCount: 30,
    rules: {
      healthFloor: 0.985,
      fightRisk: 0.2,
      namedFightRisk: 0.35,
      rareFightRisk: 0.45,
      weaponCatchUp: 10,
    },
  },
  abstract: {
    name: "Abstract Dungeon",
    address:
      "0x0181517a272aa72cb61f65997435b3a31083f378783fa3e3a04b6dbd741b5f50",
    settingsIds: [7, 8, 9, 10],
    claim: "claim_collectable",
    firstSpecies: 108,
    speciesCount: 15,
  },
};

export const hex = (n: bigint): string => "0x" + n.toString(16);

export const u256 = (n: bigint): [string, string] => [
  hex(n & ((1n << 128n) - 1n)),
  hex(n >> 128n),
];

export function normalizeStarknetAddress(addr: string): string | null {
  const trimmed = addr.trim();
  if (!/^0x[0-9a-fA-F]{1,64}$/.test(trimmed)) return null;
  return "0x" + BigInt(trimmed).toString(16).padStart(64, "0");
}

export function settingsIdOf(id: string | bigint): number {
  const n = BigInt(id);
  const settings = Number((n >> 128n) & 0xffffffffn);
  return n >> 244n === SYNTHETIC >> 244n && settings === 0 ? 2 : settings;
}

export function dungeonOf(id: string | bigint): DungeonMode | null {
  const settings = settingsIdOf(id);
  const match = (Object.keys(DUNGEONS) as DungeonMode[]).find((k) =>
    DUNGEONS[k].settingsIds.includes(settings)
  );
  return match ?? null;
}

export function bagOf(id: string | bigint): number {
  return Number((BigInt(id) >> 192n) & ((1n << 56n) - 1n));
}

export function mintedBlockOf(id: string | bigint): number {
  try {
    const n = BigInt(id);
    if (n >> 244n === SYNTHETIC >> 244n) return 0;
    const block = Number((n >> 32n) & 0xffffffffn);
    return block >= 1_000_000 && block <= 100_000_000 ? block : 0;
  } catch {
    return 0;
  }
}

export function shortGameId(rawId: string): number {
  const s = normalizeStarknetAddress(rawId) ?? rawId.toLowerCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 1) || 1;
}

export function gameKey(item: {
  rawId?: string;
  tokenId?: number;
  gameId?: number;
}): string {
  return item.rawId ?? String(item.tokenId ?? item.gameId ?? "");
}

export function formatStrkNumber(wei: bigint): number {
  const whole = wei / 10n ** 14n;
  return Number(whole) / 10_000;
}

export function formatTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
