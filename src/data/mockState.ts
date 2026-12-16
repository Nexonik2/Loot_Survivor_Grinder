import type {
  BeastRecord,
  DungeonMode,
  DungeonModePolicies,
  GasTelemetry,
  ModePolicyParams,
  OwnedGameToken,
  RiskProfileId,
  RunRecord,
  SeatState,
  StrategyConfig,
  SurvivingRunToken,
  WalletProfile,
} from "../types/agent";

export const INITIAL_WALLET: WalletProfile = {
  connected: true,
  signerType: "evm",
  signerProvider: "Rabby / EVM Session",
  signerAddress: "0x04a9c2e8f17b3d905c6e1a84b20f9d73e6128a4c5f9b03e1d74a8c2e90f5demo",
  destinationAddress: "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789demo",
  destinationStatus: "registry_verified",
  burnerAddress: "0x07c3e91b40d2a8f615b9c3e072a4f81d6c530b9e24a1f708c3d65e19a4b8demo",
  burnerDeployed: true,
  strkBalance: 50.32,
  dticketBalance: 12,
  survivorBalance: 42,
  wakeLockEnabled: true,
  backupExported: false,
};

export const EMPTY_WALLET: WalletProfile = {
  connected: false,
  signerType: "evm",
  signerProvider: "",
  signerAddress: "",
  destinationAddress: "",
  destinationStatus: "empty",
  burnerAddress: "",
  burnerDeployed: false,
  strkBalance: 0,
  dticketBalance: 0,
  survivorBalance: 0,
  wakeLockEnabled: false,
  backupExported: false,
};

export const INITIAL_GAS: GasTelemetry = {
  l2Gfri: 17.6,
  l1DataGfri: 25.3,
  status: "cheap",
  estStrkPerMove: 0.0104,
  updatedAt: "Just now",
};

export const GAS_PRESETS: {
  id: "strict" | "balanced" | "relaxed";
  label: string;
  desc: string;
  maxL2: number;
  maxL1Data: number;
}[] = [
  {
    id: "strict",
    label: "Strict",
    desc: "Cheapest blocks only",
    maxL2: 40,
    maxL1Data: 1000,
  },
  {
    id: "balanced",
    label: "Balanced",
    desc: "Recommended default",
    maxL2: 60,
    maxL1Data: 2500,
  },
  {
    id: "relaxed",
    label: "Relaxed",
    desc: "Push through busy blocks",
    maxL2: 120,
    maxL1Data: 5000,
  },
];

export const RISK_PROFILE_PRESETS: Record<
  RiskProfileId,
  {
    label: string;
    shortLabel: string;
    tagline: string;
    params: ModePolicyParams;
  }
> = {
  survival: {
    label: "Prioritize Survival",
    shortLabel: "Survival",
    tagline: "High ambush buffer & flee-first combat discipline",
    params: {
      healthFloor: 0.99,
      fightRisk: 0.12,
      namedFightRisk: 0.2,
      rareFightRisk: 0.28,
      weaponCatchUp: 8,
    },
  },
  balanced: {
    label: "Balanced",
    shortLabel: "Balanced",
    tagline: "Proven optimal (+16.5% T1-T2 yield across 143k runs)",
    params: {
      healthFloor: 0.985,
      fightRisk: 0.2,
      namedFightRisk: 0.35,
      rareFightRisk: 0.45,
      weaponCatchUp: 10,
    },
  },
  hunt: {
    label: "Prioritize Hunt",
    shortLabel: "Hunt",
    tagline: "Bolder odds on uncollected named & T1-T2 beasts",
    params: {
      healthFloor: 0.975,
      fightRisk: 0.22,
      namedFightRisk: 0.42,
      rareFightRisk: 0.55,
      weaponCatchUp: 10,
    },
  },
};

export const DUNGEON_META: Record<
  DungeonMode,
  {
    label: string;
    dot: string;
    traits: string[];
  }
> = {
  lootBag: {
    label: "Loot Dungeon",
    dot: "bg-[#80ff00]",
    traits: [
      "Free Loot Bag Gear",
      "10 Starting Gold",
      "30 Claimable Beasts",
      "Market Open",
    ],
  },
  abstract: {
    label: "Abstract Dungeon",
    dot: "bg-purple-400",
    traits: [
      "Tiered Starter Loadouts",
      "15 Claimable Beasts",
      "Abstract Beast Pool",
    ],
  },
  beastMode: {
    label: "Beast Mode",
    dot: "bg-amber-400",
    traits: [
      "Random Starting Stats",
      "40 Starting Gold",
      "75 Claimable Beasts",
    ],
  },
};

