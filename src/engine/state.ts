import { beastOf, type Beast } from "./beast";
import { STATS, type Action, type Adventurer, type Item, type Stats } from "./codec";
import { MAX_GREATNESS, type Hit } from "./combat";
import { NECK, beastHit, yourHit } from "./core/damage";
import { ARMOR_SLOTS, foeOf, type Local } from "./core/engine";
import { itemOf, levelOf, potionPrice, priceOf, type ItemType, type LootItem } from "./items";
import { marketOf } from "./market";
import { RULES } from "./rules";
import { settingsOf } from "./settings";
import { BAG_STATS, SUFFIXES, SUFFIX_GREATNESS, effectiveStats, suffixOf } from "./specials";

export type Snapshot = {
  adventurer: Adventurer;
  bag: Item[];
  over: boolean;
  specials?: string;
  log?: string[];
};
export type Chain = { blocks: bigint[]; hashes: string[]; rolling: bigint };
export type Game = {
  id: string;
  seed: number;
  packets: bigint[];
  start: Snapshot;
  local: Local;
  chain?: Chain;
};

export type Worn = LootItem & {
  greatness: number;
  xp: number;
  suffix?: string;
  bonus?: Partial<Stats>;
};
export type Gear = Worn & { toNext: number; grants: string[] };
export type Offer = LootItem & { price: number };
export type State = {
  over: boolean;
  level: number;
  health: number;
  maxHealth: number;
  xp: number;
  gold: number;
  beast: Beast | null;
  hits: {
    yours: Hit;
    theirs: Hit[];
    spare: { id: number; hit: Hit }[];
    arms: { id: number; hit: Hit }[];
  } | null;
  statUpgradesAvailable: number;
  stats: Stats;
  baseStats: Stats;
  equipment: Gear[];
  bag: Gear[];
  market: Offer[];
  potionPrice: number;
  happened: string[];
  luck: number;
  buys: { attack: number; flee: number; trap: number; ambush: number; crit: number };
  purse: { potions: number; toFull: number; deal: (Offer & { why: string }) | null };
  toLevel: number;
  ambush: number;
};

export const slewNamed = (
  before: Pick<State, "beast">,
  after: Pick<State, "beast" | "over">,
  move: string
): boolean => before.beast?.specialPrefix != null && !after.beast && !after.over && move === "attack";

type Stored = Pick<
  State,
  | "over"
  | "level"
  | "health"
  | "maxHealth"
  | "xp"
  | "gold"
  | "beast"
  | "statUpgradesAvailable"
  | "stats"
  | "market"
  | "ambush"
> &
  Partial<Pick<State, "baseStats" | "potionPrice" | "happened" | "hits">> & {
    equipment: Legacy[] | Record<string, Legacy>;
    bag: Legacy[];
  };
type Legacy = Omit<Worn, "greatness" | "xp"> & {
  greatness?: number;
  xp?: number;
  level?: number;
};

const JEWELRY = ["neck", "ring"];
const MAX_HEALTH = 1023;
const DOUBLE_LUCK = "Silver Ring";
const ARMOR: string[] = [...ARMOR_SLOTS];
const RING: Record<string, (percent: number) => string> = {
  "Titanium Ring": (p) => `critical hits add ${p}% of attack`,
  "Gold Ring": (p) => `+${p}% gold from beasts`,
  "Platinum Ring": (p) => `+${p}% name-match damage`,
};
const RANDOM = new Set(["explore", "attack", "flee"]);

