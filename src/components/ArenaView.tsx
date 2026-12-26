import { Minus, Pause, Play, Plus, RefreshCw, SlidersHorizontal, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import { animatedBeastArt, beastArt, icon, lootArt } from "../lib/art";
import { gameKey } from "../lib/contracts";
import type { SiteTheme } from "../lib/theme";
import type {
  DungeonMode,
  MissionType,
  OwnedGameToken,
  SeatState,
  StrategyConfig,
} from "../types/agent";
import { PixelSnowCap } from "./FestiveDecor";
import { SetupChecklist } from "./SetupChecklist";
import { DungeonBadge, MissionBadge, SeatStatusPill, TierBadge } from "./ui/Badges";
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SM_CYAN,
  BTN_SM_HIGHLIGHT,
  BTN_SM_SECONDARY,
  BTN_WARN,
} from "./ui/styles";

function gasSavingsLabel(seats: number): string {
  if (seats <= 1) return "No batching";
  const pct = Math.round(55 * (1 - 1 / seats));
  return `~${pct}% less gas`;
}

function GameTitle({
  dungeon,
  bagId,
  tokenId,
  currentLevel,
  moves,
}: {
  dungeon: DungeonMode;
  bagId?: number;
  tokenId: number;
  currentLevel?: number;
  moves?: number;
}) {
  const meta: Record<DungeonMode, { label: string; dot: string; text: string }> = {
    lootBag: {
      label: bagId ? `Loot Bag #${bagId}` : "Loot Dungeon",
      dot: "bg-[#80ff00]",
      text: "text-[#f4f7f3]",
    },
    abstract: {
      label: "Abstract Dungeon",
      dot: "bg-purple-400",
      text: "text-[#f4f7f3]",
    },
    beastMode: {
      label: "Beast Mode",
      dot: "bg-amber-400",
      text: "text-[#f4f7f3]",
    },
  };
  const info = meta[dungeon];
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className={`h-2 w-2 shrink-0 ${info.dot}`} />
      <span className={`font-display text-sm font-semibold truncate ${info.text}`}>
        {info.label}
      </span>
      <span className="font-mono-num text-[11px] text-[#636e62] shrink-0">
        #{tokenId}
      </span>
      {moves !== undefined && moves > 0 ? (
        <span
          title={
            currentLevel
              ? `Continuation: Lv.${currentLevel} (${moves} moves played)`
              : `Continuation (${moves} moves played)`
          }
          className="rounded-[2px] border border-amber-400/50 bg-amber-400/12 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-amber-300 shrink-0"
        >
          {currentLevel ? `LV.${currentLevel}` : "CONT."}
        </span>
      ) : moves === 0 ? (
        <span
          title="Brand new unplayed game (Lv. 1)"
          className="rounded-[2px] border border-[#1e2d1d] bg-[#070b07] px-1.5 py-0.5 font-mono-num text-[9px] font-semibold uppercase tracking-wider text-[#6d776b] shrink-0"
        >
          NEW
        </span>
      ) : null}
    </div>
  );
}

interface ArenaViewProps {
  theme: SiteTheme;
  seats: SeatState[];
  ownedGames: OwnedGameToken[];
  strategy: StrategyConfig;
  runnerActive: boolean;
  scanningGames?: boolean;
  loadingChain?: boolean;
  liveStatus?: string | null;
  wakeLockActive?: boolean;
  isLiveMode?: boolean;
  runnerRunning?: boolean;
  walletConnected?: boolean;
  walletDeployed?: boolean;
  strkBalance?: number;
  dticketBalance?: number;
  mintingDticketsCount?: number;
  pendingWorkerDticketsCount?: number;
  queuedDticketsCount?: number;
  queuedDticketsMission?: MissionType;
  queuedDticketsTargetLevel?: number;
  burnerAddress?: string;
  destinationReady?: boolean;
  busyAction?: string | null;
  sessionCompleted?: number;
  sessionReturned?: number;
  sessionDied?: number;
  sessionTotal?: number;
  sessionQueued?: number;
  sessionCompletedSpentStrk?: number;
  sessionCapturedBeasts?: number;
  onStartLiveGrind?: () => void;
  onToggleRunner: () => void;
  onStopAll: () => void;
  onInspectSeat: (seat: SeatState) => void;
  onReturnSeat: (gameId: number) => void;
  onChangeParallelSeats: (seats: number) => void;
  onToggleGame: (key: string) => void;
  onToggleGameMission: (key: string) => void;
  onSelectAllGames: (select: boolean, dungeonFilter?: DungeonMode | "all") => void;
  onRescanGames: () => void;
  onGoToMission: () => void;
  onGoToVault: () => void;
  onOpenWalletModal?: () => void;
  onDeployWallet?: () => void;
  onAddDticketsToSchedule?: (count: number) => void;
  onClearQueuedDtickets?: () => void;
  onToggleQueuedDticketsMission?: () => void;
}

interface AutomationSchedulerProps {
  theme: SiteTheme;
  ownedGames: OwnedGameToken[];
  seats: SeatState[];
  strategy: StrategyConfig;
  scanningGames: boolean;
  loadingChain: boolean;
  isLiveMode: boolean;
  runnerRunning: boolean;
  walletConnected: boolean;
  walletDeployed: boolean;
  strkBalance: number;
  dticketBalance: number;
  mintingDticketsCount: number;
  pendingWorkerDticketsCount: number;
  liveStatus?: string | null;
  queuedDticketsCount: number;
  queuedDticketsMission?: MissionType;
  queuedDticketsTargetLevel?: number;
  burnerAddress: string;
  destinationReady: boolean;
  busyAction: string | null;
  onChangeParallelSeats: (seats: number) => void;
  onToggleGame: (key: string) => void;
  onToggleGameMission: (key: string) => void;
  onSelectAllGames: (select: boolean, dungeonFilter?: DungeonMode | "all") => void;
  onRescanGames: () => void;
  onStartLiveGrind?: () => void;
  onGoToMission: () => void;
  onGoToVault: () => void;
  onOpenWalletModal?: () => void;
  onDeployWallet?: () => void;
  onAddDticketsToSchedule?: (count: number) => void;
  onClearQueuedDtickets?: () => void;
  onToggleQueuedDticketsMission?: () => void;
}