export function createDefaultPolicies(): DungeonModePolicies {
  const makeEntry = (profile: RiskProfileId) => ({
    profile,
    customized: false,
    ...RISK_PROFILE_PRESETS[profile].params,
  });

  return {
    lootBag: {
      beast_farm: makeEntry("balanced"),
      level_grind: makeEntry("survival"),
    },
    abstract: {
      beast_farm: makeEntry("balanced"),
      level_grind: makeEntry("survival"),
    },
    beastMode: {
      beast_farm: makeEntry("balanced"),
      level_grind: makeEntry("survival"),
    },
  };
}

export const INITIAL_STRATEGY: StrategyConfig = {
  mission: "beast_farm",
  targetLevel: 10,
  autoReturnSurviving: true,
  preset: "optimal",
  parallelSeats: 6,
  healthFloor: 0.985,
  fightRisk: 0.2,
  namedFightRisk: 0.35,
  rareFightRisk: 0.45,
  weaponCatchUp: 10,
  maxL2Gfri: 60,
  maxL1DataGfri: 2500,
  strkFloor: 10,
  autoSweepBeasts: true,
  beastBatchSize: 10,
  returnBatchSize: 4,
  ownedOnly: true,
  customRpcUrl: "https://starknet-rpc.publicnode.com",
  policies: createDefaultPolicies(),
};

export function mergeStrategyConfig(
  saved?: Partial<StrategyConfig> | null
): StrategyConfig {
  const defaults = createDefaultPolicies();
  const savedPolicies = saved?.policies;
  const dungeons: DungeonMode[] = ["lootBag", "abstract", "beastMode"];
  const mergedPolicies = { ...defaults };

  for (const d of dungeons) {
    mergedPolicies[d] = {
      beast_farm: {
        ...defaults[d].beast_farm,
        ...(savedPolicies?.[d]?.beast_farm ?? {}),
      },
      level_grind: {
        ...defaults[d].level_grind,
        ...(savedPolicies?.[d]?.level_grind ?? {}),
      },
    };
  }

  const savedL1 = saved?.maxL1DataGfri;
  const migratedL1 =
    savedL1 === undefined
      ? INITIAL_STRATEGY.maxL1DataGfri
      : savedL1 === 70
        ? 1000
        : savedL1 === 200
          ? 5000
          : savedL1 <= 200
            ? 2500
            : savedL1;

  return {
    ...INITIAL_STRATEGY,
    ...(saved ?? {}),
    maxL1DataGfri: migratedL1,
    policies: mergedPolicies,
  };
}

export const STRATEGY_PRESETS: Record<
  Exclude<StrategyConfig["preset"], "custom">,
  {
    label: string;
    tagline: string;
    healthFloor: number;
    fightRisk: number;
    namedFightRisk: number;
    rareFightRisk: number;
    weaponCatchUp: number;
  }
> = {
  optimal: {
    label: "Proven Optimal",
    tagline: "+16.5% T1-T2 yield across 143k simulated runs",
    healthFloor: 0.985,
    fightRisk: 0.2,
    namedFightRisk: 0.35,
    rareFightRisk: 0.45,
    weaponCatchUp: 10,
  },
  safe_grinder: {
    label: "Safe Level Grinder",
    tagline: "High survival probability for Grind-to-Level-X missions",
    healthFloor: 0.99,
    fightRisk: 0.12,
    namedFightRisk: 0.2,
    rareFightRisk: 0.28,
    weaponCatchUp: 8,
  },
  rare_hunter: {
    label: "Aggressive T1-T2 Hunter",
    tagline: "Takes bolder odds on uncollected Tier 1 & 2 named beasts",
    healthFloor: 0.975,
    fightRisk: 0.22,
    namedFightRisk: 0.42,
    rareFightRisk: 0.55,
    weaponCatchUp: 10,
  },
};