export function enrich(s: Stored): State {
  const worn = Object.values(s.equipment);
  const armor = worn.filter((g) => ARMOR.includes(g.slot));
  const market = Array.isArray(s.market) ? s.market : [];
  const gear =
    (held: boolean) =>
    (g: Legacy): Gear => {
      const greatness = Math.min(MAX_GREATNESS, g.greatness ?? g.level ?? 1);
      const xp = g.xp ?? greatness ** 2;
      const jewel = JEWELRY.includes(g.slot);
      const bonus = Object.entries(g.bonus ?? {}).filter(
        ([stat]) => held || BAG_STATS.includes(stat as keyof Stats)
      );
      const matching = armor.filter((a) => NECK[a.type] === g.name).length;
      return {
        ...g,
        greatness,
        xp,
        toNext: greatness >= MAX_GREATNESS ? 0 : (greatness + 1) ** 2 - xp,
        grants: [
          ...bonus.map(([stat, n]) => `+${n} ${stat}`),
          ...(jewel
            ? [
                held && g.name === DOUBLE_LUCK
                  ? `+${2 * greatness} luck (doubled while worn)`
                  : `+${greatness} luck`,
              ]
            : []),
          ...(held && g.slot === "neck"
            ? [
                `${Object.keys(NECK).find((type) => NECK[type as ItemType] === g.name)} armor blocks ${3 * greatness}% more (${matching} of ${ARMOR.length} worn)`,
              ]
            : []),
          ...(held && RING[g.name] ? [RING[g.name](3 * greatness)] : []),
        ],
      };
    };
  const equipment = worn.map(gear(true));
  const bag = s.bag.map(gear(false));
  const granted = (stat: keyof Stats) =>
    [...equipment, ...bag.filter(() => BAG_STATS.includes(stat))].reduce(
      (n, g) => n + (g.bonus?.[stat] ?? 0),
      0
    );
  const luck = [...equipment, ...bag].reduce(
    (n, g) =>
      n +
      (JEWELRY.includes(g.slot)
        ? g.greatness * (g.name === DOUBLE_LUCK && equipment.includes(g) ? 2 : 1)
        : 0),
    0
  );
  const chance = (stat: number) => Math.min(100, Math.round((100 * stat) / s.level));
  const price = s.potionPrice ?? potionPrice(s.level, s.stats.charisma);
  const owned = new Set([...equipment, ...bag].map((g) => g.id));
  const deals = market.flatMap((m) => {
    const now = equipment.find((g) => g.slot === m.slot);
    if (owned.has(m.id) || (now && (JEWELRY.includes(m.slot) || m.tier >= now.tier))) return [];
    return [{ ...m, why: now ? `tier ${m.tier} over tier ${now.tier}` : `empty ${m.slot}` }];
  });
  return {
    ...s,
    equipment,
    bag,
    market,
    baseStats:
      s.baseStats ??
      (Object.fromEntries(STATS.map((stat) => [stat, s.stats[stat] - granted(stat)])) as Stats),
    potionPrice: price,
    happened: s.happened ?? [],
    toLevel: (s.level + 1) ** 2 - s.xp,
    hits: s.hits ?? null,
    luck,
    buys: {
      attack: 10 * s.stats.strength,
      flee: chance(s.stats.dexterity),
      trap: chance(s.stats.intelligence),
      ambush: chance(s.stats.wisdom),
      crit: Math.min(100, luck),
    },
    purse: {
      potions: Math.floor(s.gold / price),
      toFull: Math.ceil((s.maxHealth - s.health) / 10),
      deal: deals.sort((a, b) => a.price - b.price || a.tier - b.tier)[0] ?? null,
    },
  };
}

