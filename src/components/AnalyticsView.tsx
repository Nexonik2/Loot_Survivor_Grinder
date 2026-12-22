import { X } from "lucide-react";
import { useMemo, useState } from "react";
import type { SiteTheme } from "../lib/theme";
import type { BeastTier, DungeonMode, RunRecord } from "../types/agent";
import { PixelSnowCap } from "./FestiveDecor";
import { DungeonBadge, MissionBadge, shortAddr, TierBadge } from "./ui/Badges";
import { BTN_SM_SECONDARY, INPUT_SHARP } from "./ui/styles";

interface AnalyticsViewProps {
  theme: SiteTheme;
  runs: RunRecord[];
  loading?: boolean;
  onGoToBeasts?: () => void;
}

export function AnalyticsView({ theme, runs, loading = false, onGoToBeasts }: AnalyticsViewProps) {
  const [search, setSearch] = useState("");
  const [dungeonFilter, setDungeonFilter] = useState<"all" | DungeonMode>("all");
  const [outcomeFilter, setOutcomeFilter] = useState<"all" | "died" | "returned">("all");
  const [selectedRun, setSelectedRun] = useState<RunRecord | null>(null);

  const stats = useMemo(() => {
    const totalRuns = runs.length;
    const totalStrk = runs.reduce((s, r) => s + r.totalStrk, 0);
    const totalSlain = runs.reduce((s, r) => s + r.namedSlain, 0);
    const totalClaimed = runs.reduce((s, r) => s + r.claimed, 0);
    const avgLevel = totalRuns ? runs.reduce((s, r) => s + r.level, 0) / totalRuns : 0;
    const returnedCount = runs.filter((r) => r.outcome === "returned").length;
    const strkPerBeast = totalClaimed ? totalStrk / totalClaimed : 0;

    const tiers: Record<BeastTier, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of runs) {
      for (const b of r.beasts) tiers[b.tier] += 1;
    }

    return {
      totalRuns,
      totalStrk,
      totalSlain,
      totalClaimed,
      avgLevel,
      returnedCount,
      strkPerBeast,
      tiers,
    };
  }, [runs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return runs.filter((r) => {
      if (dungeonFilter !== "all" && r.dungeon !== dungeonFilter) return false;
      if (outcomeFilter !== "all" && r.outcome !== outcomeFilter) return false;
      if (q) {
        const hay = `#${r.id} #${r.bagId ?? ""} ${r.ending} ${r.beasts
          .map((b) => `${b.prefix} ${b.suffix} ${b.species}`)
          .join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [runs, dungeonFilter, outcomeFilter, search]);

  const maxTierCount = Math.max(1, ...Object.values(stats.tiers));

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {[
          {
            label: "TOTAL RUNS",
            value: stats.totalRuns.toString(),
            sub: `${stats.returnedCount} returned alive`,
            accent: "text-[#f4f7f3]",
          },
          {
            label: "TOTAL STRK SPENT",
            value: `${stats.totalStrk.toFixed(2)}`,
            sub: "Gameplay + settlement",
            accent: "text-[#80ff00]",
          },
          {
            label: "BEASTS CLAIMED",
            value: stats.totalClaimed.toString(),
            sub: `${stats.totalSlain} named (Lv.19+) slain`,
            accent: "text-[#80ff00]",
          },
          {
            label: "AVG STRK / BEAST",
            value: `${stats.strkPerBeast.toFixed(2)}`,
            sub: "Net gas efficiency",
            accent: "text-[#f4f7f3]",
          },
          {
            label: "AVG LEVEL",
            value: `L${stats.avgLevel.toFixed(1)}`,
            sub: "Across all modes",
            accent: "text-[#f4f7f3]",
          },
          {
            label: "LEVELING SKIPS",
            value: stats.returnedCount.toString(),
            sub: "Returned to wallet",
            accent: "text-sky-300",
          },
        ].map((kpi) => (
          <div key={kpi.label} className="sharp-surface p-4">
            <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#7a8478]">
              {kpi.label}
            </div>
            <div className={`mt-1.5 font-mono-num text-2xl font-bold ${kpi.accent}`}>
              {kpi.value}
            </div>
            <div className="mt-1 font-mono-num text-[10px] text-[#737e71]">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Tier Distribution Bar Chart */}
      <div className="sharp-surface relative p-4 sm:p-5 space-y-4">
        {theme === "christmas" && (
          <PixelSnowCap variant="medium" alignClass="left-6" />
        )}
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h2 className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-[#80ff00]">
            CLAIMED BEASTS BY TIER
          </h2>
          <span className="font-mono-num text-[11px] text-[#7a8478]">
            LOGGED RUNS SAMPLE
          </span>
        </div>
        <div className="grid grid-cols-5 gap-2 sm:gap-3 items-end pt-1">
          {([1, 2, 3, 4, 5] as BeastTier[]).map((tier) => {
            const count = stats.tiers[tier];
            const pct = Math.max(10, Math.round((count / maxTierCount) * 100));
            const barColors: Record<BeastTier, string> = {
              1: "bg-[#80ff00]",
              2: "bg-amber-400",
              3: "bg-sky-400",
              4: "bg-emerald-400",
              5: "bg-[#5e695c]",
            };
            return (
              <div key={tier} className="flex flex-col items-center gap-2">
                <span className="font-mono-num text-xs font-bold text-[#f4f7f3]">{count}</span>
                <div className="flex h-24 w-full items-end border border-[#1d2b1c] bg-black p-1.5">
                  <div
                    className={`w-full ${barColors[tier]} transition-all duration-500`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <TierBadge tier={tier} />
              </div>
            );
          })}
        </div>
      </div>

      {/* Run History Table (desktop) & Card List (mobile) */}
      <div className="sharp-surface relative">
        {theme === "christmas" && (
          <PixelSnowCap variant="ledge-right" alignClass="right-6" />
        )}
        <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-2.5 sm:gap-3 border-b border-[#182218] p-3.5 sm:p-4">
          <div className="w-full sm:flex-1 sm:min-w-[200px] sm:max-w-sm">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by bag #, beast name, death cause..."
              className={INPUT_SHARP}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
            <div className="grid grid-cols-4 sm:inline-flex rounded-[2px] border border-[#1d2b1c] bg-black p-0.5 font-mono-num text-[10px] sm:text-[11px]">
              {(
                [
                  ["all", "ALL", "ALL DUNGEONS"],
                  ["lootBag", "LOOT", "LOOT"],
                  ["abstract", "ABSTRACT", "ABSTRACT"],
                  ["beastMode", "BEAST", "BEAST MODE"],
                ] as const
              ).map(([val, mobileLabel, fullLabel]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setDungeonFilter(val)}
                  className={`rounded-[2px] px-1.5 sm:px-2.5 py-1.5 sm:py-1 text-center font-semibold cursor-pointer ${
                    dungeonFilter === val
                      ? "bg-[#80ff00]/14 text-[#80ff00]"
                      : "text-[#8a9488] hover:text-[#f4f7f3]"
                  }`}
                >
                  <span className="sm:hidden">{mobileLabel}</span>
                  <span className="hidden sm:inline">{fullLabel}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 sm:inline-flex rounded-[2px] border border-[#1d2b1c] bg-black p-0.5 font-mono-num text-[10px] sm:text-[11px]">
              {(
                [
                  ["all", "ALL", "ALL OUTCOMES"],
                  ["died", "BEAST FARM", "BEAST FARM"],
                  ["returned", "RETURNED", "RETURNED ALIVE"],
                ] as const
              ).map(([val, mobileLabel, fullLabel]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setOutcomeFilter(val)}
                  className={`rounded-[2px] px-1.5 sm:px-2.5 py-1.5 sm:py-1 text-center font-semibold cursor-pointer ${
                    outcomeFilter === val
                      ? "bg-sky-400/14 text-sky-300"
                      : "text-[#8a9488] hover:text-[#f4f7f3]"
                  }`}
                >
                  <span className="sm:hidden">{mobileLabel}</span>
                  <span className="hidden sm:inline">{fullLabel}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Mobile Tappable Cards */}
        <div className="md:hidden divide-y divide-[#151e14]">
          {filtered.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-[#8a9488]">
              {runs.length === 0 ? (
                loading ? (
                  <span className="font-mono-num text-[#80ff00] animate-pulse">
                    Loading run history...
                  </span>
                ) : (
                  "No completed runs tracked yet. Start a mission or toggle Mock Data in the header to preview analytics."
                )
              ) : (
                "No runs match your current filters."
              )}
            </div>
          ) : (
            filtered.map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => setSelectedRun(run)}
                className="w-full text-left p-3.5 space-y-2.5 hover:bg-[#0b130a] transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2 font-mono-num">
                  <div>
                    <div className="text-xs font-bold text-[#f4f7f3]">#{run.id}</div>
                    <div className="text-[10px] text-[#737e71]">{run.startedAt}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-bold text-[#80ff00]">L{run.level}</div>
                    <div className="text-[11px] font-semibold text-[#f4f7f3]">
                      {run.totalStrk.toFixed(2)} STRK
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <DungeonBadge dungeon={run.dungeon} bagId={run.bagId} />
                  <MissionBadge mission={run.mission} targetLevel={run.targetLevel} />
                  {run.outcome === "returned" && (
                    <span className="inline-flex items-center rounded-[2px] border border-sky-400/45 bg-sky-400/12 px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                      RETURNED ALIVE
                    </span>
                  )}
                  {run.unclaimedCount && run.unclaimedCount > 0 ? (
                    <span className="inline-flex items-center rounded-[2px] border border-amber-400/50 bg-amber-400/12 px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase tracking-wider text-amber-300">
                      +{run.unclaimedCount} UNCLAIMED
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono-num text-[#8a9488] shrink-0">
                    {run.moves} moves ·{" "}
                    <span className="text-[#80ff00] font-semibold">{run.claimed}</span>
                    <span className="text-[#6d776b]">/{run.namedSlain}</span> beasts
                  </span>
                  {run.outcome !== "returned" && (
                    <span className="text-[#98a296] truncate text-right">{run.ending}</span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#182218] bg-[#040704] font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
              <tr>
                <th className="px-4 py-3">Run</th>
                <th className="px-4 py-3">Dungeon / Bag</th>
                <th className="px-4 py-3">Mission</th>
                <th className="px-4 py-3 text-right">Level</th>
                <th className="px-4 py-3 text-right">Moves</th>
                <th className="px-4 py-3 text-right">Total STRK</th>
                <th
                  className="px-4 py-3 text-right"
                  title="Beasts minted or yoinked on-chain / total Lv.19+ named beasts slain (including uncapturable)"
                >
                  Claimed / Named
                </th>
                <th className="px-4 py-3">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#151e14]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-xs text-[#8a9488]">
                    {runs.length === 0 ? (
                      loading ? (
                        <span className="font-mono-num text-[#80ff00] animate-pulse">
                          Loading run history...
                        </span>
                      ) : (
                        "No completed runs tracked yet. Start a mission or toggle Mock Data in the header to preview analytics."
                      )
                    ) : (
                      "No runs match your current filters."
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((run) => (
                  <tr
                    key={run.id}
                    onClick={() => setSelectedRun(run)}
                    className="cursor-pointer transition-colors hover:bg-[#0b130a]"
                  >
                    <td className="px-4 py-3 font-mono-num">
                      <div className="font-bold text-[#f4f7f3]">#{run.id}</div>
                      <div className="text-[10px] text-[#737e71]">{run.startedAt}</div>
                    </td>
                    <td className="px-4 py-3">
                      <DungeonBadge dungeon={run.dungeon} bagId={run.bagId} />
                    </td>
                    <td className="px-4 py-3">
                      <MissionBadge mission={run.mission} targetLevel={run.targetLevel} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-bold text-[#80ff00]">
                      L{run.level}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#b7c1b5]">
                      {run.moves}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#f4f7f3]">
                      {run.totalStrk.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      <div>
                        <span className="text-[#80ff00] font-semibold">{run.claimed}</span>
                        <span className="text-[#6d776b]"> / {run.namedSlain}</span>
                      </div>
                      {run.unclaimedCount && run.unclaimedCount > 0 ? (
                        <div className="mt-0.5 inline-block rounded-[2px] border border-amber-400/50 bg-amber-400/12 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-300">
                          +{run.unclaimedCount} UNCLAIMED
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      {run.outcome === "returned" ? (
                        <span className="inline-flex items-center rounded-[2px] border border-sky-400/45 bg-sky-400/12 px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                          RETURNED ALIVE
                        </span>
                      ) : (
                        <span className="text-[#98a296] line-clamp-1 max-w-[260px]">
                          {run.ending}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Run Detail Slide-over Drawer */}
      {selectedRun && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-xs"
            onClick={() => setSelectedRun(null)}
          />
          <div className="sharp-surface relative z-10 flex h-full w-full max-w-md flex-col justify-between overflow-y-auto p-4 sm:p-6">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-[#182218] pb-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-base font-bold text-[#80ff00]">
                      RUN #{selectedRun.id}
                    </span>
                    <DungeonBadge dungeon={selectedRun.dungeon} bagId={selectedRun.bagId} />
                  </div>
                  <div className="font-mono-num text-[11px] text-[#7a8478]">
                    {selectedRun.startedAt}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRun(null)}
                  className="rounded-[2px] border border-[#223320] bg-black p-1.5 text-[#8a9488] hover:border-[#80ff00] hover:text-[#80ff00] cursor-pointer"
                  aria-label="Close run details"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="card-surface p-3.5">
                  <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                    FINAL LEVEL
                  </div>
                  <div className="mt-1 font-mono-num text-xl font-bold text-[#80ff00]">
                    LV. {selectedRun.level}
                  </div>
                  <div className="font-mono-num text-[10px] text-[#737e71]">
                    {selectedRun.moves} moves
                  </div>
                </div>
                <div className="card-surface p-3.5">
                  <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                    TOTAL COST
                  </div>
                  <div className="mt-1 font-mono-num text-xl font-bold text-[#f4f7f3]">
                    {selectedRun.totalStrk.toFixed(2)} STRK
                  </div>
                  <div className="font-mono-num text-[10px] text-[#737e71]">
                    Play {selectedRun.gameplayStrk.toFixed(2)} · Settle{" "}
                    {selectedRun.settlementStrk.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#7a8478]">
                  RUN ENDING
                </div>
                <p className="rounded-[2px] border border-[#1d2b1c] bg-black p-3 text-xs leading-relaxed text-[#d8e0d6]">
                  {selectedRun.ending}
                </p>
              </div>

              {selectedRun.settlementError && (
                <div className="rounded-[2px] border border-amber-400/50 bg-amber-400/10 p-3 space-y-2">
                  <div className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    SETTLEMENT ISSUE
                  </div>
                  <p className="text-xs leading-relaxed text-amber-100">
                    {selectedRun.settlementError}
                  </p>
                  {onGoToBeasts && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRun(null);
                        onGoToBeasts();
                      }}
                      className={BTN_SM_SECONDARY}
                    >
                      Scan &amp; Claim in Beasts Tab
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <div className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#7a8478]">
                  CLAIMED BEASTS ({selectedRun.claimed} CLAIMED · {selectedRun.namedSlain} NAMED SLAIN)
                </div>
                {selectedRun.beasts.length === 0 ? (
                  <div className="rounded-[2px] border border-dashed border-[#1d2b1c] bg-black py-5 px-3 text-center space-y-2.5 text-xs text-[#737e71]">
                    <div>
                      {selectedRun.outcome === "died" &&
                      selectedRun.namedSlain > 0 &&
                      selectedRun.claimed === 0
                        ? `${selectedRun.namedSlain} Lv.19+ named beast${selectedRun.namedSlain > 1 ? "s were" : " was"} slain, but 0 were claimed (they may have already been minted/uncapturable, or settlement failed before finality).`
                        : "No claimed beasts from this run."}
                    </div>
                    {selectedRun.outcome === "died" &&
                      selectedRun.namedSlain > 0 &&
                      selectedRun.claimed === 0 &&
                      onGoToBeasts && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRun(null);
                            onGoToBeasts();
                          }}
                          className={BTN_SM_SECONDARY}
                        >
                          Check Unclaimed Beasts
                        </button>
                      )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedRun.beasts.map((b, i) => (
                      <div
                        key={i}
                        className="card-surface flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <TierBadge tier={b.tier} />
                          <span className="truncate font-medium text-[#f4f7f3]">
                            &ldquo;{b.prefix} {b.suffix}&rdquo; {b.species}
                          </span>
                          {b.captureKind === "yoinked" ? (
                            <span className="rounded-[2px] border border-purple-400/50 bg-purple-400/12 px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase text-purple-300 shrink-0">
                              YOINKED
                            </span>
                          ) : b.captureKind === "minted" ? (
                            <span className="rounded-[2px] border border-[#80ff00]/40 bg-[#80ff00]/10 px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase text-[#80ff00] shrink-0">
                              MINTED
                            </span>
                          ) : null}
                        </div>
                        <span className="font-mono-num text-[11px] text-[#8a9488] shrink-0">
                          L{b.level} {b.attackType.toUpperCase()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 border-t border-[#182218] pt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono-num text-[11px] text-[#737e71]">
                TX {shortAddr(selectedRun.txHash, 8, 6)}
              </span>
              <a
                href={`https://starkscan.co/tx/${selectedRun.txHash}`}
                target="_blank"
                rel="noreferrer"
                className={BTN_SM_SECONDARY}
              >
                View on Starkscan
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