export const INITIAL_SEATS: SeatState[] = [
  {
    seatIndex: 1,
    gameId: 104821,
    dungeon: "lootBag",
    bagId: 553,
    mission: "beast_farm",
    status: "combat",
    level: 24,
    xp: 612,
    nextLevelXp: 625,
    hp: 412,
    maxHp: 445,
    gold: 74,
    moves: 96,
    strkSpent: 1.02,
    namedKills: 4,
    claimedCount: 4,
    stats: { str: 5, dex: 21, vit: 18, int: 2, wis: 1, cha: 6 },
    gear: [
      { slot: "weapon", name: "Katana", tier: 1, greatness: 17 },
      { slot: "chest", name: "Ornate Chestplate", tier: 1, greatness: 14 },
      { slot: "head", name: "Crown", tier: 1, greatness: 11 },
      { slot: "waist", name: "Brightsilk Sash", tier: 1, greatness: 9 },
      { slot: "foot", name: "Holy Greaves", tier: 1, greatness: 12 },
      { slot: "hand", name: "Holy Gauntlets", tier: 1, greatness: 10 },
      { slot: "neck", name: "Necklace", tier: 1, greatness: 15 },
      { slot: "ring", name: "Titanium Ring", tier: 1, greatness: 8 },
    ],
    encounter: {
      species: "Surtr",
      prefix: "Morbid",
      suffix: "Roar",
      tier: 1,
      level: 34,
      hp: 148,
      maxHp: 295,
      attackType: "Bludgeon",
      isNamed: true,
      isCollectable: true,
    },
    lastAction: "Fight (Rare Risk)",
    winProb: 78,
    fleeProb: 90,
    decisionReason: "Claimable T1 named beast - 78% win exceeds 55% rare threshold",
    recentLogs: [
      { move: 96, action: "Attack", detail: 'Hit "Morbid Roar" Surtr for 147 dmg', outcome: "good", timestamp: "4s ago" },
      { move: 95, action: "Explore", detail: 'Ambushed by T1 "Morbid Roar" Surtr L34', outcome: "warn", timestamp: "12s ago" },
      { move: 94, action: "Market", detail: "Bought 2x Potion (12 gold) to hold 98.5% HP floor", outcome: "neutral", timestamp: "19s ago" },
    ],
  },
  {
    seatIndex: 2,
    gameId: 104824,
    dungeon: "lootBag",
    bagId: 5389,
    mission: "beast_farm",
    status: "active",
    level: 19,
    xp: 374,
    nextLevelXp: 400,
    hp: 325,
    maxHp: 325,
    gold: 118,
    moves: 68,
    strkSpent: 0.71,
    namedKills: 2,
    claimedCount: 2,
    stats: { str: 3, dex: 17, vit: 14, int: 1, wis: 2, cha: 5 },
    gear: [
      { slot: "weapon", name: "Ghost Wand", tier: 1, greatness: 16 },
      { slot: "chest", name: "Divine Robe", tier: 1, greatness: 13 },
      { slot: "head", name: "Divine Hood", tier: 1, greatness: 10 },
      { slot: "waist", name: "War Belt", tier: 1, greatness: 12 },
      { slot: "foot", name: "Divine Slippers", tier: 1, greatness: 9 },
      null,
      { slot: "neck", name: "Amulet", tier: 1, greatness: 11 },
      { slot: "ring", name: "Gold Ring", tier: 1, greatness: 14 },
    ],
    encounter: null,
    lastAction: "Explore",
    decisionReason: "HP 100% ≥ 98.5% floor - exploring for XP & collectable beasts",
    recentLogs: [
      { move: 68, action: "Explore", detail: "Found 24 gold chest in dungeon corridor", outcome: "good", timestamp: "6s ago" },
      { move: 67, action: "Slay", detail: 'Slayed T4 "Rune Root" Tengu (Claimable ✓)', outcome: "good", timestamp: "15s ago" },
      { move: 66, action: "Upgrade", detail: "+1 DEX (flee 90% maintained)", outcome: "neutral", timestamp: "24s ago" },
    ],
  },
  {
    seatIndex: 3,
    gameId: 104827,
    dungeon: "lootBag",
    bagId: 5686,
    mission: "level_grind",
    targetLevel: 10,
    status: "target_reached",
    level: 10,
    xp: 108,
    nextLevelXp: 121,
    hp: 190,
    maxHp: 190,
    gold: 64,
    moves: 31,
    strkSpent: 0.34,
    namedKills: 0,
    claimedCount: 0,
    stats: { str: 2, dex: 9, vit: 7, int: 0, wis: 0, cha: 3 },
    gear: [
      { slot: "weapon", name: "Warhammer", tier: 1, greatness: 15 },
      { slot: "chest", name: "Demon Husk", tier: 1, greatness: 12 },
      { slot: "head", name: "Helm", tier: 2, greatness: 9 },
      { slot: "waist", name: "Ornate Belt", tier: 1, greatness: 10 },
      { slot: "foot", name: "Studded Leather Boots", tier: 3, greatness: 7 },
      { slot: "hand", name: "Ornate Gauntlets", tier: 1, greatness: 11 },
      null,
      { slot: "ring", name: "Silver Ring", tier: 2, greatness: 9 },
    ],
    encounter: null,
    lastAction: "Target Lv. 10 Reached",
    decisionReason: "Adventurer reached Lv. 10 safely - queued for GAME_CORE.transfer_from return",
    recentLogs: [
      { move: 31, action: "Halt", detail: "Level 10 threshold achieved - awaiting batch return", outcome: "good", timestamp: "18s ago" },
      { move: 30, action: "Upgrade", detail: "+1 VIT, +1 DEX, topped off HP to 190/190", outcome: "good", timestamp: "22s ago" },
    ],
  },
  {
    seatIndex: 4,
    gameId: 104830,
    dungeon: "abstract",
    mission: "beast_farm",
    status: "combat",
    level: 21,
    xp: 452,
    nextLevelXp: 484,
    hp: 268,
    maxHp: 355,
    gold: 49,
    moves: 73,
    strkSpent: 0.78,
    namedKills: 3,
    claimedCount: 3,
    stats: { str: 4, dex: 19, vit: 16, int: 3, wis: 2, cha: 4 },
    gear: [
      { slot: "weapon", name: "Scimitar", tier: 2, greatness: 14 },
      { slot: "chest", name: "Holy Chestplate", tier: 1, greatness: 12 },
      { slot: "head", name: "Ancient Helm", tier: 1, greatness: 11 },
      { slot: "waist", name: "Heavy Belt", tier: 2, greatness: 9 },
      { slot: "foot", name: "Holy Greaves", tier: 1, greatness: 8 },
      { slot: "hand", name: "Gauntlets", tier: 3, greatness: 7 },
      { slot: "neck", name: "Pendant", tier: 1, greatness: 10 },
      null,
    ],
    encounter: {
      species: "Bandit",
      prefix: "Doom",
      suffix: "Tear",
      tier: 5,
      level: 36,
      hp: 82,
      maxHp: 190,
      attackType: "Bludgeon",
      isNamed: true,
      isCollectable: false,
    },
    lastAction: "Flee (Already Claimed)",
    winProb: 74,
    fleeProb: 90,
    decisionReason: "Species already claimed on-chain - using strict 80% plain win floor",
    recentLogs: [
      { move: 73, action: "Flee", detail: "Escaping already-claimed Bandit (74% < 80% safe bar)", outcome: "neutral", timestamp: "3s ago" },
      { move: 72, action: "Explore", detail: 'Encountered "Doom Tear" Bandit L36', outcome: "warn", timestamp: "11s ago" },
    ],
  },
  {
    seatIndex: 5,
    gameId: 104833,
    dungeon: "lootBag",
    bagId: 553,
    mission: "level_grind",
    targetLevel: 10,
    status: "active",
    level: 8,
    xp: 72,
    nextLevelXp: 81,
    hp: 155,
    maxHp: 160,
    gold: 42,
    moves: 24,
    strkSpent: 0.25,
    namedKills: 0,
    claimedCount: 0,
    stats: { str: 1, dex: 7, vit: 6, int: 0, wis: 0, cha: 2 },
    gear: [
      { slot: "weapon", name: "Katana", tier: 1, greatness: 11 },
      { slot: "chest", name: "Ornate Chestplate", tier: 1, greatness: 9 },
      { slot: "head", name: "Crown", tier: 1, greatness: 8 },
      { slot: "waist", name: "Brightsilk Sash", tier: 1, greatness: 6 },
      { slot: "foot", name: "Holy Greaves", tier: 1, greatness: 7 },
      { slot: "hand", name: "Holy Gauntlets", tier: 1, greatness: 7 },
      null,
      null,
    ],
    encounter: null,
    lastAction: "Explore",
    decisionReason: "Grind mode (Lv. 8/10) - 2 levels remaining to auto-return threshold",
    recentLogs: [
      { move: 24, action: "Explore", detail: "Dodged trap (+16 XP) - 9 XP to Lv. 9", outcome: "good", timestamp: "9s ago" },
      { move: 23, action: "Fight", detail: "Defeated plain Goblin L9 cleanly", outcome: "good", timestamp: "16s ago" },
    ],
  },
  {
    seatIndex: 6,
    gameId: 104838,
    dungeon: "beastMode",
    mission: "beast_farm",
    status: "combat",
    level: 16,
    xp: 271,
    nextLevelXp: 289,
    hp: 218,
    maxHp: 265,
    gold: 88,
    moves: 54,
    strkSpent: 0.56,
    namedKills: 1,
    claimedCount: 1,
    stats: { str: 4, dex: 14, vit: 11, int: 2, wis: 3, cha: 5 },
    gear: [
      { slot: "weapon", name: "Grimoire", tier: 2, greatness: 13 },
      { slot: "chest", name: "Silk Robe", tier: 2, greatness: 10 },
      { slot: "head", name: "Linen Hood", tier: 4, greatness: 8 },
      { slot: "waist", name: "Sash", tier: 3, greatness: 7 },
      { slot: "foot", name: "Shoes", tier: 4, greatness: 6 },
      { slot: "hand", name: "Wool Gloves", tier: 5, greatness: 5 },
      null,
      { slot: "ring", name: "Bronze Ring", tier: 3, greatness: 8 },
    ],
    encounter: {
      species: "Talos",
      prefix: "Wrath",
      suffix: "Grasp",
      tier: 2,
      level: 26,
      hp: 164,
      maxHp: 220,
      attackType: "Bludgeon",
      isNamed: true,
      isCollectable: true,
    },
    lastAction: "Fight (Rare Risk)",
    winProb: 67,
    fleeProb: 88,
    decisionReason: "Claimable T2 named beast - 67% win exceeds 55% rare floor",
    recentLogs: [
      { move: 54, action: "Attack", detail: 'Critical strike on "Wrath Grasp" Talos for 56 dmg', outcome: "good", timestamp: "5s ago" },
      { move: 53, action: "Explore", detail: 'Encountered T2 "Wrath Grasp" Talos L26', outcome: "warn", timestamp: "14s ago" },
    ],
  },
];