export function describe(s: Snapshot, id: string): State {
  const a = { ...s.adventurer, stats: effectiveStats(s.adventurer, s.bag, id) };
  const gear = (i: Item): Worn => {
    const greatness = levelOf(i.xp);
    const suffix =
      greatness >= SUFFIX_GREATNESS ? suffixOf(i.id, a.item_specials_salt, id) : undefined;
    return { ...itemOf(i.id)!, greatness, xp: i.xp, ...(suffix && { suffix, bonus: SUFFIXES[suffix] }) };
  };
  const foe = a.beast_health > 0 ? foeOf(a, BigInt(id)) : null;
  return enrich({
    over: s.over,
    level: levelOf(a.xp),
    health: a.health,
    maxHealth: Math.min(MAX_HEALTH, 100 + 15 * a.stats.vitality),
    xp: a.xp,
    gold: a.gold,
    beast: beastOf(a, BigInt(id)),
    hits: foe && {
      yours: yourHit(a, a.stats.strength, foe, BigInt(id)),
      theirs: ARMOR_SLOTS.map((slot) => beastHit(a, foe, a.equipment[slot], BigInt(id))),
      spare: s.bag
        .filter((i) => ARMOR.includes(itemOf(i.id)!.slot))
        .map((i) => ({ id: i.id, hit: beastHit(a, foe, i, BigInt(id)) })),
      arms: s.bag
        .filter((i) => itemOf(i.id)!.slot === "weapon")
        .map((i) => {
          const armed = { ...s.adventurer, equipment: { ...s.adventurer.equipment, weapon: i } };
          const rest = [...s.bag.filter((b) => b.id !== i.id), s.adventurer.equipment.weapon];
          return {
            id: i.id,
            hit: yourHit(
              { ...a, equipment: armed.equipment },
              effectiveStats(armed, rest, id).strength,
              foe,
              BigInt(id)
            ),
          };
        }),
    },
    statUpgradesAvailable: a.stat_upgrades_available,
    stats: a.stats,
    baseStats: s.adventurer.stats,
    equipment: Object.values(a.equipment).filter((i) => i.id).map(gear),
    bag: s.bag.map(gear),
    potionPrice: potionPrice(levelOf(a.xp), a.stats.charisma),
    happened: s.log ?? [],
    ambush: settingsOf(id).ambush,
    market:
      a.beast_health === 0
        ? marketOf(a, id, settingsOf(id).market).map((o) => ({ ...itemOf(o.id)!, price: o.price }))
        : [],
  });
}

export function explore(full: boolean, canHeal: boolean): Action {
  if (full) {
    return RULES.exploreDamage
      ? { type: "explore", tillDamage: RULES.exploreDamage }
      : { type: "explore" };
  }
  if (canHeal || !RULES.exploreGold) return { type: "explore" };
  return { type: "explore", tillGold: true };
}

export function shape(s: State, actions: Action[]): Action[] {
  if (s.beast) return actions;
  const ups = (stat: string) =>
    actions.reduce((n, a) => n + (a.type === "upgrade" && a.stat === stat ? a.amount : 0), 0);
  const lost = (stat: "vitality" | "charisma") =>
    actions.reduce(
      (n, a) =>
        n +
        (a.type === "drop"
          ? ([...s.bag, ...s.equipment].find((g) => g.id === a.item)?.bonus?.[stat] ?? 0)
          : 0),
      0
    );
  const charisma = s.stats.charisma + ups("charisma") - lost("charisma");
  const maxHealth = s.maxHealth + 15 * (ups("vitality") - lost("vitality"));
  const health = Math.min(s.health, s.maxHealth - 15 * lost("vitality")) + 15 * ups("vitality");
  const gold = actions.reduce(
    (g, a) => g - (a.type === "buy" ? priceOf(a.item, charisma) : 0),
    s.gold
  );
  const price = potionPrice(s.level, charisma);
  const wanted = actions.reduce((n, a) => n + (a.type === "potions" ? a.qty : 0), 0);
  const needed = Math.ceil((maxHealth - health) / 10);
  const exploring = actions.at(-1)?.type === "explore";
  const healing = exploring ? Math.min(needed, Math.floor(Math.max(0, gold) / price)) : 0;
  const qty = Math.min(Math.max(wanted, healing), needed, Math.floor(gold / price));
  const rest = actions.filter((a) => a.type !== "potions");
  const healed = Math.min(maxHealth, health + 10 * Math.max(qty, 0));
  const left = gold - Math.max(qty, 0) * price;
  const until = (a: Action): Action =>
    a.type !== "explore" || a.tillDamage || a.tillGold
      ? a
      : explore(healed >= maxHealth, left >= price);
  const random = rest.filter((a) => RANDOM.has(a.type)).map(until);
  const fixed = rest.filter((a) => !RANDOM.has(a.type));
  return [...fixed, ...(qty > 0 ? [{ type: "potions" as const, qty }] : []), ...random];
}
