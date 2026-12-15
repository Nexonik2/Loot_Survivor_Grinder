import { X } from "lucide-react";
import { animatedBeastArt, beastArt, lootArt } from "../lib/art";
import type { SeatState } from "../types/agent";
import { DungeonBadge, MissionBadge, SeatStatusPill, TierBadge } from "./ui/Badges";
import { BTN_SM_CYAN, BTN_SM_SECONDARY } from "./ui/styles";

interface SeatDetailModalProps {
  seat: SeatState | null;
  onClose: () => void;
  onReturnSeat?: (gameId: number) => void;
}

export function SeatDetailModal({ seat, onClose, onReturnSeat }: SeatDetailModalProps) {
  if (!seat) return null;

  const hpPct = Math.round((seat.hp / Math.max(seat.maxHp, 1)) * 100);
  const statEntries = [
    { key: "STR", val: seat.stats.str, desc: "Attack damage" },
    { key: "DEX", val: seat.stats.dex, desc: "Flee chance (target 90%)" },
    { key: "VIT", val: seat.stats.vit, desc: "Max HP pool" },
    { key: "INT", val: seat.stats.int, desc: "Obstacle dodge" },
    { key: "WIS", val: seat.stats.wis, desc: "Ambush dodge" },
    { key: "CHA", val: seat.stats.cha, desc: "Market discount" },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-black/85 backdrop-blur-sm" onClick={onClose} />
      <div className="sharp-surface relative z-10 w-full max-w-2xl max-h-[88vh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#182218] pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-num text-sm font-bold text-[#80ff00]">
                SEAT #{seat.seatIndex} · GAME #{seat.gameId}
              </span>
              <DungeonBadge dungeon={seat.dungeon} bagId={seat.bagId} />
              <MissionBadge mission={seat.mission} targetLevel={seat.targetLevel} />
              <SeatStatusPill status={seat.status} />
            </div>
            <p className="text-xs text-[#98a296]">{seat.decisionReason}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] border border-[#223320] bg-black p-1.5 text-[#8a9488] hover:border-[#80ff00] hover:text-[#80ff00] cursor-pointer"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Vitals & Encounter */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="card-surface p-4 space-y-3">
            <div className="flex items-baseline justify-between">
              <div>
                <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                  ADVENTURER
                </div>
                <div className="font-mono-num text-2xl font-bold text-[#80ff00]">
                  LV. {seat.level}
                </div>
              </div>
              <div className="text-right font-mono-num text-xs text-[#c7d1c5]">
                <div>{seat.gold} GOLD</div>
                <div className="text-[11px] text-[#7a8478]">
                  {seat.moves} MOVES · {seat.strkSpent.toFixed(2)} STRK
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs font-mono-num">
                <span className="text-[#8a9488]">HEALTH</span>
                <span className={hpPct < 45 ? "text-[#ff7070]" : "text-[#80ff00]"}>
                  {seat.hp} / {seat.maxHp} ({hpPct}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden border border-[#223220] bg-black">
                <div
                  className={`h-full ${hpPct < 45 ? "bg-[#b91c1c]" : "bg-[#56b823]"}`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>

            {/* 6 Stats Grid */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              {statEntries.map((s) => (
                <div
                  key={s.key}
                  title={s.desc}
                  className="rounded-[2px] border border-[#1d2b1c] bg-black px-2.5 py-1.5 text-center"
                >
                  <div className="font-mono-num text-[10px] font-semibold tracking-wider text-[#7a8478]">
                    {s.key}
                  </div>
                  <div className="font-mono-num text-sm font-bold text-[#f4f7f3]">{s.val}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="card-surface p-4 flex flex-col justify-between space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5 font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
              <span>CURRENT ENCOUNTER</span>
              {seat.encounter?.isNamed &&
                (seat.encounter.captureStatus === "evolving" ? (
                  <span className="rounded-[2px] border border-purple-400/50 bg-purple-400/12 px-1.5 py-0.5 font-bold text-purple-300">
                    EVOLVING · YOINKABLE
                  </span>
                ) : seat.encounter.captureStatus === "capturable" ||
                  (!seat.encounter.captureStatus && seat.encounter.isCollectable) ? (
                  <span className="rounded-[2px] border border-[#80ff00]/45 bg-[#80ff00]/12 px-1.5 py-0.5 font-bold text-[#80ff00]">
                    CAPTURABLE
                  </span>
                ) : seat.encounter.isOwnEvolution ? (
                  <span className="rounded-[2px] border border-amber-400/45 bg-amber-400/10 px-1.5 py-0.5 font-bold text-amber-300">
                    YOUR EVOLVING
                  </span>
                ) : (
                  <span className="rounded-[2px] border border-[#243622] bg-black px-1.5 py-0.5 text-[#737e71]">
                    UNCAPTURABLE
                  </span>
                ))}
            </div>

            {seat.encounter ? (
              <div className="flex items-center gap-3.5">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[2px] border border-[#243622] bg-black p-1.5">
                  <img
                    src={
                      seat.dungeon === "lootBag"
                        ? animatedBeastArt(seat.encounter.species)
                        : beastArt(seat.encounter.species, seat.dungeon)
                    }
                    alt={seat.encounter.species}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <TierBadge tier={seat.encounter.tier} />
                    <span className="font-mono-num text-[11px] text-[#98a296]">
                      LV.{seat.encounter.level} · {seat.encounter.attackType.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[#f4f7f3] truncate">
                    {seat.encounter.isNamed
                      ? `"${seat.encounter.prefix} ${seat.encounter.suffix}" ${seat.encounter.species}`
                      : seat.encounter.species}
                  </div>
                  <div className="h-2 w-full overflow-hidden border border-[#3a1b1b] bg-black">
                    <div
                      className="h-full bg-[#dc2626]"
                      style={{
                        width: `${Math.round((seat.encounter.hp / seat.encounter.maxHp) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-[2px] border border-dashed border-[#223320] bg-black py-6 font-mono-num text-xs text-[#737e71]">
                NO ACTIVE COMBAT. EXPLORING DUNGEON.
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#1d2b1c] bg-black px-3 py-2 text-xs">
              <span className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                POLICY DECISION
              </span>
              <span className="font-mono-num font-semibold text-[#80ff00]">
                {seat.lastAction}
              </span>
            </div>
          </div>
        </div>

        {/* Equipped Gear */}
        <div className="space-y-2">
          <div className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#7a8478]">
            EQUIPPED GEAR (8 SLOTS)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {seat.gear.map((item, idx) => (
              <div
                key={idx}
                className={`flex items-center gap-2.5 rounded-[2px] border p-2 ${
                  item
                    ? "border-[#223320] bg-black"
                    : "border-dashed border-[#192418] bg-transparent opacity-45"
                }`}
              >
                {item ? (
                  <>
                    <img
                      src={lootArt(item.name)}
                      alt={item.name}
                      className="h-8 w-8 shrink-0 object-contain"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#f4f7f3] truncate">
                        {item.name}
                      </div>
                      <div className="font-mono-num text-[10px] text-[#80ff00]">
                        T{item.tier} · G{item.greatness}
                      </div>
                    </div>
                  </>
                ) : (
                  <span className="font-mono-num text-[10px] text-[#5d665c] px-1 py-2">
                    EMPTY
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Recent Decision Transcript */}
        <div className="space-y-2">
          <div className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#7a8478]">
            RECENT POLICY ACTIONS
          </div>
          <div className="space-y-1.5">
            {seat.recentLogs.map((log) => (
              <div
                key={`${log.move}-${log.timestamp}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3 rounded-[2px] border border-[#192618] bg-black px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap sm:flex-nowrap items-baseline sm:items-center gap-x-2 gap-y-0.5 min-w-0">
                  <span className="font-mono-num text-[11px] text-[#737e71] shrink-0">
                    #{log.move}
                  </span>
                  <span className="font-mono-num text-[11px] font-bold uppercase text-[#80ff00] shrink-0">
                    {log.action}
                  </span>
                  <span className="text-[#c7d1c5] break-words sm:truncate">{log.detail}</span>
                </div>
                <span className="font-mono-num text-[10px] sm:text-[11px] text-[#737e71] shrink-0">
                  {log.timestamp}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#182218] pt-4">
          <a
            href={`https://www.lootsurvivor.io/watch?id=${seat.gameId}`}
            target="_blank"
            rel="noreferrer"
            className={`${BTN_SM_SECONDARY} w-full sm:w-auto`}
          >
            Open Official Spectator
          </a>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            {seat.mission === "level_grind" && onReturnSeat && (
              <button
                type="button"
                onClick={() => {
                  onReturnSeat(seat.gameId);
                  onClose();
                }}
                className={`${BTN_SM_CYAN} flex-1 sm:flex-none`}
              >
                Return Surviving NFT
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`${BTN_SM_SECONDARY} flex-1 sm:flex-none`}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