export const INITIAL_OWNED_GAMES: OwnedGameToken[] = [
  { tokenId: 105001, dungeon: "lootBag", bagId: 553, currentLevel: 1, moves: 0, selected: true, previewGear: ["Katana", "Ornate Chestplate", "Crown"], estimatedValueNote: "T1 Weapon + T1 Chest" },
  { tokenId: 105002, dungeon: "lootBag", bagId: 553, currentLevel: 7, moves: 21, selected: true, previewGear: ["Katana", "Ornate Chestplate", "Crown"], estimatedValueNote: "T1 Weapon + T1 Chest" },
  { tokenId: 105003, dungeon: "lootBag", bagId: 5389, currentLevel: 1, moves: 0, selected: true, previewGear: ["Ghost Wand", "Divine Robe", "War Belt"], estimatedValueNote: "T1 Magic Set" },
  { tokenId: 105004, dungeon: "lootBag", bagId: 5389, currentLevel: 5, moves: 14, selected: true, previewGear: ["Ghost Wand", "Divine Robe", "War Belt"], estimatedValueNote: "T1 Magic Set" },
  { tokenId: 105005, dungeon: "lootBag", bagId: 5686, currentLevel: 1, moves: 0, selected: true, previewGear: ["Warhammer", "Demon Husk", "Ornate Belt"], estimatedValueNote: "T1 Bludgeon Tank" },
  { tokenId: 105006, dungeon: "lootBag", bagId: 5686, currentLevel: 1, moves: 0, selected: true, previewGear: ["Warhammer", "Demon Husk", "Ornate Belt"], estimatedValueNote: "T1 Bludgeon Tank" },
  { tokenId: 105007, dungeon: "abstract", abstractTier: 3, currentLevel: 1, moves: 0, selected: true, previewGear: ["60 Starting Gold", "12 Rolled Stats"], estimatedValueNote: "Abstract Tier 3" },
  { tokenId: 105008, dungeon: "abstract", abstractTier: 3, currentLevel: 1, moves: 0, selected: false, previewGear: ["60 Starting Gold", "12 Rolled Stats"], estimatedValueNote: "Abstract Tier 3" },
  { tokenId: 105009, dungeon: "beastMode", currentLevel: 1, moves: 0, selected: false, previewGear: ["40 Starting Gold", "12 Rolled Stats"], estimatedValueNote: "Standard Beast Mode" },
  { tokenId: 105010, dungeon: "lootBag", bagId: 553, currentLevel: 1, moves: 0, selected: false, previewGear: ["Katana", "Ornate Chestplate", "Crown"], estimatedValueNote: "T1 Weapon + T1 Chest" },
];

