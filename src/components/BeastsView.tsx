import { useMemo, useState } from "react";
import { beastArt } from "../lib/art";
import type { BeastRecord, BeastTier, DungeonMode } from "../types/agent";
import { DungeonBadge, TierBadge } from "./ui/Badges";
import { BTN_HIGHLIGHT, INPUT_SHARP } from "./ui/styles";

interface BeastsViewProps {
  beasts: BeastRecord[];
  beastBatchSize: number;
  onSweepBeasts: () => void;
}

export function BeastsView({ beasts, beastBatchSize, onSweepBeasts }: BeastsViewProps) {
  const [query, setQuery] = useState("");
  const [collectionFilter, setCollectionFilter] = useState<"all" | DungeonMode>("all");
  const [tierFilter, setTierFilter] = useState<"all" | BeastTier>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "held" | "swept">("all");

  const heldCount = beasts.filter((b) => b.status === "held").length;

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
      {/* Top Tier Summary + Batch Sweep */}
      <div className="sharp-surface p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          {([1, 2, 3, 4, 5] as BeastTier[]).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tierFilter === tier ? "all" : tier)}
              className={`flex items-center gap-2.5 rounded-[2px] border px-3 py-2 transition-colors cursor-pointer ${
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

        <div className="flex flex-wrap items-center gap-4">
          <div className="text-left lg:text-right">
            <div className="font-mono-num text-xs font-semibold text-[#f4f7f3]">
              IN AUTOMATION WALLET:{" "}
              <span className="text-[#80ff00]">
                {heldCount} / {beastBatchSize}
              </span>
            </div>
            <div className="font-mono-num text-[10px] text-[#7a8478]">
              AUTO-SWEEPS IN 1 MULTICALL AT {beastBatchSize}
            </div>
          </div>
          <button
            type="button"
            onClick={onSweepBeasts}
            disabled={heldCount === 0}
            className={BTN_HIGHLIGHT}
          >
            Sweep Held ({heldCount})
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[220px] max-w-sm">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search prefix, species, game #..."
            className={INPUT_SHARP}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Collection Segmented Tabs */}
          <div className="inline-flex rounded-[2px] border border-[#1d2b1c] bg-black p-0.5 font-mono-num text-[11px]">
            {(
              [
                ["all", "ALL"],
                ["lootBag", "LOOT"],
                ["abstract", "ABSTRACT"],
                ["beastMode", "BEAST MODE"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setCollectionFilter(val)}
                className={`rounded-[2px] px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  collectionFilter === val
                    ? "bg-[#80ff00]/14 text-[#80ff00]"
                    : "text-[#8a9488] hover:text-[#f4f7f3]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Status Segmented Tabs */}
          <div className="inline-flex rounded-[2px] border border-[#1d2b1c] bg-black p-0.5 font-mono-num text-[11px]">
            {(
              [
                ["all", "ALL STATUS"],
                ["held", "IN AUTOMATION WALLET"],
                ["swept", "IN MAIN WALLET"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`rounded-[2px] px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  statusFilter === val
                    ? "bg-[#80ff00]/14 text-[#80ff00]"
                    : "text-[#8a9488] hover:text-[#f4f7f3]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Trophy Grid */}
      {filtered.length === 0 ? (
        <div className="sharp-surface py-16 px-4 text-center text-sm text-[#8a9488]">
          {beasts.length === 0
            ? "No captured beasts yet. Complete runs in Beast Farming mode or toggle Mock Data in the header to preview Collected Beasts."
            : "No beasts match your current filter."}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((beast) => (
            <div
              key={beast.id}
              className={`sharp-surface-hover p-4 flex flex-col justify-between gap-3 ${
                beast.tier === 1
                  ? "border-[#80ff00]/55 shadow-[inset_0_1px_0_rgba(128,255,0,0.3)]"
                  : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <TierBadge tier={beast.tier} />
                <span
                  className={`inline-flex items-center rounded-[2px] border px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider ${
                    beast.status === "held"
                      ? "border-amber-400/40 bg-amber-400/10 text-amber-300"
                      : "border-[#80ff00]/35 bg-[#80ff00]/10 text-[#80ff00]"
                  }`}
                >
                  {beast.status === "held" ? "IN AUTOMATION WALLET" : "IN MAIN WALLET"}
                </span>
              </div>

              <div className="flex items-center gap-3.5">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[2px] border border-[#223320] bg-black p-1.5">
                  <img
                    src={beastArt(beast.species, beast.collection)}
                    alt={beast.species}
                    className="h-full w-full object-contain pixel-art"
                  />
                </div>
                <div className="min-w-0">
                  <div className="font-mono-num text-[11px] font-semibold text-[#80ff00] truncate">
                    &ldquo;{beast.prefix} {beast.suffix}&rdquo;
                  </div>
                  <div className="font-display text-sm font-bold text-[#f4f7f3] truncate mt-0.5">
                    {beast.species}
                  </div>
                  <div className="mt-0.5 font-mono-num text-[11px] text-[#8a9488]">
                    LV.{beast.level} · {beast.attackType.toUpperCase()}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#182218] pt-2.5 text-[11px]">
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
