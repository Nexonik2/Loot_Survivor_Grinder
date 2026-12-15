import { Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { icon } from "../lib/art";
import { MAX_REDEEM_PER_TX } from "../lib/contracts";
import { BTN_HIGHLIGHT, BTN_SM_HIGHLIGHT } from "./ui/styles";

interface DticketRedeemCardProps {
  dticketBalance: number;
  burnerDeployed: boolean;
  busyAction: string | null;
  compact?: boolean;
  onRedeem: (count: number) => void;
}

export function DticketRedeemCard({
  dticketBalance,
  burnerDeployed,
  busyAction,
  compact = false,
  onRedeem,
}: DticketRedeemCardProps) {
  const wholeCount = Math.floor(dticketBalance);
  const [count, setCount] = useState(() => Math.min(Math.max(1, wholeCount), 4));

  useEffect(() => {
    setCount((prev) => {
      if (wholeCount <= 0) return 1;
      return Math.min(Math.max(1, prev), wholeCount);
    });
  }, [wholeCount]);

  if (dticketBalance <= 0) return null;

  const clamp = (n: number) => Math.max(1, Math.min(wholeCount, Math.floor(n)));
  const redeeming = busyAction === "redeem_dtickets";
  const hasDust = Math.abs(dticketBalance - wholeCount) >= 0.01;

  return (
    <div className="rounded-[2px] border border-amber-400/35 bg-[#0b0a05] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <img
            src={icon.dungeonTicket}
            alt="Dungeon Ticket"
            className="h-5 w-5 shrink-0 object-contain pixel-art"
          />
          <span className="font-mono-num text-[11px] font-bold uppercase tracking-wider text-amber-300 truncate">
            DUNGEON TICKETS
          </span>
        </div>
        <span className="rounded-[2px] border border-amber-400/45 bg-amber-400/12 px-2 py-0.5 font-mono-num text-[10px] font-bold text-amber-300 shrink-0">
          {wholeCount >= 1
            ? `${wholeCount} READY${hasDust ? ` (${dticketBalance.toFixed(2)})` : ""}`
            : `${dticketBalance.toFixed(2)} DTICKET`}
        </span>
      </div>

      {wholeCount === 0 ? (
        <p className="text-[11px] leading-relaxed text-[#b9c4b7]">
          Less than 1 full DTICKET held (1.00 required to mint a Beast Mode game). Withdraw All sweeps remaining balance.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-stretch rounded-[2px] border border-[#2a3320] bg-black">
              <button
                type="button"
                onClick={() => setCount((c) => clamp(c - 1))}
                disabled={count <= 1 || redeeming}
                aria-label="Decrease ticket count"
                className="inline-flex w-7 shrink-0 items-center justify-center border-r border-[#1f2618] text-[#8a9488] hover:bg-[#111409] hover:text-amber-300 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Minus className="h-3 w-3" />
              </button>
              <input
                type="number"
                min={1}
                max={wholeCount}
                step={1}
                value={count}
                disabled={redeeming}
                aria-label="DTICKET count to redeem"
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  if (!Number.isNaN(parsed)) setCount(clamp(parsed));
                }}
                className="w-12 bg-transparent px-1.5 py-1 text-center font-mono-num text-base sm:text-xs font-bold text-[#f4f7f3] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCount((c) => clamp(c + 1))}
                disabled={count >= wholeCount || redeeming}
                aria-label="Increase ticket count"
                className="inline-flex w-7 shrink-0 items-center justify-center border-l border-[#1f2618] text-[#8a9488] hover:bg-[#111409] hover:text-amber-300 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="h-3 w-3" />
              </button>
              {wholeCount > 1 && (
                <button
                  type="button"
                  onClick={() => setCount(wholeCount)}
                  disabled={count === wholeCount || redeeming}
                  className="border-l border-[#1f2618] px-2 font-mono-num text-[10px] font-bold uppercase text-amber-300 hover:bg-[#151307] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  MAX
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onRedeem(count)}
              disabled={!burnerDeployed || Boolean(busyAction)}
              className={`${compact ? BTN_SM_HIGHLIGHT : BTN_HIGHLIGHT} flex-1 sm:flex-none`}
            >
              {redeeming
                ? "Redeeming..."
                : compact
                  ? `Redeem ${count}`
                  : `Redeem ${count} → Beast Mode`}
            </button>
          </div>

          <div className="font-mono-num text-[10px] text-[#8a9488]">
            1 DTICKET = 1 Beast Mode game NFT · Or queue directly in Grind to auto-mint on Start
            {count > MAX_REDEEM_PER_TX && ` · Batched up to ${MAX_REDEEM_PER_TX}/tx`}
            {!burnerDeployed && " · Deploy wallet first to redeem"}
          </div>
        </>
      )}
    </div>
  );
}