export const INITIAL_SURVIVING_RETURNS: SurvivingRunToken[] = [
  { gameId: 104827, dungeon: "lootBag", bagId: 5686, level: 10, hp: 190, maxHp: 190, gold: 64, targetLevel: 10, reachedAt: "Just now" },
  { gameId: 104799, dungeon: "lootBag", bagId: 553, level: 10, hp: 175, maxHp: 190, gold: 52, targetLevel: 10, reachedAt: "6m ago" },
  { gameId: 104784, dungeon: "lootBag", bagId: 5389, level: 11, hp: 205, maxHp: 205, gold: 89, targetLevel: 10, reachedAt: "14m ago" },
];

export const INITIAL_BEASTS: BeastRecord[] = [
  // Held in burner (7/10 waiting for Option A batch sweep)
  { id: "b-1", species: "Enfield", prefix: "Skull", suffix: "Growl", tier: 5, level: 34, attackType: "Blade", collection: "lootBag", status: "held", gameId: 31, bagId: 5389, caughtAt: "18m ago" },
  { id: "b-2", species: "Tengu", prefix: "Rune", suffix: "Root", tier: 4, level: 33, attackType: "Magic", collection: "lootBag", status: "held", gameId: 31, bagId: 5389, caughtAt: "18m ago" },
  { id: "b-3", species: "Leshy", prefix: "Dire", suffix: "Grasp", tier: 3, level: 38, attackType: "Magic", collection: "lootBag", status: "held", gameId: 31, bagId: 5389, caughtAt: "18m ago" },
  { id: "b-4", species: "Wulver", prefix: "Beast", suffix: "Song", tier: 4, level: 38, attackType: "Blade", collection: "lootBag", status: "held", gameId: 31, bagId: 5389, caughtAt: "18m ago" },
  { id: "b-5", species: "Enfield", prefix: "Agony", suffix: "Moon", tier: 5, level: 27, attackType: "Blade", collection: "lootBag", status: "held", gameId: 32, bagId: 5686, caughtAt: "21m ago" },
  { id: "b-6", species: "Wulver", prefix: "Chimeric", suffix: "Instrument", tier: 4, level: 30, attackType: "Blade", collection: "lootBag", status: "held", gameId: 32, bagId: 5686, caughtAt: "21m ago" },
  { id: "b-7", species: "Strix", prefix: "Apocalypse", suffix: "Glow", tier: 4, level: 20, attackType: "Blade", collection: "lootBag", status: "held", gameId: 32, bagId: 5686, caughtAt: "21m ago" },

  // Swept to main wallet
  { id: "b-8", species: "Surtr", prefix: "Morbid", suffix: "Roar", tier: 1, level: 40, attackType: "Bludgeon", collection: "lootBag", status: "swept", gameId: 9, bagId: 5686, caughtAt: "11h ago" },
  { id: "b-9", species: "Koschei", prefix: "Chimeric", suffix: "Shout", tier: 1, level: 19, attackType: "Magic", collection: "lootBag", status: "swept", gameId: 14, bagId: 5389, caughtAt: "10h ago" },
  { id: "b-10", species: "Dybbuk", prefix: "Dragon", suffix: "Growl", tier: 1, level: 21, attackType: "Magic", collection: "lootBag", status: "swept", gameId: 14, bagId: 5389, caughtAt: "10h ago" },
  { id: "b-11", species: "Gashadokuro", prefix: "Vortex", suffix: "Growl", tier: 1, level: 19, attackType: "Bludgeon", collection: "lootBag", status: "swept", gameId: 16, bagId: 5389, caughtAt: "2h ago" },
  { id: "b-12", species: "Nuckelavee", prefix: "Agony", suffix: "Form", tier: 1, level: 23, attackType: "Blade", collection: "lootBag", status: "swept", gameId: 17, bagId: 5686, caughtAt: "2h ago" },
  { id: "b-13", species: "Talos", prefix: "Wrath", suffix: "Grasp", tier: 2, level: 30, attackType: "Bludgeon", collection: "lootBag", status: "swept", gameId: 17, bagId: 5686, caughtAt: "2h ago" },
  { id: "b-14", species: "Siren", prefix: "Plague", suffix: "Root", tier: 2, level: 22, attackType: "Magic", collection: "lootBag", status: "swept", gameId: 24, bagId: 5389, caughtAt: "1h ago" },
  { id: "b-15", species: "Aspidochelone", prefix: "Horror", suffix: "Bite", tier: 2, level: 34, attackType: "Bludgeon", collection: "lootBag", status: "swept", gameId: 24, bagId: 5389, caughtAt: "1h ago" },
  { id: "b-16", species: "Akhlut", prefix: "Skull", suffix: "Form", tier: 2, level: 24, attackType: "Blade", collection: "lootBag", status: "swept", gameId: 22, bagId: 553, caughtAt: "1h ago" },
  { id: "b-17", species: "Humbaba", prefix: "Grim", suffix: "Tear", tier: 4, level: 81, attackType: "Bludgeon", collection: "lootBag", status: "swept", gameId: 25, bagId: 553, caughtAt: "25m ago" },
  { id: "b-18", species: "Bandit", prefix: "Doom", suffix: "Tear", tier: 5, level: 19, attackType: "Bludgeon", collection: "abstract", status: "swept", gameId: 6, caughtAt: "13h ago" },
  { id: "b-19", species: "Megatur", prefix: "Maelstrom", suffix: "Bite", tier: 3, level: 21, attackType: "Bludgeon", collection: "abstract", status: "swept", gameId: 6, caughtAt: "13h ago" },
];

