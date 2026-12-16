export type NavTab = "home" | "arena" | "mission" | "vault" | "beasts" | "analytics";

export type DungeonMode = "lootBag" | "abstract" | "beastMode";

export type MissionType = "beast_farm" | "level_grind";

export type StrategyPreset = "optimal" | "safe_grinder" | "rare_hunter" | "custom";

export type RiskProfileId = "survival" | "balanced" | "hunt";

export interface ModePolicyParams {
  healthFloor: number;
  fightRisk: number;
  namedFightRisk: number;
  rareFightRisk: number;
  weaponCatchUp: number;
}

export interface ModePolicyConfig extends ModePolicyParams {
  profile: RiskProfileId;
  customized: boolean;
}

export type DungeonModePolicies = Record<
  DungeonMode,
  Record<MissionType, ModePolicyConfig>
>;

export type BeastTier = 1 | 2 | 3 | 4 | 5;

export type BeastCaptureStatus = "capturable" | "evolving" | "uncapturable";

export interface GearItem {
  slot: "weapon" | "chest" | "head" | "waist" | "foot" | "hand" | "neck" | "ring";
  name: string;
  tier: BeastTier;
  greatness: number;
}

export interface Encounter {
  species: string;
  prefix?: string;
  suffix?: string;
  tier: BeastTier;
  level: number;
  hp: number;
  maxHp: number;
  attackType: "Blade" | "Bludgeon" | "Magic";
  isNamed: boolean;
  isCollectable: boolean;
  captureStatus?: BeastCaptureStatus;
  isOwnEvolution?: boolean;
}

export interface AdventurerStats {
  str: number;
  dex: number;
  vit: number;
  int: number;
  wis: number;
  cha: number;
}

export interface SeatActionLog {
  move: number;
  action: string;
  detail: string;
  outcome: "good" | "warn" | "bad" | "neutral";
  timestamp: string;
}

export interface SeatState {
  seatIndex: number;
  gameId: number;
  rawId?: string;
  dungeon: DungeonMode;
  bagId?: number;
  mission: MissionType;
  targetLevel?: number;
  status: "active" | "combat" | "target_reached" | "gas_paused" | "paused" | "settling";
  level: number;
  xp: number;
  nextLevelXp: number;
  hp: number;
  maxHp: number;
  gold: number;
  moves: number;
  strkSpent: number;
  namedKills: number;
  claimableKills?: number;
  claimedCount: number;
  stats: AdventurerStats;
  gear: (GearItem | null)[];
  encounter: Encounter | null;
  lastAction: string;
  winProb?: number;
  fleeProb?: number;
  decisionReason: string;
  recentLogs: SeatActionLog[];
}

export interface OwnedGameToken {
  tokenId: number;
  rawId?: string;
  dungeon: DungeonMode;
  bagId?: number;
  abstractTier?: number;
  currentLevel?: number;
  moves?: number;
  selected: boolean;
  missionOverride?: MissionType;
  targetLevelOverride?: number;
  previewGear?: string[];
  estimatedValueNote?: string;
}

export interface SurvivingRunToken {
  gameId: number;
  rawId?: string;
  dungeon: DungeonMode;
  bagId?: number;
  level: number;
  hp: number;
  maxHp: number;
  gold: number;
  targetLevel: number;
  reachedAt: string;
}

export interface BeastRecord {
  id: string;
  species: string;
  prefix: string;
  suffix: string;
  tier: BeastTier;
  level: number;
  attackType: "Blade" | "Bludgeon" | "Magic";
  collection: DungeonMode;
  status: "held" | "swept" | "unclaimed";
  captureKind?: "minted" | "yoinked";
  gameId: number;
  bagId?: number;
  caughtAt: string;
}

export interface RunRecord {
  id: number;
  rawId?: string;
  startedAt: string;
  dungeon: DungeonMode;
  bagId?: number;
  mission: MissionType;
  targetLevel?: number;
  outcome: "died" | "returned";
  level: number;
  moves: number;
  gameplayStrk: number;
  settlementStrk: number;
  totalStrk: number;
  namedSlain: number;
  claimed: number;
  unclaimedCount?: number;
  settlementError?: string;
  beasts: {
    tier: BeastTier;
    prefix: string;
    suffix: string;
    species: string;
    level: number;
    attackType: "Blade" | "Bludgeon" | "Magic";
    captureKind?: "minted" | "yoinked";
  }[];
  ending: string;
  txHash: string;
}

export interface PendingClaimBeast {
  encounterXp: number;
  killBlock: string;
  species: string;
  prefix: string;
  suffix: string;
  tier: BeastTier;
  level: number;
  attackType: "Blade" | "Bludgeon" | "Magic";
  status: "capturable" | "evolving";
  beast: unknown;
}

export interface PendingClaimGame {
  rawId: string;
  gameId: number;
  dungeon: DungeonMode;
  bagId?: number;
  level: number;
  moves: number;
  isVerified: boolean;
  donePackets: number;
  lastActionBlock: string;
  blocksUntilReady: number;
  packets: string[];
  blocks: string[];
  claimableBeasts: PendingClaimBeast[];
}

export interface StrategyConfig {
  mission: MissionType;
  targetLevel: number;
  autoReturnSurviving: boolean;
  preset: StrategyPreset;
  parallelSeats: number;
  healthFloor: number;
  fightRisk: number;
  namedFightRisk: number;
  rareFightRisk: number;
  weaponCatchUp: number;
  maxL2Gfri: number;
  maxL1DataGfri: number;
  strkFloor: number;
  autoSweepBeasts: boolean;
  beastBatchSize: number;
  returnBatchSize: number;
  ownedOnly: boolean;
  customRpcUrl: string;
  policies: DungeonModePolicies;
}

export interface GasTelemetry {
  l2Gfri: number;
  l1DataGfri: number;
  status: "cheap" | "moderate" | "high" | "spike";
  estStrkPerMove: number;
  updatedAt: string;
}

export type DestinationStatus =
  | "registry_verified"
  | "deployed_manual"
  | "invalid"
  | "empty";

export interface WalletProfile {
  connected: boolean;
  signerType: "evm" | "starknet";
  signerProvider: string;
  signerAddress: string;
  destinationAddress: string;
  destinationStatus: DestinationStatus;
  burnerAddress: string;
  burnerDeployed: boolean;
  strkBalance: number;
  dticketBalance: number;
  survivorBalance: number;
  wakeLockEnabled: boolean;
  backupExported: boolean;
}
