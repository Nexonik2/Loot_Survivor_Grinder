import { useMemo, useState } from "react";
import { beastArt } from "../lib/art";
import type { SiteTheme } from "../lib/theme";
import type {
  BeastRecord,
  BeastTier,
  DungeonMode,
  PendingClaimGame,
} from "../types/agent";
import { PixelSnowCap } from "./FestiveDecor";
import { DungeonBadge, TierBadge } from "./ui/Badges";
import {
  BTN_HIGHLIGHT,
  BTN_PRIMARY,
  BTN_SM_HIGHLIGHT,
  BTN_SM_SECONDARY,
  INPUT_SHARP,
} from "./ui/styles";

const TIER_TEXT_COLOR: Record<BeastTier, string> = {
  1: "text-[#80ff00]",
  2: "text-amber-300",
  3: "text-sky-300",
  4: "text-emerald-300",
  5: "text-[#98a296]",
};

interface BeastsViewProps {
  theme: SiteTheme;
  beasts: BeastRecord[];
  beastBatchSize: number;
  onChainHeldCount?: number;
  loadingChain?: boolean;
  pendingClaims?: PendingClaimGame[];
  scanningClaims?: boolean;
  claimingStatus?: string | null;
  walletConnected?: boolean;
  burnerDeployed?: boolean;
  onSweepBeasts: () => void;
  onScanOutstandingClaims?: () => void;
  onClaimOutstandingGame?: (game: PendingClaimGame) => void;
  onClaimAllOutstanding?: () => void;
}