function AutomationScheduler({
  theme,
  ownedGames,
  seats,
  strategy,
  scanningGames,
  loadingChain,
  isLiveMode,
  runnerRunning,
  walletConnected,
  walletDeployed,
  strkBalance,
  dticketBalance,
  mintingDticketsCount,
  pendingWorkerDticketsCount,
  liveStatus,
  queuedDticketsCount,
  queuedDticketsMission,
  queuedDticketsTargetLevel,
  burnerAddress,
  destinationReady,
  busyAction,
  onChangeParallelSeats,
  onToggleGame,
  onToggleGameMission,
  onSelectAllGames,
  onRescanGames,
  onStartLiveGrind,
  onGoToMission,
  onGoToVault,
  onOpenWalletModal,
  onDeployWallet,
  onAddDticketsToSchedule,
  onClearQueuedDtickets,
  onToggleQueuedDticketsMission,
}: AutomationSchedulerProps) {
  const [dungeonFilter, setDungeonFilter] = useState<DungeonMode | "all">("all");
  const wholeDtickets = Math.floor(dticketBalance);
  const availableDtickets = Math.max(
    0,
    wholeDtickets - queuedDticketsCount - pendingWorkerDticketsCount
  );
  const [ticketAddCount, setTicketAddCount] = useState(() =>
    Math.min(Math.max(1, availableDtickets), 4)
  );
  useEffect(() => {
    setTicketAddCount((prev) => {
      if (availableDtickets <= 0) return 1;
      return Math.min(Math.max(1, prev), availableDtickets);
    });
  }, [availableDtickets]);
  const clampTickets = (n: number) =>
    Math.max(1, Math.min(Math.max(1, availableDtickets), Math.floor(n)));
  const activeKeys = new Set(seats.map((s) => gameKey(s)));
  const walletGames = ownedGames.filter((g) => !activeKeys.has(gameKey(g)));
  const scheduledGames = walletGames.filter((g) => g.selected);
  const totalScheduledCount = scheduledGames.length + queuedDticketsCount;

  const lootCount = walletGames.filter((g) => g.dungeon === "lootBag").length;
  const abstractCount = walletGames.filter((g) => g.dungeon === "abstract").length;
  const beastModeCount = walletGames.filter((g) => g.dungeon === "beastMode").length;

  const filterHasGames =
    dungeonFilter === "all" ||
    (dungeonFilter === "lootBag" && lootCount > 0) ||
    (dungeonFilter === "abstract" && abstractCount > 0) ||
    (dungeonFilter === "beastMode" && beastModeCount > 0);
  const effectiveFilter = filterHasGames ? dungeonFilter : "all";
  const filteredWalletGames =
    effectiveFilter === "all"
      ? walletGames
      : walletGames.filter((g) => g.dungeon === effectiveFilter);
  const filteredUnscheduledCount = filteredWalletGames.filter((g) => !g.selected).length;

  const allFilterOptions: {
    id: DungeonMode | "all";
    label: string;
    count: number;
    dot?: string;
  }[] = [
    { id: "all", label: "All", count: walletGames.length },
    { id: "lootBag", label: "Loot", count: lootCount, dot: "bg-[#80ff00]" },
    { id: "abstract", label: "Abstract", count: abstractCount, dot: "bg-purple-400" },
    { id: "beastMode", label: "Beast Mode", count: beastModeCount, dot: "bg-amber-400" },
  ];
  const filterOptions = allFilterOptions.filter((opt) => opt.id === "all" || opt.count > 0);

  const isFetchingGames = loadingChain || scanningGames;

  let blocker: { text: string; actionLabel?: string; onAction?: () => void } | null = null;
  if (isLiveMode) {
    if (!walletConnected) {
      blocker = {
        text: "Connect your wallet to start automating.",
        actionLabel: "Connect Wallet",
        onAction: onOpenWalletModal ?? onGoToVault,
      };
    } else if (loadingChain) {
      blocker = {
        text: "Fetching wallet balances & games from Starknet...",
      };
    } else if (!walletDeployed) {
      blocker =
        strkBalance >= 0.25 && onDeployWallet
          ? {
              text: "Deploy your Automation Wallet to run games.",
              actionLabel: busyAction === "deploy" ? "Deploying..." : "Deploy Now",
              onAction: onDeployWallet,
            }
          : {
              text: "Deposit STRK and deploy your Automation Wallet first.",
              actionLabel: "Open Wallet",
              onAction: onGoToVault,
            };
    } else if (strkBalance < strategy.strkFloor) {
      blocker = {
        text: `STRK balance (${strkBalance.toFixed(2)}) is below Safety Floor (${strategy.strkFloor} STRK).`,
        actionLabel: "Open Wallet",
        onAction: onGoToVault,
      };
    } else if (ownedGames.length === 0 && wholeDtickets === 0) {
      blocker = {
        text: "Send at least 1 unplayed game NFT or DTICKET to your automation wallet first.",
        actionLabel: "Open Wallet",
        onAction: onGoToVault,
      };
    } else if (totalScheduledCount === 0) {
      if (ownedGames.length === 0 && availableDtickets > 0) {
        const quickCount = Math.min(4, availableDtickets);
        blocker = {
          text: `Queue ${availableDtickets} DTICKET${availableDtickets > 1 ? "s" : ""} from Wallet Games to auto-mint and play Beast Mode runs.`,
          actionLabel: onAddDticketsToSchedule ? `Queue ${quickCount}` : undefined,
          onAction: onAddDticketsToSchedule
            ? () => onAddDticketsToSchedule(quickCount)
            : undefined,
        };
      } else {
        blocker = {
          text: "Add at least 1 game or DTICKET from Wallet Games to build your schedule.",
          actionLabel: filteredUnscheduledCount > 0 ? "Add All" : undefined,
          onAction:
            filteredUnscheduledCount > 0
              ? () => onSelectAllGames(true, effectiveFilter)
              : undefined,
        };
      }
    }
  }

  return (
    <div className="space-y-5">
      {isLiveMode && seats.length === 0 && (
        <SetupChecklist
          context="grind"
          walletConnected={walletConnected}
          burnerDeployed={walletDeployed}
          burnerAddress={burnerAddress}
          strkBalance={strkBalance}
          strkFloor={strategy.strkFloor}
          dticketBalance={dticketBalance}
          ownedGamesCount={ownedGames.length}
          destinationReady={destinationReady}
          loadingChain={loadingChain}
          runnerRunning={runnerRunning}
          busyAction={busyAction}
          scanningGames={scanningGames}
          onOpenWalletModal={onOpenWalletModal}
          onDeployWallet={onDeployWallet}
          onRescanGames={onRescanGames}
          onGoToVault={onGoToVault}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* 01: Anchored Wallet Games Inventory */}
      <section className="relative rounded-[2px] border border-[#182218] bg-[#050805] lg:col-span-5 p-4 sm:p-5 flex flex-col justify-between space-y-4">
        {theme === "christmas" && <PixelSnowCap variant="corner-left" />}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono-num text-xs font-bold text-[#80ff00]">01</span>
              <h2 className="font-display text-lg font-bold tracking-tight text-[#f4f7f3]">
                Wallet Games
              </h2>
              <span className="rounded-[2px] border border-[#223320] bg-black px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[#98a296]">
                {walletGames.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {filteredUnscheduledCount > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectAllGames(true, effectiveFilter)}
                  className={BTN_SM_HIGHLIGHT}
                >
                  {effectiveFilter === "all"
                    ? "Add All"
                    : `Add All (${filteredUnscheduledCount})`}
                </button>
              )}
              <button
                type="button"
                onClick={onRescanGames}
                disabled={isFetchingGames}
                title="Rescan automation wallet"
                aria-label="Rescan automation wallet"
                className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-[#223320] bg-black text-[#98a296] hover:border-[#80ff00] hover:text-[#80ff00] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isFetchingGames ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {wholeDtickets > 0 && onAddDticketsToSchedule && (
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
                  {availableDtickets > 0 ? `${availableDtickets} AVAILABLE` : "ALL QUEUED"}
                </span>
              </div>

              {availableDtickets > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-stretch rounded-[2px] border border-[#2a3320] bg-black">
                    <button
                      type="button"
                      onClick={() => setTicketAddCount((c) => clampTickets(c - 1))}
                      disabled={ticketAddCount <= 1}
                      aria-label="Decrease tickets to queue"
                      className="inline-flex w-7 shrink-0 items-center justify-center border-r border-[#1f2618] text-[#8a9488] hover:bg-[#111409] hover:text-amber-300 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={availableDtickets}
                      step={1}
                      value={ticketAddCount}
                      aria-label="Number of DTICKETs to queue"
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        if (!Number.isNaN(parsed)) setTicketAddCount(clampTickets(parsed));
                      }}
                      className="w-12 bg-transparent px-1.5 py-1 text-center font-mono-num text-base sm:text-xs font-bold text-[#f4f7f3] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setTicketAddCount((c) => clampTickets(c + 1))}
                      disabled={ticketAddCount >= availableDtickets}
                      aria-label="Increase tickets to queue"
                      className="inline-flex w-7 shrink-0 items-center justify-center border-l border-[#1f2618] text-[#8a9488] hover:bg-[#111409] hover:text-amber-300 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    {availableDtickets > 1 && (
                      <button
                        type="button"
                        onClick={() => setTicketAddCount(availableDtickets)}
                        disabled={ticketAddCount === availableDtickets}
                        className="border-l border-[#1f2618] px-2 font-mono-num text-[10px] font-bold uppercase text-amber-300 hover:bg-[#151307] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        MAX
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onAddDticketsToSchedule(ticketAddCount)}
                    className={`${BTN_SM_HIGHLIGHT} flex-1 sm:flex-none inline-flex items-center justify-center gap-1`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Queue {ticketAddCount}</span>
                  </button>
                </div>
              )}

              <div className="font-mono-num text-[10px] text-[#8a9488]">
                Auto-mints Beast Mode runs in batches of 10 on Start (~49% less gas)
              </div>
            </div>
          )}

          {walletGames.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {filterOptions.map((opt) => {
                const active = effectiveFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDungeonFilter(opt.id)}
                    className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-1 font-mono-num text-[10px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? "border-[#80ff00]/60 bg-[#0b150b] text-[#f4f7f3]"
                        : "border-[#1a2619] bg-black text-[#8a9488] hover:border-[#2e442c] hover:text-[#f4f7f3]"
                    }`}
                  >
                    {opt.dot && <span className={`h-1.5 w-1.5 ${opt.dot}`} />}
                    <span>{opt.label}</span>
                    <span className={active ? "text-[#80ff00]" : "text-[#636e62]"}>
                      ({opt.count})
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {walletGames.length === 0 ? (
            isFetchingGames ? (
              <div className="rounded-[2px] border border-dashed border-[#243822] bg-black/70 py-10 px-4 text-center space-y-2">
                <div className="inline-flex items-center justify-center gap-2 font-mono-num text-xs font-semibold text-[#80ff00]">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Fetching games from Starknet...</span>
                </div>
                <p className="text-[11px] text-[#7a8478]">
                  Checking your automation wallet for unplayed and in-progress runs.
                </p>
              </div>
            ) : (
              <div className="rounded-[2px] border border-dashed border-[#20301e] bg-black/70 py-10 px-4 text-center space-y-2.5">
                <div className="text-xs text-[#98a296]">
                  {ownedGames.length === 0
                    ? "No unplayed games held in your automation wallet yet."
                    : "All owned games are currently running."}
                </div>
                {ownedGames.length === 0 && (
                  <button type="button" onClick={onGoToVault} className={BTN_SM_SECONDARY}>
                    Open Wallet
                  </button>
                )}
              </div>
            )
          ) : (
            <div className="max-h-80 overflow-y-auto space-y-1.5 pr-1">
              {filteredWalletGames.map((game) => {
                const k = gameKey(game);
                return (
                  <div
                    key={k}
                    className={`flex items-center justify-between gap-3 rounded-[2px] border px-3 py-2.5 transition-colors ${
                      game.selected
                        ? "border-[#80ff00]/60 bg-[#0a140a]"
                        : "border-[#1a2619] bg-black hover:border-[#344e32]"
                    }`}
                  >
                    <div className="min-w-0">
                      <GameTitle
                        dungeon={game.dungeon}
                        bagId={game.bagId}
                        tokenId={game.tokenId}
                        currentLevel={game.currentLevel}
                        moves={game.moves}
                      />
                      {game.previewGear && (
                        <div className="text-[11px] text-[#7a8478] truncate mt-0.5 pl-4">
                          {game.previewGear.join(" · ")}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleGame(k)}
                      title={
                        game.selected
                          ? "Remove from Automation Schedule"
                          : "Add to Automation Schedule"
                      }
                      aria-label={
                        game.selected
                          ? `Remove game #${game.tokenId} from schedule`
                          : `Add game #${game.tokenId} to schedule`
                      }
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border transition-colors cursor-pointer ${
                        game.selected
                          ? "border-[#2a4227] bg-black text-[#98a296] hover:border-[#ff4d4d]/60 hover:text-[#ff7070]"
                          : "border-[#2a4227] bg-[#0b130a] text-[#80ff00] hover:border-[#80ff00] hover:bg-[#80ff00]/15"
                      }`}
                    >
                      {game.selected ? (
                        <X className="h-3.5 w-3.5" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#141d14] pt-3 font-mono-num text-[10px] text-[#6d776b]">
          <span>OWNED-ONLY GUARD</span>
          <span>NEVER BUYS FROM MARKET</span>
        </div>
      </section>

      {/* 02: Primary Hero Schedule Cockpit */}
      <section className="sharp-surface relative lg:col-span-7 p-4 sm:p-5 flex flex-col justify-between space-y-5">
        {theme === "christmas" && <PixelSnowCap variant="ledge-right" />}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono-num text-xs font-bold text-[#80ff00]">02</span>
              <h2 className="font-display text-lg font-bold tracking-tight text-[#f4f7f3]">
                Automation Schedule
              </h2>
              <span className="rounded-[2px] border border-[#80ff00]/45 bg-[#80ff00]/12 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#80ff00]">
                {totalScheduledCount + pendingWorkerDticketsCount}
              </span>
            </div>

            {totalScheduledCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSelectAllGames(false);
                  onClearQueuedDtickets?.();
                }}
                className={BTN_SM_SECONDARY}
              >
                Clear
              </button>
            )}
          </div>

          {totalScheduledCount === 0 && mintingDticketsCount === 0 ? (
            <div className="rounded-[2px] border border-dashed border-[#243622] bg-black py-10 px-4 text-center">
              <p className="text-xs text-[#8a9488]">
                Click <span className="font-mono-num text-[#80ff00]">+</span> on any game or queue DTICKETs in Wallet Games to choose its mode.
              </p>
            </div>
          ) : (
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {mintingDticketsCount > 0 && (
                <div className="rounded-[2px] border border-amber-400/55 bg-[#120f05] px-3 sm:px-3.5 py-2.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <RefreshCw className="h-3.5 w-3.5 text-amber-300 animate-spin shrink-0" />
                      <span className="font-mono-num text-xs font-bold uppercase tracking-wider text-amber-300">
                        MINTING {mintingDticketsCount} BEAST MODE RUN
                        {mintingDticketsCount > 1 ? "S" : ""}
                      </span>
                    </div>
                    <span className="rounded-[2px] border border-amber-400/45 bg-amber-400/12 px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase text-amber-300 animate-pulse shrink-0">
                      PLEASE WAIT
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-200/85">
                    {liveStatus ||
                      "Minting DTICKETs & waiting ~25s for Starknet stat-roll finality before launching all runs..."}
                  </p>
                </div>
              )}
              {queuedDticketsCount > 0 && (() => {
                const effMission = queuedDticketsMission ?? strategy.mission;
                const effLevel = queuedDticketsTargetLevel ?? strategy.targetLevel;
                return (
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-[2px] border border-amber-400/50 bg-[#120f05] px-3 sm:px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <img
                        src={icon.dungeonTicket}
                        alt="Dungeon Ticket"
                        className="h-5 w-5 shrink-0 object-contain pixel-art"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-display text-sm font-semibold text-[#f4f7f3] truncate">
                            {queuedDticketsCount}× Dungeon Ticket{queuedDticketsCount > 1 ? "s" : ""}
                          </span>
                          <span className="rounded-[2px] border border-amber-400/45 bg-amber-400/12 px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase text-amber-300 shrink-0">
                            AUTO-MINT · BEAST MODE
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                      {onToggleQueuedDticketsMission && (
                        <button
                          type="button"
                          title="Toggle mode between Beast Farming and Leveling Skip"
                          onClick={onToggleQueuedDticketsMission}
                          className={`rounded-[2px] border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                            effMission === "level_grind"
                              ? "border-sky-400/55 bg-sky-400/12 text-sky-300 hover:border-sky-400"
                              : "border-[#80ff00]/50 bg-[#80ff00]/10 text-[#80ff00] hover:border-[#80ff00]"
                          }`}
                        >
                          {effMission === "level_grind" ? `LV.${effLevel} SKIP` : "BEAST FARM"}
                        </button>
                      )}
                      {onClearQueuedDtickets && (
                        <button
                          type="button"
                          onClick={onClearQueuedDtickets}
                          title="Remove queued tickets from schedule"
                          aria-label="Remove queued tickets from schedule"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-[#243622] bg-black text-[#8a9488] hover:border-[#ff4d4d]/60 hover:text-[#ff7070] transition-colors cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
              {scheduledGames.map((game) => {
                const k = gameKey(game);
                const effMission = game.missionOverride ?? strategy.mission;
                const effLevel = game.targetLevelOverride ?? strategy.targetLevel;
                return (
                  <div
                    key={k}
                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-[2px] border border-[#2a4227] bg-[#081008] px-3 sm:px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <GameTitle
                        dungeon={game.dungeon}
                        bagId={game.bagId}
                        tokenId={game.tokenId}
                      />
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                      <button
                        type="button"
                        title="Toggle mode between Beast Farming and Leveling Skip"
                        onClick={() => onToggleGameMission(k)}
                        className={`rounded-[2px] border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                          effMission === "level_grind"
                            ? "border-sky-400/55 bg-sky-400/12 text-sky-300 hover:border-sky-400"
                            : "border-[#80ff00]/50 bg-[#80ff00]/10 text-[#80ff00] hover:border-[#80ff00]"
                        }`}
                      >
                        {effMission === "level_grind" ? `LV.${effLevel} SKIP` : "BEAST FARM"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleGame(k)}
                        title="Remove from schedule"
                        aria-label={`Remove game #${game.tokenId} from schedule`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-[#243622] bg-black text-[#8a9488] hover:border-[#ff4d4d]/60 hover:text-[#ff7070] transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Integrated Seats & Auto-Refill Slider (Hairline, no nested box) */}
          <div className="border-t border-[#182218] pt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono-num text-xs">
              <div className="flex items-center gap-2.5">
                <span className="font-semibold text-[#c7d1c5]">SEATS</span>
                <span className="font-bold text-[#f4f7f3]">
                  {strategy.parallelSeats} / 8
                </span>
                <span
                  className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold ${
                    strategy.parallelSeats > 1
                      ? "border-[#80ff00]/40 bg-[#80ff00]/10 text-[#80ff00]"
                      : "border-[#243622] bg-black text-[#8a9488]"
                  }`}
                >
                  {gasSavingsLabel(strategy.parallelSeats)}
                </span>
              </div>
              <span className="text-[10px] text-[#7a8478]">
                Auto-refills empty seats on death or target reach
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={8}
              value={strategy.parallelSeats}
              onChange={(e) => onChangeParallelSeats(Number(e.target.value))}
              className="terminal-slider w-full"
            />
          </div>
        </div>

        {/* Footer Actions (+ Blocker notice only if blocked) */}
        <div className="space-y-3 border-t border-[#182218] pt-4">
          {blocker && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-[2px] border px-3 py-2 font-mono-num text-[11px] ${
                loadingChain
                  ? "border-[#243822] bg-[#070e07] text-[#80ff00] animate-pulse"
                  : "border-amber-400/35 bg-amber-400/8 text-amber-200"
              }`}
            >
              <span>{blocker.text}</span>
              {blocker.actionLabel && blocker.onAction && (
                <button
                  type="button"
                  onClick={blocker.onAction}
                  disabled={Boolean(busyAction)}
                  className={BTN_SM_HIGHLIGHT}
                >
                  {blocker.actionLabel}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onGoToMission}
              className="inline-flex items-center justify-center gap-2 rounded-[2px] border border-[#243622] bg-black px-3 py-2 font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[#b9c4b7] hover:border-[#80ff00]/60 hover:text-[#80ff00] transition-colors cursor-pointer w-full sm:w-auto"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Strategy Profiles</span>
            </button>

              <button
              type="button"
              onClick={onStartLiveGrind}
              disabled={
                isLiveMode &&
                (loadingChain || !walletConnected || !walletDeployed || totalScheduledCount === 0)
              }
              className={`${BTN_PRIMARY} w-full sm:w-auto shrink-0 disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              {isLiveMode
                ? runnerRunning
                  ? "Apply Schedule"
                  : queuedDticketsCount > 0
                    ? `Mint ${queuedDticketsCount} & Start`
                    : "Start Automation"
                : "Apply Schedule"}
            </button>
          </div>
        </div>
      </section>
      </div>
    </div>
  );
}

export function ArenaView({
  theme,
  seats,
  ownedGames,
  strategy,
  runnerActive,
  scanningGames = false,
  loadingChain = false,
  liveStatus,
  wakeLockActive,
  isLiveMode = false,
  runnerRunning = false,
  walletConnected = false,
  walletDeployed = false,
  strkBalance = 0,
  dticketBalance = 0,
  mintingDticketsCount = 0,
  pendingWorkerDticketsCount = 0,
  queuedDticketsCount = 0,
  queuedDticketsMission,
  queuedDticketsTargetLevel,
  burnerAddress = "",
  destinationReady = false,
  busyAction = null,
  sessionCompleted = 0,
  sessionReturned = 0,
  sessionDied = 0,
  sessionTotal = 0,
  sessionQueued,
  sessionCompletedSpentStrk = 0,
  sessionCapturedBeasts = 0,
  onStartLiveGrind,
  onToggleRunner,
  onStopAll,
  onInspectSeat,
  onReturnSeat,
  onChangeParallelSeats,
  onToggleGame,
  onToggleGameMission,
  onSelectAllGames,
  onRescanGames,
  onGoToMission,
  onGoToVault,
  onOpenWalletModal,
  onDeployWallet,
  onAddDticketsToSchedule,
  onClearQueuedDtickets,
  onToggleQueuedDticketsMission,
}: ArenaViewProps) {
  const [showQueueWhileRunning, setShowQueueWhileRunning] = useState(false);
  const activeCount = seats.filter((s) => s.status === "active" || s.status === "combat").length;
  const pausedCount = seats.filter((s) => s.status === "paused" || s.status === "gas_paused").length;
  const settlingCount = seats.filter((s) => s.status === "settling").length;
  const isGasPaused = seats.some((s) => s.status === "gas_paused");
  const displayBatchCount = activeCount > 0 ? activeCount : pausedCount;
  const readyCount = seats.filter((s) => s.status === "target_reached").length;
  const extraSeatTags = [
    settlingCount > 0 ? `${settlingCount} SETTLING` : null,
    readyCount > 0 ? `${readyCount} READY` : null,
  ].filter((t): t is string => t !== null);
  const totalLiveClaimableKills = seats.reduce(
    (acc, s) => acc + (s.claimableKills ?? s.namedKills),
    0
  );
  const activeSeatsSpent = seats.reduce((acc, s) => acc + s.strkSpent, 0);
  const totalSessionSpent = sessionCompletedSpentStrk + activeSeatsSpent;
  const activeRawIds = new Set(seats.map((s) => gameKey(s)));
  const pendingScheduledCount = ownedGames.filter(
    (g) => g.selected && !activeRawIds.has(gameKey(g))
  ).length;
  const availableUnscheduledCount = ownedGames.filter(
    (g) => !g.selected && !activeRawIds.has(gameKey(g))
  ).length;

  if (seats.length === 0) {
    return (
      <div className="space-y-5">
        {isLiveMode && runnerRunning && (
          <div
            className={`sharp-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              mintingDticketsCount > 0 ? "border-amber-400/55" : "border-[#80ff00]/45"
            }`}
          >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <RefreshCw
                className={`h-4 w-4 animate-spin shrink-0 mt-0.5 sm:mt-0 ${
                  mintingDticketsCount > 0 ? "text-amber-300" : "text-[#80ff00]"
                }`}
              />
              <div className="min-w-0 space-y-0.5">
                <div
                  className={`font-mono-num text-[10px] font-bold uppercase tracking-[0.16em] ${
                    mintingDticketsCount > 0 ? "text-amber-300" : "text-[#80ff00]"
                  }`}
                >
                  {mintingDticketsCount > 0
                    ? `MINTING ${mintingDticketsCount} BEAST MODE RUN${
                        mintingDticketsCount > 1 ? "S" : ""
                      } · WAITING FOR FINALITY`
                    : "PREPARING LIVE RUNS"}
                </div>
                <div className="text-xs text-[#f4f7f3] break-words">
                  {liveStatus || "Minting & initializing queued games..."}
                </div>
                {mintingDticketsCount > 0 && (
                  <div className="text-[11px] text-[#98a296]">
                    All queued runs will launch together once minted games pass Starknet&apos;s 10-block stat-roll window (~25s).
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onStopAll}
              className={`${BTN_DANGER} w-full sm:w-auto shrink-0`}
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop</span>
            </button>
          </div>
        )}

        <AutomationScheduler
          theme={theme}
          ownedGames={ownedGames}
          seats={seats}
          strategy={strategy}
          scanningGames={scanningGames}
          loadingChain={loadingChain}
          isLiveMode={isLiveMode}
          runnerRunning={runnerRunning}
          walletConnected={walletConnected}
          walletDeployed={walletDeployed}
          strkBalance={strkBalance}
          dticketBalance={dticketBalance}
          mintingDticketsCount={mintingDticketsCount}
          pendingWorkerDticketsCount={pendingWorkerDticketsCount}
          liveStatus={liveStatus}
          queuedDticketsCount={queuedDticketsCount}
          queuedDticketsMission={queuedDticketsMission}
          queuedDticketsTargetLevel={queuedDticketsTargetLevel}
          burnerAddress={burnerAddress}
          destinationReady={destinationReady}
          busyAction={busyAction}
          onChangeParallelSeats={onChangeParallelSeats}
          onToggleGame={onToggleGame}
          onToggleGameMission={onToggleGameMission}
          onSelectAllGames={onSelectAllGames}
          onRescanGames={onRescanGames}
          onStartLiveGrind={onStartLiveGrind}
          onGoToMission={onGoToMission}
          onGoToVault={onGoToVault}
          onOpenWalletModal={onOpenWalletModal}
          onDeployWallet={onDeployWallet}
          onAddDticketsToSchedule={onAddDticketsToSchedule}
          onClearQueuedDtickets={onClearQueuedDtickets}
          onToggleQueuedDticketsMission={onToggleQueuedDticketsMission}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Mission Control Strip */}
      <div className="sharp-surface relative p-4 sm:p-5">
        {theme === "christmas" && (
          <>
            <PixelSnowCap variant="wide" alignClass="left-5" />
            <PixelSnowCap
              variant="short"
              alignClass="right-5"
              className="hidden sm:block"
            />
          </>
        )}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 flex-1">
            <div title="Games actively batched together in each Starknet multicall tx">
              <div className="font-mono-num text-[10px] uppercase tracking-[0.16em] text-[#7a8478]">
                LIVE BATCH
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span
                  className={`font-mono-num text-xl font-bold ${
                    activeCount > 0
                      ? "text-[#80ff00]"
                      : isGasPaused
                        ? "text-orange-400"
                        : pausedCount > 0
                          ? "text-amber-400"
                          : settlingCount > 0
                            ? "text-amber-300"
                            : readyCount > 0
                              ? "text-sky-300"
                              : "text-[#98a296]"
                  }`}
                >
                  {displayBatchCount}
                </span>
                <span className="font-mono-num text-xs text-[#6d776b]">
                  / {strategy.parallelSeats} MAX
                </span>
              </div>
              {activeCount > 0 ? (
                <div className="font-mono-num text-[10px] uppercase text-[#737e71]">
                  {gasSavingsLabel(activeCount).toUpperCase()}
                  {extraSeatTags.length > 0 && (
                    <span> · {extraSeatTags.join(" · ")}</span>
                  )}
                </div>
              ) : pausedCount > 0 ? (
                <div
                  className={`font-mono-num text-[10px] uppercase ${
                    isGasPaused
                      ? "text-orange-400"
                      : runnerRunning || !isLiveMode
                        ? "text-amber-400"
                        : "text-[#737e71]"
                  }`}
                >
                  {isGasPaused
                    ? "GAS PAUSED"
                    : runnerRunning || !isLiveMode
                      ? "PAUSED"
                      : "STOPPED"}
                  {extraSeatTags.length > 0 && (
                    <span> · {extraSeatTags.join(" · ")}</span>
                  )}
                </div>
              ) : extraSeatTags.length > 0 ? (
                <div
                  className={`font-mono-num text-[10px] uppercase ${
                    settlingCount > 0 ? "text-amber-300" : "text-sky-300"
                  }`}
                >
                  {extraSeatTags.join(" · ")}
                </div>
              ) : null}
            </div>

            <div>
              <div className="font-mono-num text-[10px] uppercase tracking-[0.16em] text-[#7a8478]">
                SESSION RUNS
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono-num text-xl font-bold text-[#f4f7f3]">
                  {sessionCompleted}
                </span>
                <span className="font-mono-num text-xs text-[#6d776b]">
                  / {sessionTotal}
                </span>
              </div>
              <div className="font-mono-num text-[10px] uppercase text-[#737e71]">
                {sessionCompleted > 0
                  ? `${sessionReturned} RETURNED · ${sessionDied} ENDED`
                  : `${sessionQueued ?? pendingScheduledCount} QUEUED`}
              </div>
            </div>

            <div>
              <div className="font-mono-num text-[10px] uppercase tracking-[0.16em] text-[#7a8478]">
                SESSION SPENT
              </div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-[#80ff00]">
                {totalSessionSpent.toFixed(2)} STRK
              </div>
              <div className="font-mono-num text-[10px] uppercase text-[#737e71]">
                {sessionCompleted > 0
                  ? `AVG ${(sessionCompletedSpentStrk / sessionCompleted).toFixed(2)} / RUN`
                  : "LIVE SESSION TOTAL"}
              </div>
            </div>

            <div>
              <div className="font-mono-num text-[10px] uppercase tracking-[0.16em] text-[#7a8478]">
                SESSION YIELD
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 font-mono-num text-sm font-semibold text-[#f4f7f3]">
                <span className="text-[#80ff00]">
                  {sessionCapturedBeasts} CLAIMED
                </span>
                {totalLiveClaimableKills > 0 && (
                  <span className="text-amber-300">[{totalLiveClaimableKills} PENDING]</span>
                )}
                {readyCount > 0 && (
                  <span className="text-sky-300">[{readyCount} READY]</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0 border-t border-[#182218] pt-3 lg:border-t-0 lg:pt-0">
            <button
              type="button"
              onClick={onToggleRunner}
              className={`${runnerActive ? BTN_WARN : BTN_PRIMARY} flex-1 sm:flex-none`}
            >
              {runnerActive ? (
                <>
                  <Pause className="h-3.5 w-3.5 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>{runnerRunning || !isLiveMode ? "Resume" : "Start"}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onStopAll}
              title="Gracefully halt seats after current on-chain round"
              className={`${BTN_DANGER} flex-1 sm:flex-none`}
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop</span>
            </button>
          </div>
        </div>

        {(liveStatus || wakeLockActive) && (
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#182218] pt-3">
            <span className="font-mono-num text-[11px] text-[#98a296] truncate">
              {liveStatus || "Runner active"}
            </span>
            {wakeLockActive && (
              <span className="rounded-[2px] border border-[#80ff00]/40 bg-[#80ff00]/10 px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#80ff00]">
                WAKE LOCK ACTIVE
              </span>
            )}
          </div>
        )}
      </div>

      {/* Parallel Seats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
        {seats.map((seat) => {
          const hpPct = Math.max(
            0,
            Math.min(100, Math.round((seat.hp / Math.max(seat.maxHp, 1)) * 100))
          );
          const isLowHp = hpPct < 45;
          const isTargetReached = seat.status === "target_reached";
          const grindPct =
            seat.mission === "level_grind" && seat.targetLevel
              ? Math.min(100, Math.round((seat.level / seat.targetLevel) * 100))
              : null;
          const pendingCount = seat.claimableKills ?? seat.namedKills;

          return (
            <article
              key={gameKey(seat)}
              className={`sharp-surface-hover flex flex-col justify-between p-4 ${
                isTargetReached
                  ? "border-sky-400/60 shadow-[inset_0_1px_0_rgba(56,189,248,0.3)]"
                  : seat.encounter?.captureStatus === "evolving"
                    ? "border-purple-400/60 shadow-[inset_0_1px_0_rgba(192,132,252,0.35)]"
                    : (seat.encounter?.captureStatus === "capturable" ||
                        (!seat.encounter?.captureStatus && seat.encounter?.isCollectable)) &&
                        seat.encounter.tier <= 2
                      ? "border-[#80ff00]/60 shadow-[inset_0_1px_0_rgba(128,255,0,0.35)]"
                      : ""
              }`}
            >
              {/* Top Row */}
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <DungeonBadge dungeon={seat.dungeon} bagId={seat.bagId} />
                    <MissionBadge mission={seat.mission} targetLevel={seat.targetLevel} />
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    <span className="font-mono-num text-[10px] text-[#636e62]">
                      #{seat.gameId}
                    </span>
                    <SeatStatusPill status={seat.status} />
                  </div>
                </div>

                {/* Level, HP & Gold Vitals */}
                <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono-num text-3xl font-bold leading-none text-[#80ff00]">
                      L{seat.level}
                    </span>
                    <span className="font-mono-num text-[11px] text-[#7a8478]">
                      {seat.xp}/{seat.nextLevelXp} XP
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono-num text-xs">
                    <span className="inline-flex items-center gap-1 text-[#f4f7f3]">
                      <img src={icon.gold} alt="Gold" className="h-3.5 w-3.5 pixel-art" />
                      {seat.gold}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        pendingCount > 0 ? "text-[#80ff00] font-semibold" : "text-[#c7d1c5]"
                      }`}
                      title={`${pendingCount} claimable beast${pendingCount === 1 ? "" : "s"} pending (${seat.namedKills} named slain)`}
                    >
                      <img src={icon.skull} alt="Claimable beasts" className="h-3.5 w-3.5 pixel-art" />
                      {pendingCount}
                    </span>
                    <span className="text-[#7a8478]">{seat.strkSpent.toFixed(2)} STRK</span>
                  </div>
                </div>

                {/* HP Bar */}
                <div className="space-y-1.5">
                  <div className="relative h-5 w-full overflow-hidden rounded-[2px] border border-[#223220] bg-black">
                    <div
                      className={`h-full transition-all duration-500 ${
                        isLowHp
                          ? "bg-[#b91c1c]"
                          : "bg-gradient-to-r from-[#24590a] to-[#56b823]"
                      }`}
                      style={{ width: `${hpPct}%` }}
                    />
                    <div className="absolute inset-0 flex items-center justify-between px-2.5 font-mono-num text-[11px] font-semibold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                      <span>HP</span>
                      <span>
                        {seat.hp} / {seat.maxHp}
                      </span>
                    </div>
                  </div>

                  {/* Leveling Skip Progress Bar */}
                  {grindPct !== null && (
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden bg-black border border-sky-400/30">
                        <div
                          className="h-full bg-sky-400 transition-all duration-500"
                          style={{ width: `${grindPct}%` }}
                        />
                      </div>
                      <span className="font-mono-num text-[10px] font-semibold text-sky-300">
                        LV.{seat.level}/{seat.targetLevel}
                      </span>
                    </div>
                  )}
                </div>

                {/* Encounter / Status Panel */}
                {isTargetReached ? (
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 rounded-[2px] border border-sky-400/45 bg-sky-400/10 p-3">
                    <div className="min-w-0">
                      <div className="font-mono-num text-xs font-bold uppercase tracking-wider text-sky-300">
                        LEVEL {seat.targetLevel} REACHED
                      </div>
                      <div className="text-[11px] text-sky-200/80 truncate mt-0.5">
                        Paused safely. Ready to return to your wallet.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onReturnSeat(seat.gameId)}
                      className={BTN_SM_CYAN}
                    >
                      Return
                    </button>
                  </div>
                ) : seat.encounter ? (
                  <div className="card-surface flex items-center gap-3 p-2.5">
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[2px] border border-[#243622] bg-black p-1">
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
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <TierBadge tier={seat.encounter.tier} />
                          <span className="truncate text-xs font-semibold text-[#f4f7f3]">
                            {seat.encounter.isNamed
                              ? `"${seat.encounter.prefix} ${seat.encounter.suffix}" ${seat.encounter.species}`
                              : seat.encounter.species}
                          </span>
                        </div>
                        <span className="font-mono-num text-[11px] font-bold text-[#ff7070] shrink-0">
                          L{seat.encounter.level}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono-num text-[10px]">
                        <span className="text-[#8a9488]">
                          {seat.encounter.attackType.toUpperCase()} · {seat.encounter.hp}/
                          {seat.encounter.maxHp} HP
                        </span>
                        {!seat.encounter.isNamed ? (
                          <span className="text-[#697367]">COMMON</span>
                        ) : seat.encounter.captureStatus === "evolving" ? (
                          <span className="font-bold text-purple-300">EVOLVING · YOINKABLE</span>
                        ) : seat.encounter.captureStatus === "capturable" ||
                          (!seat.encounter.captureStatus && seat.encounter.isCollectable) ? (
                          <span className="font-bold text-[#80ff00]">CAPTURABLE</span>
                        ) : seat.encounter.isOwnEvolution ? (
                          <span className="font-semibold text-amber-300">YOUR EVOLVING</span>
                        ) : (
                          <span className="text-[#697367]">UNCAPTURABLE</span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-[2px] border border-[#1d2b1c] bg-black px-3 py-3 font-mono-num text-xs text-[#8a9488]">
                    <span className="text-[#80ff00]">EXPLORING CORRIDOR...</span>
                    <span className="text-[11px] text-[#737e71]">MOVE #{seat.moves}</span>
                  </div>
                )}

                {/* 8-slot Compact Equipment Strip */}
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                  {seat.gear.map((item, i) => (
                    <div
                      key={i}
                      title={
                        item ? `${item.name} (T${item.tier} · G${item.greatness})` : "Empty slot"
                      }
                      className={`relative flex aspect-square flex-col items-center justify-center rounded-[2px] border p-0.5 ${
                        item
                          ? "border-[#243622] bg-black"
                          : "border-dashed border-[#1a2519] bg-transparent opacity-35"
                      }`}
                    >
                      {item && (
                        <>
                          <img
                            src={lootArt(item.name)}
                            alt={item.name}
                            className="h-full w-full object-contain"
                          />
                          <span className="absolute right-0.5 bottom-0 font-mono-num text-[9px] font-bold text-[#80ff00] drop-shadow-[0_1px_1px_#000]">
                            {item.greatness}
                          </span>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Decision Footer */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#182218] pt-3">
                <div className="min-w-0 flex items-center gap-2">
                  <span className="font-mono-num text-[10px] uppercase tracking-wider text-[#6d776b] shrink-0">
                    LAST:
                  </span>
                  <span className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[#d8e0d6] truncate">
                    {seat.lastAction}
                  </span>
                  {seat.winProb !== undefined && (
                    <span className="font-mono-num text-[11px] font-semibold text-[#80ff00] shrink-0">
                      {seat.winProb}% WIN
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onInspectSeat(seat)}
                  className={`${BTN_SM_SECONDARY} shrink-0`}
                >
                  Inspect
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Collapsible Automation Schedule Panel While Running */}
      <div className="sharp-surface p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-[#80ff00]">
              AUTOMATION SCHEDULE
            </span>
            <span className="font-mono-num text-xs text-[#98a296]">
              {sessionQueued ?? pendingScheduledCount + queuedDticketsCount} QUEUED
              {mintingDticketsCount > 0 && (
                <span className="text-amber-300 font-semibold">
                  {" "}
                  · {mintingDticketsCount} MINTING
                </span>
              )}{" "}
              · {availableUnscheduledCount} AVAILABLE IN WALLET · {strategy.parallelSeats}/8 SEATS
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowQueueWhileRunning((v) => !v)}
            className={`${BTN_SM_HIGHLIGHT} w-full sm:w-auto`}
          >
            {showQueueWhileRunning ? "Hide Queue" : "Manage Queue & Seats"}
          </button>
        </div>

        {showQueueWhileRunning && (
          <AutomationScheduler
            theme={theme}
            ownedGames={ownedGames}
            seats={seats}
            strategy={strategy}
            scanningGames={scanningGames}
            loadingChain={loadingChain}
            isLiveMode={isLiveMode}
            runnerRunning={runnerRunning}
            walletConnected={walletConnected}
            walletDeployed={walletDeployed}
            strkBalance={strkBalance}
            dticketBalance={dticketBalance}
            mintingDticketsCount={mintingDticketsCount}
            pendingWorkerDticketsCount={pendingWorkerDticketsCount}
            liveStatus={liveStatus}
            queuedDticketsCount={queuedDticketsCount}
            queuedDticketsMission={queuedDticketsMission}
            queuedDticketsTargetLevel={queuedDticketsTargetLevel}
            burnerAddress={burnerAddress}
            destinationReady={destinationReady}
            busyAction={busyAction}
            onChangeParallelSeats={onChangeParallelSeats}
            onToggleGame={onToggleGame}
            onToggleGameMission={onToggleGameMission}
            onSelectAllGames={onSelectAllGames}
            onRescanGames={onRescanGames}
            onStartLiveGrind={onStartLiveGrind}
            onGoToMission={onGoToMission}
            onGoToVault={onGoToVault}
            onOpenWalletModal={onOpenWalletModal}
            onDeployWallet={onDeployWallet}
            onAddDticketsToSchedule={onAddDticketsToSchedule}
            onClearQueuedDtickets={onClearQueuedDtickets}
            onToggleQueuedDticketsMission={onToggleQueuedDticketsMission}
          />
        )}
      </div>
    </div>
  );
}