export const INITIAL_RUNS: RunRecord[] = [
  {
    id: 32,
    startedAt: "2026-12-09 09:26Z",
    dungeon: "lootBag",
    bagId: 5686,
    mission: "beast_farm",
    outcome: "died",
    level: 17,
    moves: 59,
    gameplayStrk: 0.64,
    settlementStrk: 1.63,
    totalStrk: 2.27,
    namedSlain: 3,
    claimed: 3,
    beasts: [
      { tier: 5, prefix: "Agony", suffix: "Moon", species: "Enfield", level: 27, attackType: "Blade" },
      { tier: 4, prefix: "Chimeric", suffix: "Instrument", species: "Wulver", level: 30, attackType: "Blade" },
      { tier: 4, prefix: "Apocalypse", suffix: "Glow", species: "Strix", level: 20, attackType: "Blade" },
    ],
    ending: "Died at level 17 while exploring from 163/295 HP",
    txHash: "0x1d12fb35aa2e0ab9fdffbef7f5f815d117a8b1427c5c15b91a7b0ae8c3cd1b7",
  },
  {
    id: 31,
    startedAt: "2026-12-09 09:24Z",
    dungeon: "lootBag",
    bagId: 5389,
    mission: "beast_farm",
    outcome: "died",
    level: 22,
    moves: 88,
    gameplayStrk: 0.94,
    settlementStrk: 2.54,
    totalStrk: 3.48,
    namedSlain: 5,
    claimed: 4,
    beasts: [
      { tier: 5, prefix: "Skull", suffix: "Growl", species: "Enfield", level: 34, attackType: "Blade" },
      { tier: 5, prefix: "Viper", suffix: "Shadow", species: "Bugbear", level: 33, attackType: "Bludgeon" },
      { tier: 4, prefix: "Rune", suffix: "Root", species: "Tengu", level: 33, attackType: "Magic" },
      { tier: 3, prefix: "Dire", suffix: "Grasp", species: "Leshy", level: 38, attackType: "Magic" },
      { tier: 4, prefix: "Beast", suffix: "Song", species: "Wulver", level: 38, attackType: "Blade" },
    ],
    ending: "Died at level 22 while exploring from 415/415 HP",
    txHash: "0x5706c633ded3b5968efcd4f8d7320ab23bdac7089c0141d930a26e0c1d7ac40",
  },
  {
    id: 25,
    startedAt: "2026-12-09 09:18Z",
    dungeon: "lootBag",
    bagId: 553,
    mission: "beast_farm",
    outcome: "died",
    level: 31,
    moves: 145,
    gameplayStrk: 1.51,
    settlementStrk: 3.65,
    totalStrk: 5.16,
    namedSlain: 6,
    claimed: 6,
    beasts: [
      { tier: 5, prefix: "Honour", suffix: "Glow", species: "Domovoi", level: 21, attackType: "Bludgeon" },
      { tier: 4, prefix: "Mind", suffix: "Tear", species: "Humbaba", level: 20, attackType: "Bludgeon" },
      { tier: 5, prefix: "Brimstone", suffix: "Sun", species: "Kamaitachi", level: 49, attackType: "Blade" },
      { tier: 3, prefix: "Woe", suffix: "Shadow", species: "Leshy", level: 26, attackType: "Magic" },
      { tier: 5, prefix: "Golem", suffix: "Peak", species: "Kodama", level: 62, attackType: "Magic" },
      { tier: 4, prefix: "Grim", suffix: "Tear", species: "Humbaba", level: 81, attackType: "Bludgeon" },
    ],
    ending: 'Died at level 31 while fleeing from 243/595 HP against "Demon Tear" Colossus L57',
    txHash: "0x63be324ad277444cc9a9724b23cbe7825091ce49ae6b4befb7557da32eaf459",
  },
  {
    id: 24,
    startedAt: "2026-12-09 09:18Z",
    dungeon: "lootBag",
    bagId: 5389,
    mission: "beast_farm",
    outcome: "died",
    level: 30,
    moves: 121,
    gameplayStrk: 1.32,
    settlementStrk: 2.87,
    totalStrk: 4.19,
    namedSlain: 4,
    claimed: 4,
    beasts: [
      { tier: 2, prefix: "Plague", suffix: "Root", species: "Siren", level: 22, attackType: "Magic" },
      { tier: 2, prefix: "Vortex", suffix: "Whisper", species: "Talos", level: 25, attackType: "Bludgeon" },
      { tier: 2, prefix: "Horror", suffix: "Bite", species: "Aspidochelone", level: 34, attackType: "Bludgeon" },
      { tier: 5, prefix: "Armageddon", suffix: "Grasp", species: "Domovoi", level: 56, attackType: "Bludgeon" },
    ],
    ending: 'Died at level 30 while fleeing from 391/565 HP against "Death Instrument" Gorgon L83',
    txHash: "0x8a41e2007b11c6c91d903f4d8e2c7710a2947f5d24a78201aa9c5192e7b1102",
  },
  {
    id: 22,
    startedAt: "2026-12-09 09:13Z",
    dungeon: "lootBag",
    bagId: 553,
    mission: "beast_farm",
    outcome: "died",
    level: 31,
    moves: 171,
    gameplayStrk: 1.79,
    settlementStrk: 4.87,
    totalStrk: 6.66,
    namedSlain: 12,
    claimed: 9,
    beasts: [
      { tier: 2, prefix: "Skull", suffix: "Form", species: "Akhlut", level: 24, attackType: "Blade" },
      { tier: 3, prefix: "Empyrean", suffix: "Bender", species: "Leshy", level: 22, attackType: "Magic" },
      { tier: 3, prefix: "Maelstrom", suffix: "Grasp", species: "Fomorian", level: 41, attackType: "Bludgeon" },
      { tier: 4, prefix: "Plague", suffix: "Moon", species: "Kikimora", level: 56, attackType: "Magic" },
    ],
    ending: 'Died at level 31 while fleeing from 442/565 HP against "Dusk Bender" Nemeanlion L88',
    txHash: "0x44f08c2e9731a66a9b235f8102ab794b00e8931a6d201c9f0832a1774cd19f0",
  },
  {
    id: 17,
    startedAt: "2026-12-09 09:13Z",
    dungeon: "lootBag",
    bagId: 5686,
    mission: "beast_farm",
    outcome: "died",
    level: 38,
    moves: 177,
    gameplayStrk: 1.88,
    settlementStrk: 6.39,
    totalStrk: 8.27,
    namedSlain: 18,
    claimed: 16,
    beasts: [
      { tier: 1, prefix: "Agony", suffix: "Form", species: "Nuckelavee", level: 23, attackType: "Blade" },
      { tier: 2, prefix: "Wrath", suffix: "Grasp", species: "Talos", level: 30, attackType: "Bludgeon" },
      { tier: 2, prefix: "Gale", suffix: "Peak", species: "Talos", level: 68, attackType: "Bludgeon" },
      { tier: 3, prefix: "Phoenix", suffix: "Roar", species: "Fomorian", level: 45, attackType: "Bludgeon" },
    ],
    ending: "Died at level 38 while exploring from 247/775 HP",
    txHash: "0x91cb5e1270a448fe021d0c9b11773a408d5f902e3a110a5e9c72110b51a33d1",
  },
  {
    id: 14,
    startedAt: "2026-12-09 00:23Z",
    dungeon: "lootBag",
    bagId: 5389,
    mission: "beast_farm",
    outcome: "died",
    level: 20,
    moves: 68,
    gameplayStrk: 0.72,
    settlementStrk: 2.21,
    totalStrk: 2.93,
    namedSlain: 5,
    claimed: 4,
    beasts: [
      { tier: 1, prefix: "Chimeric", suffix: "Shout", species: "Koschei", level: 19, attackType: "Magic" },
      { tier: 1, prefix: "Storm", suffix: "Song", species: "Surtr", level: 25, attackType: "Bludgeon" },
      { tier: 1, prefix: "Dragon", suffix: "Growl", species: "Dybbuk", level: 21, attackType: "Magic" },
    ],
    ending: "Died at level 20 while exploring from 84/325 HP",
    txHash: "0x72ab3e1090f2411c6b109d2c44f72110a5e9c72110b51a33d1411c6b109d2c4",
  },
  {
    id: 6,
    startedAt: "2026-12-08 21:42Z",
    dungeon: "abstract",
    mission: "beast_farm",
    outcome: "died",
    level: 23,
    moves: 79,
    gameplayStrk: 1.12,
    settlementStrk: 2.54,
    totalStrk: 3.66,
    namedSlain: 6,
    claimed: 5,
    beasts: [
      { tier: 1, prefix: "Bramble", suffix: "Grasp", species: "Hand of Bekda", level: 21, attackType: "Bludgeon" },
      { tier: 3, prefix: "Maelstrom", suffix: "Bite", species: "Megatur", level: 21, attackType: "Bludgeon" },
      { tier: 4, prefix: "Damnation", suffix: "Song", species: "Treasure Toad", level: 38, attackType: "Bludgeon" },
      { tier: 5, prefix: "Doom", suffix: "Tear", species: "Bandit", level: 19, attackType: "Bludgeon" },
    ],
    ending: "Died at level 23 while exploring from 353/355 HP",
    txHash: "0x38ce91a209b44100d72a1c4f61098b3e220a18f7c492011a4b29f810cc0291a",
  },
  {
    id: 101,
    startedAt: "2026-12-09 10:42Z",
    dungeon: "lootBag",
    bagId: 553,
    mission: "level_grind",
    targetLevel: 10,
    outcome: "returned",
    level: 10,
    moves: 29,
    gameplayStrk: 0.31,
    settlementStrk: 0.14,
    totalStrk: 0.45,
    namedSlain: 0,
    claimed: 0,
    beasts: [],
    ending: "Reached Lv. 10 safely (175/190 HP) - NFT returned to signer wallet",
    txHash: "0x52a1994bc78201a7e2910b4c6f18e93a20c8d1f730b51a4e91c7d02a10f64b2",
  },
  {
    id: 102,
    startedAt: "2026-12-09 10:36Z",
    dungeon: "lootBag",
    bagId: 5389,
    mission: "level_grind",
    targetLevel: 10,
    outcome: "returned",
    level: 11,
    moves: 33,
    gameplayStrk: 0.35,
    settlementStrk: 0.14,
    totalStrk: 0.49,
    namedSlain: 0,
    claimed: 0,
    beasts: [],
    ending: "Reached Lv. 11 safely (205/205 HP) - NFT returned to signer wallet",
    txHash: "0x69f1203de9811b40c3a8d10e4472c8a1f0294e8c730a2b19d6f402a8c112b9e",
  },
];