export function BeastsView({
  theme,
  beasts,
  beastBatchSize,
  onChainHeldCount = 0,
  loadingChain = false,
  pendingClaims = [],
  scanningClaims = false,
  claimingStatus = null,
  walletConnected = false,
  burnerDeployed = false,
  onSweepBeasts,
  onScanOutstandingClaims,
  onClaimOutstandingGame,
  onClaimAllOutstanding,
}: BeastsViewProps) {
  const [query, setQuery] = useState("");
  const [collectionFilter, setCollectionFilter] = useState<"all" | DungeonMode>("all");
  const [tierFilter, setTierFilter] = useState<"all" | BeastTier>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "held" | "swept">("all");

  const heldCount = beasts.filter((b) => b.status === "held").length;
  const effectiveHeldCount = Math.max(heldCount, onChainHeldCount);
  const totalPendingBeasts = pendingClaims.reduce(
    (sum, g) => sum + g.claimableBeasts.length,
    0
  );

  const tierCounts = useMemo(() => {
    const counts: Record<BeastTier, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const b of beasts) counts[b.tier] += 1;
    return counts;
  }, [beasts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return beasts.filter((b) => {
      if (collectionFilter !== "all" && b.collection !== collectionFilter) return false;
      if (tierFilter !== "all" && b.tier !== tierFilter) return false;
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (q) {
        const hay = `${b.prefix} ${b.suffix} ${b.species} #${b.gameId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [beasts, collectionFilter, tierFilter, statusFilter, query]);

  return (
    <div className="space-y-5">
      {/* Outstanding Unclaimed Beasts Recovery Panel */}
      {(walletConnected || pendingClaims.length > 0) && (
        <div
          className={`sharp-surface relative p-4 sm:p-5 space-y-4 ${
            pendingClaims.length > 0 ? "border-amber-400/55" : ""
          }`}
        >
          {theme === "christmas" && (
            <PixelSnowCap variant="short" alignClass="right-5" />
          )}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-[#80ff00]">
                  OUTSTANDING BEAST CLAIMS
                </span>
                {totalPendingBeasts > 0 && (
                  <span className="rounded-[2px] border border-amber-400/50 bg-amber-400/14 px-2 py-0.5 font-mono-num text-[10px] font-bold text-amber-300">
                    {totalPendingBeasts} UNCLAIMED
                  </span>
                )}
              </div>
              <p className="text-xs text-[#98a296]">
                {totalPendingBeasts > 0 ? (
                  `Found ${totalPendingBeasts} unminted or yoinkable beast${totalPendingBeasts > 1 ? "s" : ""} across ${pendingClaims.length} ended game${pendingClaims.length > 1 ? "s" : ""} in your automation wallet.`
                ) : scanningClaims ? (
                  <span className="font-mono-num text-[#80ff00] animate-pulse">
                    Fetching ended runs from Starknet to check for unclaimed beasts...
                  </span>
                ) : (
                  "Scan ended game NFTs in your automation wallet to verify and mint any beasts not yet claimed on-chain."
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onScanOutstandingClaims && (
                <button
                  type="button"
                  onClick={onScanOutstandingClaims}
                  disabled={!walletConnected || scanningClaims || Boolean(claimingStatus)}
                  className={BTN_SM_SECONDARY}
                >
                  {scanningClaims ? "Scanning..." : "Scan Unclaimed Beasts"}
                </button>
              )}
              {totalPendingBeasts > 0 && onClaimAllOutstanding && (
                <button
                  type="button"
                  onClick={onClaimAllOutstanding}
                  disabled={!burnerDeployed || Boolean(claimingStatus)}
                  className={BTN_PRIMARY}
                >
                  {claimingStatus ? "Claiming..." : `Claim All (${totalPendingBeasts})`}
                </button>
              )}
            </div>
          </div>

          {claimingStatus && (
            <div className="rounded-[2px] border border-[#80ff00]/35 bg-[#0a140a] px-3 py-2 font-mono-num text-[11px] text-[#80ff00]">
              {claimingStatus}
            </div>
          )}

          {pendingClaims.length > 0 && (
            <div className="space-y-2.5">
              {pendingClaims.map((g) => (
                <div key={g.rawId} className="card-surface p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <DungeonBadge dungeon={g.dungeon} bagId={g.bagId} />
                      <span className="font-mono-num text-[11px] text-[#8a9488]">
                        LV.{g.level} · {g.moves} moves
                      </span>
                      <span
                        className={`rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase ${
                          g.isVerified
                            ? "border-[#80ff00]/35 bg-[#80ff00]/10 text-[#80ff00]"
                            : "border-sky-400/35 bg-sky-400/10 text-sky-300"
                        }`}
                      >
                        {g.isVerified ? "VERIFIED" : "NEEDS VERIFY"}
                      </span>
                      {g.blocksUntilReady > 0 && (
                        <span className="rounded-[2px] border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase text-amber-300">
                          FINALITY IN ~{g.blocksUntilReady} BLK
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                      {onClaimOutstandingGame && (
                        <button
                          type="button"
                          onClick={() => onClaimOutstandingGame(g)}
                          disabled={!burnerDeployed || Boolean(claimingStatus)}
                          className={BTN_SM_HIGHLIGHT}
                        >
                          Claim ({g.claimableBeasts.length})
                        </button>
                      )}
                      <span className="font-mono-num text-[10px] text-[#636e62]">
                        #{g.gameId}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {g.claimableBeasts.map((b, idx) => (
                      <div
                        key={`${g.rawId}-${b.encounterXp}-${idx}`}
                        className={`flex items-center gap-2.5 rounded-[2px] border bg-black px-2.5 py-2 text-xs ${
                          b.status === "evolving"
                            ? "border-purple-400/40"
                            : b.tier === 1
                              ? "border-[#80ff00]/35"
                              : "border-[#1d2b1c]"
                        }`}
                      >
                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border bg-black p-1 ${
                            b.status === "evolving"
                              ? "border-purple-400/45"
                              : b.tier === 1
                                ? "border-[#80ff00]/45"
                                : "border-[#223320]"
                          }`}
                        >
                          <img
                            src={beastArt(b.species, g.dungeon)}
                            alt={b.species}
                            className="h-full w-full object-contain pixel-art"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="truncate font-medium">
                            <span className="text-[#b7f57a]">
                              &ldquo;{b.prefix} {b.suffix}&rdquo;
                            </span>{" "}
                            <span className="font-semibold text-[#f4f7f3]">{b.species}</span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5 font-mono-num text-[10px]">
                            <span className="text-[#8a9488]">
                              <span className={`font-bold ${TIER_TEXT_COLOR[b.tier]}`}>
                                T{b.tier}
                              </span>{" "}
                              · LV.{b.level}
                            </span>
                            <span
                              className={`rounded-[2px] border px-1.5 py-0.5 text-[9px] font-bold uppercase shrink-0 ${
                                b.status === "evolving"
                                  ? "border-purple-400/50 bg-purple-400/12 text-purple-300"
                                  : "border-[#80ff00]/45 bg-[#80ff00]/12 text-[#80ff00]"
                              }`}
                            >
                              {b.status === "evolving" ? "EVOLVING (YOINK)" : "CAPTURABLE"}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top Tier Summary + Batch Sweep */}
      <div className="sharp-surface relative p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {theme === "christmas" && <PixelSnowCap variant="ledge-right" />}
        <div className="grid grid-cols-5 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
          {([1, 2, 3, 4, 5] as BeastTier[]).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tierFilter === tier ? "all" : tier)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2.5 rounded-[2px] border px-2 sm:px-3 py-2 transition-colors cursor-pointer ${
                tierFilter === tier
                  ? "border-[#80ff00] bg-[#0d190c]"
                  : "border-[#1d2b1c] bg-black hover:border-[#344e32]"
              }`}
            >
              <TierBadge tier={tier} />
              <span className="font-mono-num text-sm font-bold text-[#f4f7f3]">
                {tierCounts[tier]}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-4">
          <div className="text-left lg:text-right">
            <div className="font-mono-num text-xs font-semibold text-[#f4f7f3]">
              IN AUTOMATION WALLET:{" "}
              <span className="text-[#80ff00]">
                {loadingChain && effectiveHeldCount === 0
                  ? "Fetching..."
                  : `${effectiveHeldCount} / ${beastBatchSize}`}
              </span>
            </div>
            <div className="font-mono-num text-[10px] text-[#7a8478]">
              AUTO-SWEEPS IN 1 MULTICALL AT {beastBatchSize}
            </div>
          </div>
          <button
            type="button"
            onClick={onSweepBeasts}
            disabled={effectiveHeldCount === 0}
            className={`${BTN_HIGHLIGHT} w-full sm:w-auto`}
          >
            Sweep Held ({effectiveHeldCount})
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-2.5 sm:gap-3">
        <div className="w-full sm:flex-1 sm:min-w-[220px] sm:max-w-sm">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search prefix, species, game #..."
            className={INPUT_SHARP}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
          {/* Collection Segmented Tabs */}
          <div className="grid grid-cols-4 sm:inline-flex rounded-[2px] border border-[#1d2b1c] bg-black p-0.5 font-mono-num text-[10px] sm:text-[11px]">
            {(
              [
                ["all", "ALL", "ALL"],
                ["lootBag", "LOOT", "LOOT"],
                ["abstract", "ABSTRACT", "ABSTRACT"],
                ["beastMode", "BEAST", "BEAST MODE"],
              ] as const
            ).map(([val, mobileLabel, fullLabel]) => (
              <button
                key={val}
                type="button"
                onClick={() => setCollectionFilter(val)}
                className={`rounded-[2px] px-1.5 sm:px-2.5 py-1.5 sm:py-1 text-center font-semibold transition-colors cursor-pointer ${
                  collectionFilter === val
                    ? "bg-[#80ff00]/14 text-[#80ff00]"
                    : "text-[#8a9488] hover:text-[#f4f7f3]"
                }`}
              >
                <span className="sm:hidden">{mobileLabel}</span>
                <span className="hidden sm:inline">{fullLabel}</span>
              </button>
            ))}
          </div>

          {/* Status Segmented Tabs */}
          <div className="grid grid-cols-3 sm:inline-flex rounded-[2px] border border-[#1d2b1c] bg-black p-0.5 font-mono-num text-[10px] sm:text-[11px]">
            {(
              [
                ["all", "ALL", "ALL STATUS"],
                ["held", "AUTOMATION", "IN AUTOMATION WALLET"],
                ["swept", "MAIN", "IN MAIN WALLET"],
              ] as const
            ).map(([val, mobileLabel, fullLabel]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`rounded-[2px] px-1.5 sm:px-2.5 py-1.5 sm:py-1 text-center font-semibold transition-colors cursor-pointer ${
                  statusFilter === val
                    ? "bg-[#80ff00]/14 text-[#80ff00]"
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

      {/* Trophy Grid */}
      {filtered.length === 0 ? (
        <div className="sharp-surface relative py-16 px-4 text-center text-sm text-[#8a9488]">
          {theme === "christmas" && (
            <PixelSnowCap variant="corner-left" alignClass="left-6" />
          )}
          {beasts.length === 0 ? (
            loadingChain || scanningClaims ? (
              <span className="font-mono-num text-xs text-[#80ff00] animate-pulse">
                Fetching wallet beasts &amp; scanning ended runs...
              </span>
            ) : (
              "No captured beasts yet. Complete runs in Beast Farming mode or toggle Mock Data in the header to preview Collected Beasts."
            )
          ) : (
            "No beasts match your current filter."
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {filtered.map((beast) => (
            <div
              key={beast.id}
              className={`sharp-surface-hover p-3.5 flex flex-col justify-between gap-2.5 ${
                beast.tier === 1
                  ? "border-[#80ff00]/55 shadow-[inset_0_1px_0_rgba(128,255,0,0.3)]"
                  : ""
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-[2px] border bg-black p-1.5 ${
                    beast.tier === 1 ? "border-[#80ff00]/45" : "border-[#223320]"
                  }`}
                >
                  <img
                    src={beastArt(beast.species, beast.collection)}
                    alt={beast.species}
                    className="h-full w-full object-contain pixel-art"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-mono-num text-[11px] font-semibold text-[#80ff00] truncate">
                    &ldquo;{beast.prefix} {beast.suffix}&rdquo;
                  </div>
                  <div className="font-display text-sm font-bold text-[#f4f7f3] truncate">
                    {beast.species}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono-num text-[10px]">
                    <span className="text-[#8a9488]">
                      <span className={`font-bold ${TIER_TEXT_COLOR[beast.tier]}`}>
                        T{beast.tier}
                      </span>{" "}
                      · LV.{beast.level}
                    </span>
                    {beast.captureKind === "yoinked" && (
                      <span className="rounded-[2px] border border-purple-400/50 bg-purple-400/12 px-1 py-0.5 text-[9px] font-bold uppercase text-purple-300">
                        YOINKED
                      </span>
                    )}
                    <span
                      className={`ml-auto inline-flex items-center rounded-[2px] border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
                        beast.status === "held"
                          ? "border-amber-400/40 bg-amber-400/10 text-amber-300"
                          : "border-[#80ff00]/35 bg-[#80ff00]/10 text-[#80ff00]"
                      }`}
                    >
                      <span className="sm:hidden">
                        {beast.status === "held" ? "AUTOMATION" : "MAIN WALLET"}
                      </span>
                      <span className="hidden sm:inline">
                        {beast.status === "held" ? "IN AUTOMATION WALLET" : "IN MAIN WALLET"}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#182218] pt-2 text-[11px]">
                <DungeonBadge dungeon={beast.collection} bagId={beast.bagId} />
                <span className="font-mono-num text-[10px] text-[#737e71]">
                  #{beast.gameId} · {beast.caughtAt}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
