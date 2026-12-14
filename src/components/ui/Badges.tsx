import type { BeastTier, DungeonMode, MissionType, SeatState } from "../../types/agent";

export function shortAddr(addr: string, start = 6, end = 4): string {
  if (!addr || addr.length <= start + end + 2) return addr;
  return `${addr.slice(0, start)}...${addr.slice(-end)}`;
}

export function DungeonBadge({ dungeon, bagId }: { dungeon: DungeonMode; bagId?: number }) {
  const styles: Record<DungeonMode, { label: string; cls: string }> = {
    lootBag: {
      label: bagId ? `LOOT BAG #${bagId}` : "LOOT DUNGEON",
      cls: "border-[#80ff00]/35 bg-[#80ff00]/8 text-[#bfff7f]",
    },
    abstract: {
      label: "ABSTRACT",
      cls: "border-purple-400/35 bg-purple-400/10 text-purple-300",
    },
    beastMode: {
      label: "BEAST MODE",
      cls: "border-[#2c4028] bg-[#0b110b] text-[#d8e0d6]",
    },
  };
  const cfg = styles[dungeon];
  return (
    <span
      className={`inline-flex items-center rounded-[2px] border px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

export function MissionBadge({ mission, targetLevel }: { mission: MissionType; targetLevel?: number }) {
  if (mission === "level_grind") {
    return (
      <span className="inline-flex items-center rounded-[2px] border border-sky-400/45 bg-sky-400/10 px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider text-sky-300">
        SKIP LV.{targetLevel ?? 10}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-[2px] border border-[#80ff00]/35 bg-[#80ff00]/8 px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#80ff00]">
      BEAST FARM
    </span>
  );
}

export function TierBadge({ tier }: { tier: BeastTier }) {
  const map: Record<BeastTier, string> = {
    1: "border-[#80ff00]/70 bg-[#80ff00]/16 text-[#80ff00]",
    2: "border-amber-400/50 bg-amber-400/12 text-amber-300",
    3: "border-sky-400/45 bg-sky-400/12 text-sky-300",
    4: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300",
    5: "border-[#2b3829] bg-[#0b100b] text-[#98a296]",
  };
  return (
    <span
      className={`inline-flex items-center rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[10px] font-bold tracking-wider ${map[tier]}`}
    >
      T{tier}
    </span>
  );
}

export function SeatStatusPill({ status }: { status: SeatState["status"] }) {
  const config: Record<SeatState["status"], { label: string; dot: string; cls: string }> = {
    active: {
      label: "EXPLORING",
      dot: "bg-[#80ff00] animate-pulse",
      cls: "text-[#80ff00] bg-[#80ff00]/10 border-[#80ff00]/35",
    },
    combat: {
      label: "COMBAT",
      dot: "bg-[#ff4d4d] animate-pulse",
      cls: "text-[#ff7070] bg-[#ff4d4d]/12 border-[#ff4d4d]/40",
    },
    target_reached: {
      label: "LEVEL REACHED",
      dot: "bg-sky-400",
      cls: "text-sky-300 bg-sky-400/12 border-sky-400/45",
    },
    gas_paused: {
      label: "GAS PAUSED",
      dot: "bg-amber-400",
      cls: "text-amber-300 bg-amber-400/12 border-amber-400/40",
    },
    paused: {
      label: "PAUSED",
      dot: "bg-[#6f7a6d]",
      cls: "text-[#98a296] bg-[#0b100b] border-[#263424]",
    },
    settling: {
      label: "SETTLING",
      dot: "bg-[#80ff00] animate-ping",
      cls: "text-[#80ff00] bg-[#80ff00]/12 border-[#80ff00]/40",
    },
  };
  const c = config[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider ${c.cls}`}
    >
      <span className={`h-1.5 w-1.5 ${c.dot}`} />
      {c.label}
    </span>
  );
}
