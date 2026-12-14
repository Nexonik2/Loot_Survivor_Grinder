import { DUNGEONS } from "../lib/contracts";
import type { DungeonMode, MissionType, StrategyConfig } from "../types/agent";
import SHIPPED from "./rules.json";

export type Rules = typeof SHIPPED;
export { SHIPPED };

export const RULES: Rules = { ...SHIPPED };

export function applyStrategyRules(
  strategy: StrategyConfig,
  dungeon: DungeonMode,
  mission: MissionType = "beast_farm"
): Rules {
  const dungeonDefaults = DUNGEONS[dungeon]?.rules;
  const p = strategy.policies?.[dungeon]?.[mission];
  Object.assign(RULES, SHIPPED, dungeonDefaults ?? {}, {
    healthFloor: p?.healthFloor ?? strategy.healthFloor,
    fightRisk: p?.fightRisk ?? strategy.fightRisk,
    namedFightRisk: p?.namedFightRisk ?? strategy.namedFightRisk,
    rareFightRisk: p?.rareFightRisk ?? strategy.rareFightRisk,
    weaponCatchUp: p?.weaponCatchUp ?? strategy.weaponCatchUp,
  });
  return RULES;
}
