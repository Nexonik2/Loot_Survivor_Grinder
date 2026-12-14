import { GAME_CORE, settingsIdOf } from "../lib/contracts";
import { createProvider } from "../lib/starknetClient";
import type { MarketConfig } from "./market";

export type Settings = { market: MarketConfig; ambush: number };

const SETTINGS = new Map<number, Settings>();

export async function ensureSettingsLoaded(rpcUrl: string, gameIds: string[]): Promise<void> {
  const missing = [...new Set(gameIds.map((id) => settingsIdOf(id)))].filter(
    (id) => !SETTINGS.has(id)
  );
  if (missing.length === 0) return;

  const provider = createProvider(rpcUrl);
  const results = await Promise.all(
    missing.map(async (settingsId) => {
      const out = await provider.callContract({
        contractAddress: GAME_CORE,
        entrypoint: "get_settings",
        calldata: [String(settingsId)],
      });
      const [pair01, pair23, pair4_enabled] = out.slice(-6, -3).map(BigInt);
      return {
        settingsId,
        settings: {
          market: { pair01, pair23, pair4_enabled },
          ambush: Number(out.at(-7)),
        } satisfies Settings,
      };
    })
  );

  for (const r of results) {
    SETTINGS.set(r.settingsId, r.settings);
  }
}

export function settingsOf(gameId: string | bigint): Settings {
  const sid = settingsIdOf(gameId);
  const settings = SETTINGS.get(sid);
  if (!settings) {
    throw new Error(`Game ${BigInt(gameId).toString(16)} settings (${sid}) not loaded yet.`);
  }
  return settings;
}
