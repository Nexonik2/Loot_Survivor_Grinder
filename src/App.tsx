import { AlertTriangle, Check, Copy, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnalyticsView } from "./components/AnalyticsView";
import { ArenaView } from "./components/ArenaView";
import { BeastsView } from "./components/BeastsView";
import { ErrorReportModal } from "./components/ErrorReportModal";
import { HomeView } from "./components/HomeView";
import { MissionView } from "./components/MissionView";
import { SeatDetailModal } from "./components/SeatDetailModal";
import { TopBar } from "./components/TopBar";
import { VaultView } from "./components/VaultView";
import { WalletModal } from "./components/WalletModal";
import {
  DUNGEON_META,
  EMPTY_WALLET,
  INITIAL_BEASTS,
  INITIAL_GAS,
  INITIAL_OWNED_GAMES,
  INITIAL_RUNS,
  INITIAL_SEATS,
  INITIAL_STRATEGY,
  INITIAL_SURVIVING_RETURNS,
  INITIAL_WALLET,
  RISK_PROFILE_PRESETS,
  mergeStrategyConfig,
} from "./data/mockState";
import {
  checkAccountDeployed,
  classifyGasStatus,
  deployAutomationAccount,
  fetchAllHeldGameTokenIds,
  fetchDticketBalance,
  fetchHeldBeastTokenIds,
  fetchLiveGas,
  fetchStrkBalance,
  fetchSurvivorBalance,
  isAccountDeployed,
  redeemDtickets,
  resolveLootSurvivorGameAccount,
  returnGameNfts,
  scanOwnedGameNfts,
  sendStrkTip,
  sweepAllBeasts,
  sweepSurvivorTokens,
  verifyDestinationAddress,
  withdrawAllAssets,
} from "./lib/starknetClient";
import {
  connectEvmAndDerive,
  connectStarknetAndCreate,
  type DiscoveredEvmWallet,
} from "./lib/walletAuth";
import { formatTimestamp, gameKey, shortGameId } from "./lib/contracts";
import {
  createErrorLogEntry,
  formatErrorReportMarkdown,
  parseError,
  sanitizeRpcHost,
  sendErrorReport,
  type ErrorLogEntry,
  type ReportContext,
} from "./lib/errors";
import {
  claimOutstandingGameBeasts,
  scanOutstandingBeastClaims,
} from "./lib/settlement";
import type {
  QueuedDticketBatch,
  QueuedMissionGame,
  RunnerWorkerCommand,
  RunnerWorkerEvent,
} from "./lib/liveRunner";
import { WakeLockController } from "./lib/wakeLock";
import {
  SITE_THEMES,
  loadSiteTheme,
  saveSiteTheme,
  type SiteTheme,
} from "./lib/theme";
import {
  clearSession,
  decryptSessionBackup,
  encryptSessionBackup,
  loadHistory,
  loadSession,
  loadStrategy,
  saveHistory,
  saveSession,
  saveStrategy,
  type PersistedHistory,
  type StoredAutomationSession,
} from "./lib/walletStorage";
import type {
  BeastRecord,
  DungeonMode,
  GasTelemetry,
  MissionType,
  ModePolicyParams,
  NavTab,
  OwnedGameToken,
  PendingClaimGame,
  RiskProfileId,
  RunRecord,
  SeatState,
  StrategyConfig,
  SurvivingRunToken,
  WalletProfile,
} from "./types/agent";

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("home");
  const [theme, setTheme] = useState<SiteTheme>(() => loadSiteTheme());
  const [useMockData, setUseMockData] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletModalBusy, setWalletModalBusy] = useState<string | null>(null);
  const [walletModalError, setWalletModalError] = useState<string | null>(null);
  const [vaultBusy, setVaultBusy] = useState<string | null>(null);
  const [scanningGames, setScanningGames] = useState(false);
  const [inspectedSeat, setInspectedSeat] = useState<SeatState | null>(null);
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    kind: "info" | "error";
    hint?: string;
    errorEntryId?: string;
    reportState?: "idle" | "sending" | "sent" | "failed";
    reportError?: string;
  } | null>(null);
  const [toastCopied, setToastCopied] = useState(false);
  const [errorLogs, setErrorLogs] = useState<ErrorLogEntry[]>([]);
  const [errorModalOpen, setErrorModalOpen] = useState(false);
  const [selectedErrorId, setSelectedErrorId] = useState<string | null>(null);

  const [runnerActive, setRunnerActive] = useState(true);
  const [mockWallet, setMockWallet] = useState<WalletProfile>(INITIAL_WALLET);
  const [storedSession, setStoredSession] = useState<StoredAutomationSession | null>(null);
  const [liveWallet, setLiveWallet] = useState<WalletProfile>(EMPTY_WALLET);
  const [liveOwnedGames, setLiveOwnedGames] = useState<OwnedGameToken[]>([]);
  const [liveAllHeldGameIds, setLiveAllHeldGameIds] = useState<string[]>([]);
  const [liveHeldBeastCount, setLiveHeldBeastCount] = useState(0);
  const [chainHydrated, setChainHydrated] = useState(false);
  const [historyHydrated, setHistoryHydrated] = useState(false);
  const [gasLoaded, setGasLoaded] = useState(false);
  const [pendingClaims, setPendingClaims] = useState<PendingClaimGame[]>([]);
  const [scanningClaims, setScanningClaims] = useState(false);
  const [claimingStatus, setClaimingStatus] = useState<string | null>(null);
  const [liveSeats, setLiveSeats] = useState<SeatState[]>([]);
  const [liveRuns, setLiveRuns] = useState<RunRecord[]>([]);
  const [liveBeasts, setLiveBeasts] = useState<BeastRecord[]>([]);
  const [liveSurvivingReturns, setLiveSurvivingReturns] = useState<SurvivingRunToken[]>([]);
  const [liveFinishedGameIds, setLiveFinishedGameIds] = useState<string[]>([]);
  const [liveRunnerRunning, setLiveRunnerRunning] = useState(false);
  const [liveRunnerPaused, setLiveRunnerPaused] = useState(false);
  const [liveStatusLine, setLiveStatusLine] = useState<string | null>(null);
  const [mintingDticketsCount, setMintingDticketsCount] = useState(0);
  const [workerQueuedRawIds, setWorkerQueuedRawIds] = useState<string[]>([]);
  const [workerPendingDtickets, setWorkerPendingDtickets] = useState(0);
  const [queuedDtickets, setQueuedDtickets] = useState<{
    count: number;
    missionOverride?: MissionType;
    targetLevelOverride?: number;
  }>({ count: 0 });
  const [liveSessionStats, setLiveSessionStats] = useState({
    scheduledTotal: 0,
    completed: 0,
    returned: 0,
    died: 0,
    completedSpentStrk: 0,
    beastsCaptured: 0,
  });
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const wakeLockRef = useRef<WakeLockController | null>(null);
  const sessionRef = useRef<StoredAutomationSession | null>(null);
  const rpcRef = useRef<string>(INITIAL_STRATEGY.customRpcUrl);
  const claimsScanSeqRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastSeqRef = useRef(0);
  const latestFatalErrorIdRef = useRef<string | null>(null);
  const autoSelectMintedRef = useRef<
    Map<string, { mission: MissionType; targetLevel: number }>
  >(new Map());

  const [gas, setGas] = useState<GasTelemetry>(INITIAL_GAS);
  const [strategy, setStrategy] = useState<StrategyConfig>(INITIAL_STRATEGY);
  const [strategyHydrated, setStrategyHydrated] = useState(false);
  const [mockSeats, setMockSeats] = useState<SeatState[]>(INITIAL_SEATS);
  const [mockOwnedGames, setMockOwnedGames] = useState<OwnedGameToken[]>(INITIAL_OWNED_GAMES);
  const [mockSurvivingReturns, setMockSurvivingReturns] =
    useState<SurvivingRunToken[]>(INITIAL_SURVIVING_RETURNS);
  const [mockBeasts, setMockBeasts] = useState<BeastRecord[]>(INITIAL_BEASTS);
  const [mockRuns, setMockRuns] = useState<RunRecord[]>(INITIAL_RUNS);

  const visibleLiveOwnedGames = useMemo(() => {
    if (liveFinishedGameIds.length === 0) return liveOwnedGames;
    const finishedSet = new Set(liveFinishedGameIds);
    return liveOwnedGames.filter((g) => !g.rawId || !finishedSet.has(g.rawId));
  }, [liveOwnedGames, liveFinishedGameIds]);

  const wallet = useMockData ? mockWallet : liveWallet;
  const seats = useMockData ? mockSeats : liveSeats;
  const ownedGames = useMockData ? mockOwnedGames : visibleLiveOwnedGames;
  const survivingReturns = useMockData ? mockSurvivingReturns : liveSurvivingReturns;
  const beasts = useMockData ? mockBeasts : liveBeasts;
  const runs = useMockData ? mockRuns : liveRuns;
  const heldBeastsCount = useMockData
    ? mockBeasts.filter((b) => b.status === "held").length
    : liveHeldBeastCount;
  const totalHeldGamesCount = useMockData
    ? mockOwnedGames.length
    : liveAllHeldGameIds.length;

  function extractErrorMessage(err: unknown, fallback: string): string {
    return parseError(err, "App", fallback).summary;
  }

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
    setToastCopied(false);
  }, []);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastSeqRef.current += 1;
    const id = toastSeqRef.current;
    setToastCopied(false);
    setToast({ id, message: msg, kind: "info" });
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
      toastTimerRef.current = null;
    }, 3600);
  }, []);

  const showErrorToast = useCallback(
    (entry: ErrorLogEntry, prefix?: string) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      toastSeqRef.current += 1;
      const id = toastSeqRef.current;
      setToastCopied(false);
      setToast({
        id,
        message: prefix ? `${prefix}: ${entry.summary}` : entry.summary,
        kind: "error",
        hint: entry.hint,
        errorEntryId: entry.id,
        reportState: "idle",
      });
      toastTimerRef.current = setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
        toastTimerRef.current = null;
      }, 12_000);
    },
    []
  );

  const appendErrorEntry = useCallback(
    (
      entry: ErrorLogEntry,
      opts?: { showToast?: boolean; toastPrefix?: string }
    ) => {
      setErrorLogs((prev) => [entry, ...prev].slice(0, 50));
      setSelectedErrorId((prev) => prev ?? entry.id);
      if (entry.fatal) {
        latestFatalErrorIdRef.current = entry.id;
      }
      if (opts?.showToast !== false) {
        showErrorToast(entry, opts?.toastPrefix);
      }
    },
    [showErrorToast]
  );

  const recordError = useCallback(
    (
      action: string,
      err: unknown,
      opts?: { fallback?: string; showToast?: boolean; toastPrefix?: string }
    ): ErrorLogEntry => {
      const entry = createErrorLogEntry(action, err, opts?.fallback);
      appendErrorEntry(entry, {
        showToast: opts?.showToast,
        toastPrefix: opts?.toastPrefix,
      });
      return entry;
    },
    [appendErrorEntry]
  );

  const reportContext = useMemo<ReportContext>(() => {
    const activeDungeons = [
      ...new Set([
        ...seats.map((s) => s.dungeon),
        ...ownedGames.filter((g) => g.selected).map((g) => g.dungeon),
      ]),
    ];
    return {
      appVersion:
        typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.1.0",
      activeTab,
      rpcHost: sanitizeRpcHost(strategy.customRpcUrl),
      mission: strategy.mission,
      dungeon: activeDungeons.length > 0 ? activeDungeons.join(", ") : "none",
      parallelSeats: strategy.parallelSeats,
      walletConnected: wallet.connected,
      burnerDeployed: wallet.burnerDeployed,
      strkBalance: wallet.strkBalance,
      dticketBalance: wallet.dticketBalance,
      heldGamesCount: totalHeldGamesCount,
      heldBeastsCount,
      runnerRunning: !useMockData && liveRunnerRunning,
      useMockData,
    };
  }, [
    activeTab,
    seats,
    ownedGames,
    strategy.customRpcUrl,
    strategy.mission,
    strategy.parallelSeats,
    wallet.connected,
    wallet.burnerDeployed,
    wallet.strkBalance,
    wallet.dticketBalance,
    totalHeldGamesCount,
    heldBeastsCount,
    useMockData,
    liveRunnerRunning,
  ]);

  const handleToastReportBug = useCallback(async () => {
    if (
      !toast ||
      toast.kind !== "error" ||
      toast.reportState === "sending" ||
      toast.reportState === "sent"
    ) {
      return;
    }
    const toastId = toast.id;
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast((prev) =>
      prev?.id === toastId
        ? { ...prev, reportState: "sending", reportError: undefined }
        : prev
    );

    const targetEntry =
      (toast.errorEntryId
        ? errorLogs.find((e) => e.id === toast.errorEntryId)
        : null) ??
      errorLogs[0] ??
      createErrorLogEntry("Reported Error", toast.message);

    const res = await sendErrorReport(targetEntry, reportContext);
    if (res.ok) {
      setToast((prev) =>
        prev?.id === toastId
          ? { ...prev, reportState: "sent", reportError: undefined }
          : prev
      );
      toastTimerRef.current = setTimeout(() => {
        setToast((prev) => (prev?.id === toastId ? null : prev));
        toastTimerRef.current = null;
      }, 3200);
      return;
    }

    setToast((prev) =>
      prev?.id === toastId
        ? {
            ...prev,
            reportState: "failed",
            reportError: res.error || "Could not send automatically.",
          }
        : prev
    );
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => (prev?.id === toastId ? null : prev));
      toastTimerRef.current = null;
    }, 15_000);
  }, [toast, errorLogs, reportContext]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onWindowError = (event: ErrorEvent) => {
      const entry = createErrorLogEntry(
        "App Crash",
        event.error ?? event.message,
        "Unexpected runtime error"
      );
      appendErrorEntry(entry, { showToast: false });
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const entry = createErrorLogEntry(
        "Unhandled Promise",
        event.reason,
        "Unexpected async error"
      );
      appendErrorEntry(entry, { showToast: false });
    };
    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, [appendErrorEntry]);

  const handleChangeTheme = useCallback(
    (next: SiteTheme) => {
      setTheme(next);
      saveSiteTheme(next);
      const label = SITE_THEMES.find((t) => t.id === next)?.label ?? next;
      showToast(`Theme set to ${label}`);
    },
    [showToast]
  );

  const refreshLiveChainState = useCallback(
    async (session: StoredAutomationSession, rpcUrl: string) => {
      try {
        const allGameIdsPromise = fetchAllHeldGameTokenIds(
          rpcUrl,
          session.automationAddress
        ).catch(() => null);
        const scannedGamesPromise = allGameIdsPromise.then((ids) =>
          scanOwnedGameNfts(
            rpcUrl,
            session.automationAddress,
            ids ?? undefined
          ).catch(() => null)
        );
        const [deployed, strkRes, dticketRes, survivorRes, beastIds, allGameIds, scannedGames, destCheck] = await Promise.all([
          checkAccountDeployed(rpcUrl, session.automationAddress).catch(() => null),
          fetchStrkBalance(rpcUrl, session.automationAddress).catch(() => null),
          fetchDticketBalance(rpcUrl, session.automationAddress).catch(() => null),
          fetchSurvivorBalance(rpcUrl, session.automationAddress).catch(() => null),
          fetchHeldBeastTokenIds(rpcUrl, session.automationAddress).catch(() => null),
          allGameIdsPromise,
          scannedGamesPromise,
          session.destinationAddress
            ? verifyDestinationAddress(
                rpcUrl,
                session.destinationAddress,
                session.signerType === "evm" ? session.signerAddress : undefined
              ).catch(() => ({
                normalized: session.destinationAddress,
                status: session.destinationStatus,
              }))
            : session.signerType === "evm"
              ? resolveLootSurvivorGameAccount(rpcUrl, session.signerAddress)
                  .then((resolved) =>
                    resolved
                      ? { normalized: resolved.address, status: resolved.status }
                      : { normalized: "", status: "empty" as const }
                  )
                  .catch(() => ({ normalized: "", status: "empty" as const }))
              : Promise.resolve({ normalized: "", status: "empty" as const }),
        ]);

        if (beastIds !== null) {
          setLiveHeldBeastCount(beastIds.length);
        }
        if (allGameIds !== null) {
          setLiveAllHeldGameIds(allGameIds);
        }
        if (scannedGames !== null) {
          setLiveOwnedGames((prev) => {
            const prevMap = new Map(prev.map((g) => [g.rawId ?? String(g.tokenId), g]));
            return scannedGames.map((g) => {
              const key = g.rawId ?? String(g.tokenId);
              const old = prevMap.get(key);
              if (!old && g.rawId && autoSelectMintedRef.current.has(g.rawId)) {
                const mintedMeta = autoSelectMintedRef.current.get(g.rawId)!;
                autoSelectMintedRef.current.delete(g.rawId);
                return {
                  ...g,
                  selected: true,
                  missionOverride: mintedMeta.mission,
                  targetLevelOverride:
                    mintedMeta.mission === "level_grind" ? mintedMeta.targetLevel : undefined,
                };
              }
              return {
                ...g,
                selected: old?.selected ?? false,
                missionOverride: old?.missionOverride,
                targetLevelOverride: old?.targetLevelOverride,
              };
            });
          });
        }

        const nextDest = destCheck.normalized ?? session.destinationAddress;
        const nextStatus = destCheck.status;
        setLiveWallet((prev) => {
          const sameAccount =
            prev.burnerAddress.toLowerCase() ===
            session.automationAddress.toLowerCase();
          const nextDeployed =
            sameAccount && prev.burnerDeployed
              ? true
              : deployed !== null
                ? deployed
                : sameAccount
                  ? prev.burnerDeployed
                  : false;
          return {
            ...prev,
            connected: true,
            signerType: session.signerType,
            signerProvider: session.signerProvider,
            signerAddress: session.signerAddress,
            destinationAddress: nextDest,
            destinationStatus: nextStatus,
            burnerAddress: session.automationAddress,
            burnerDeployed: nextDeployed,
            strkBalance:
              strkRes !== null ? strkRes.strk : sameAccount ? prev.strkBalance : 0,
            dticketBalance:
              dticketRes !== null
                ? dticketRes.tokens
                : sameAccount
                  ? prev.dticketBalance
                  : 0,
            survivorBalance:
              survivorRes !== null
                ? survivorRes.tokens
                : sameAccount
                  ? prev.survivorBalance
                  : 0,
          };
        });

        if (nextStatus !== session.destinationStatus || nextDest !== session.destinationAddress) {
          const updated: StoredAutomationSession = {
            ...session,
            destinationAddress: nextDest,
            destinationStatus: nextStatus,
          };
          setStoredSession(updated);
          saveSession(updated).catch(() => undefined);
        }
      } finally {
        setChainHydrated(true);
      }
    },
    []
  );

  useEffect(() => {
    sessionRef.current = storedSession;
    rpcRef.current = strategy.customRpcUrl;
  }, [storedSession, strategy.customRpcUrl]);

  const runClaimsScan = useCallback(
    async (session: StoredAutomationSession, rpcUrl: string, silent = false) => {
      const seq = ++claimsScanSeqRef.current;
      setScanningClaims(true);
      try {
        const found = await scanOutstandingBeastClaims(
          rpcUrl,
          session.automationAddress,
          session.destinationAddress,
          silent ? undefined : (msg) => setClaimingStatus(msg),
          { silent }
        );
        if (claimsScanSeqRef.current !== seq) return;
        setPendingClaims(found);
        const total = found.reduce((s, g) => s + g.claimableBeasts.length, 0);
        if (total > 0) {
          showToast(
            `Found ${total} unclaimed beast${total > 1 ? "s" : ""} across ${found.length} ended run${found.length > 1 ? "s" : ""} - claim in Beasts tab`
          );
        } else if (!silent) {
          showToast("No unclaimed beasts found in ended games.");
        }
      } catch (err) {
        recordError("Scan Unclaimed Beasts", err, {
          fallback: "Failed to scan unclaimed beasts.",
          showToast: !silent,
        });
      } finally {
        if (claimsScanSeqRef.current === seq) {
          setScanningClaims(false);
          if (!silent) setClaimingStatus(null);
        }
      }
    },
    [showToast, recordError]
  );

  // Restore persisted strategy & IndexedDB session on mount
  useEffect(() => {
    let active = true;
    Promise.all([
      loadStrategy().catch(() => null),
      loadSession().catch(() => null),
    ])
      .then(([saved, session]) => {
        if (!active) return;
        const mergedStrategy = saved
          ? mergeStrategyConfig(saved)
          : INITIAL_STRATEGY;
        if (saved) setStrategy(mergedStrategy);
        setStrategyHydrated(true);

        if (!session) {
          setChainHydrated(true);
          setHistoryHydrated(true);
          return;
        }
        setChainHydrated(false);
        setHistoryHydrated(false);
        setStoredSession(session);
        setUseMockData(false);
        setLiveWallet({
          connected: true,
          signerType: session.signerType,
          signerProvider: session.signerProvider,
          signerAddress: session.signerAddress,
          destinationAddress: session.destinationAddress,
          destinationStatus: session.destinationStatus,
          burnerAddress: session.automationAddress,
          burnerDeployed: false,
          strkBalance: 0,
          dticketBalance: 0,
          survivorBalance: 0,
          wakeLockEnabled: false,
          backupExported: false,
        });
        loadHistory(session.automationAddress)
          .then((hist) => {
            if (!active || !hist) return;
            setLiveRuns(hist.runs ?? []);
            setLiveBeasts(hist.beasts ?? []);
            setLiveFinishedGameIds(hist.finishedGameIds ?? []);
            setLiveSurvivingReturns(hist.survivingReturns ?? []);
          })
          .catch(() => undefined)
          .finally(() => {
            if (active) setHistoryHydrated(true);
          });
        void refreshLiveChainState(session, mergedStrategy.customRpcUrl).then(
          () => {
            if (active) {
              void runClaimsScan(session, mergedStrategy.customRpcUrl, true);
            }
          }
        );
      })
      .catch(() => {
        if (active) {
          setStrategyHydrated(true);
          setChainHydrated(true);
          setHistoryHydrated(true);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshLiveChainState, runClaimsScan]);

  // Persist strategy edits cleanly after initial load
  useEffect(() => {
    if (!strategyHydrated) return;
    saveStrategy(strategy).catch(() => undefined);
    if (liveRunnerRunning && workerRef.current) {
      const cmd: RunnerWorkerCommand = { type: "updateStrategy", strategy };
      workerRef.current.postMessage(cmd);
    }
  }, [strategy, strategyHydrated, liveRunnerRunning]);

  // Persist live history in IndexedDB whenever runs/beasts/finished/surviving change
  useEffect(() => {
    const addr = storedSession?.automationAddress;
    if (!addr) return;
    const payload: PersistedHistory = {
      runs: liveRuns,
      beasts: liveBeasts,
      finishedGameIds: liveFinishedGameIds,
      survivingReturns: liveSurvivingReturns,
    };
    saveHistory(addr, payload).catch(() => undefined);
  }, [
    storedSession?.automationAddress,
    liveRuns,
    liveBeasts,
    liveFinishedGameIds,
    liveSurvivingReturns,
  ]);

  // Keep Screen Wake Lock active while live runner is running unpaused
  useEffect(() => {
    const ctrl = new WakeLockController((active) => {
      setWakeLockActive(active);
      setLiveWallet((w) => ({ ...w, wakeLockEnabled: active }));
    });
    wakeLockRef.current = ctrl;
    return () => {
      ctrl.destroy();
      wakeLockRef.current = null;
    };
  }, []);

  useEffect(() => {
    const shouldLock = !useMockData && liveRunnerRunning && !liveRunnerPaused;
    void wakeLockRef.current?.setWanted(shouldLock);
  }, [useMockData, liveRunnerRunning, liveRunnerPaused]);

  // Spin up Web Worker for live parallel gameplay
  useEffect(() => {
    const worker = new Worker(
      new URL("./workers/runner.worker.ts", import.meta.url),
      { type: "module" }
    );
    workerRef.current = worker;

    worker.onmessage = (ev: MessageEvent<RunnerWorkerEvent>) => {
      const msg = ev.data;
      switch (msg.type) {
        case "seats":
          setLiveSeats(msg.seats);
          break;
        case "queueState":
          setWorkerQueuedRawIds(msg.queuedRawIds);
          setWorkerPendingDtickets(msg.pendingDticketsCount);
          break;
        case "status":
          setLiveStatusLine(msg.text);
          break;
        case "gas":
          setGas(msg.gas);
          break;
        case "beastCaptured":
          setLiveBeasts((prev) => [...msg.beasts, ...prev]);
          setLiveSessionStats((prev) => ({
            ...prev,
            beastsCaptured: prev.beastsCaptured + msg.beasts.length,
          }));
          showToast(
            `Captured ${msg.beasts.length} beast${msg.beasts.length > 1 ? "s" : ""}!`
          );
          break;
        case "beastsSwept":
          setLiveBeasts((prev) =>
            prev.map((b) => (b.status === "held" ? { ...b, status: "swept" } : b))
          );
          if (msg.survivorSent && msg.survivorSent > 0) {
            setLiveWallet((w) => ({ ...w, survivorBalance: 0 }));
          }
          showToast(
            msg.survivorSent && msg.survivorSent > 0
              ? `Auto-swept ${msg.count} beasts & ${msg.survivorSent.toFixed(2)} SURVIVOR to your Loot Survivor account`
              : `Auto-swept ${msg.count} beasts to your Loot Survivor account`
          );
          break;
        case "dticketsRedeemed":
          setLiveWallet((w) => ({
            ...w,
            dticketBalance: Math.max(0, +(w.dticketBalance - msg.count).toFixed(4)),
          }));
          if (msg.rawIds.length > 0) {
            const mintedTarget =
              msg.mission === "level_grind" ? msg.targetLevel : undefined;
            for (const rawId of msg.rawIds) {
              autoSelectMintedRef.current.set(rawId, {
                mission: msg.mission,
                targetLevel: msg.targetLevel,
              });
            }
            setLiveOwnedGames((prev) => {
              const existingMap = new Map(
                prev.filter((g) => g.rawId).map((g) => [g.rawId!, g])
              );
              const updated = prev.map((g) => {
                if (!g.rawId || !msg.rawIds.includes(g.rawId)) return g;
                autoSelectMintedRef.current.delete(g.rawId);
                return {
                  ...g,
                  selected: true,
                  missionOverride: msg.mission,
                  targetLevelOverride: mintedTarget,
                };
              });
              const missing: OwnedGameToken[] = msg.rawIds
                .filter((rawId) => !existingMap.has(rawId))
                .map((rawId) => {
                  autoSelectMintedRef.current.delete(rawId);
                  return {
                    tokenId: shortGameId(rawId),
                    rawId,
                    dungeon: "beastMode",
                    currentLevel: 1,
                    moves: 0,
                    selected: true,
                    missionOverride: msg.mission,
                    targetLevelOverride: mintedTarget,
                    previewGear: ["40 Starting Gold", "12 Rolled Stats"],
                    estimatedValueNote: "Beast Mode",
                  };
                });
              return missing.length > 0 ? [...missing, ...updated] : updated;
            });
          }
          showToast(
            `Minted ${msg.count} Beast Mode game${msg.count > 1 ? "s" : ""} - waiting ~25s for Starknet stat-roll finality`
          );
          break;
        case "dticketsReady":
          setMintingDticketsCount((prev) => Math.max(0, prev - msg.count));
          break;
        case "runComplete":
          setLiveSeats((prev) => prev.filter((s) => s.rawId !== msg.finishedRawId));
          setLiveRuns((prev) => [
            msg.run,
            ...prev.filter((r) =>
              r.rawId && msg.run.rawId ? r.rawId !== msg.run.rawId : r.id !== msg.run.id
            ),
          ]);
          setLiveFinishedGameIds((prev) =>
            prev.includes(msg.finishedRawId) ? prev : [...prev, msg.finishedRawId]
          );
          setLiveSessionStats((prev) => ({
            ...prev,
            completed: prev.completed + 1,
            returned: prev.returned + (msg.run.outcome === "returned" ? 1 : 0),
            died: prev.died + (msg.run.outcome === "died" ? 1 : 0),
            completedSpentStrk: prev.completedSpentStrk + msg.run.totalStrk,
          }));
          break;
        case "survivingReady":
          setLiveSurvivingReturns((prev) => [
            msg.token,
            ...prev.filter((r) =>
              r.rawId && msg.token.rawId
                ? r.rawId !== msg.token.rawId
                : r.gameId !== msg.token.gameId
            ),
          ]);
          showToast(`Game #${msg.token.gameId} reached target Lv. ${msg.token.level}`);
          break;
        case "survivingReturned":
          setLiveSurvivingReturns((prev) =>
            prev.filter((r) =>
              r.rawId ? r.rawId !== msg.rawId : r.gameId !== msg.gameId
            )
          );
          setLiveSeats((prev) =>
            prev.filter((s) =>
              s.rawId ? s.rawId !== msg.rawId : s.gameId !== msg.gameId
            )
          );
          if (msg.batchSize === undefined || msg.batchSize > 0) {
            showToast(
              msg.batchSize && msg.batchSize > 1
                ? `Returned ${msg.batchSize} surviving games in 1 tx to your Loot Survivor account`
                : `Returned surviving Game #${msg.gameId} to your Loot Survivor account`
            );
          }
          break;
        case "balanceRefresh":
          if (sessionRef.current) {
            void refreshLiveChainState(sessionRef.current, rpcRef.current);
          }
          break;
        case "error": {
          const entry: ErrorLogEntry = {
            id: `err-w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            action: msg.action,
            summary: msg.summary,
            hint: msg.hint,
            contract: msg.contract,
            entrypoint: msg.entrypoint,
            rpcCode: msg.rpcCode,
            fingerprint: msg.fingerprint,
            raw: msg.raw,
            fatal: msg.fatal,
          };
          setSelectedErrorId(entry.id);
          appendErrorEntry(entry, {
            showToast: Boolean(msg.fatal || msg.action === "DTICKET Mint"),
            toastPrefix: msg.action,
          });
          break;
        }
        case "stopped": {
          setLiveRunnerRunning(false);
          setLiveRunnerPaused(false);
          setMintingDticketsCount(0);
          setWorkerQueuedRawIds([]);
          setWorkerPendingDtickets(0);
          autoSelectMintedRef.current.clear();
          setLiveStatusLine(msg.reason);
          const isErrorStop = /^(DTICKET mint failed:|Runner error:)/i.test(
            msg.reason
          );
          if (isErrorStop) {
            if (!latestFatalErrorIdRef.current) {
              recordError("Live Runner", msg.reason, { showToast: true });
            }
            latestFatalErrorIdRef.current = null;
          } else {
            showToast(msg.reason);
          }
          if (sessionRef.current) {
            void refreshLiveChainState(sessionRef.current, rpcRef.current);
          }
          break;
        }
      }
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [refreshLiveChainState, showToast, appendErrorEntry, recordError]);

  // Live Starknet gas polling when Mock Data is OFF
  useEffect(() => {
    if (useMockData) return;
    let active = true;
    setGasLoaded(false);
    const poll = () => {
      fetchLiveGas(strategy.customRpcUrl, strategy.maxL2Gfri, strategy.maxL1DataGfri)
        .then((g) => {
          if (active) {
            setGas(g);
            setGasLoaded(true);
          }
        })
        .catch(() => undefined);
    };
    poll();
    const timer = setInterval(poll, 25_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [useMockData, strategy.customRpcUrl, strategy.maxL2Gfri, strategy.maxL1DataGfri]);

  // Subtle live preview simulation tick when mock data & runnerActive are enabled
  useEffect(() => {
    if (!useMockData || !runnerActive) return;
    const timer = setInterval(() => {
      setGas((prev) => {
        const nextL2 = Math.max(
          12,
          Math.min(34, +(prev.l2Gfri + (Math.random() - 0.5) * 1.4).toFixed(1))
        );
        const nextL1 = Math.max(
          18,
          Math.min(44, +(prev.l1DataGfri + (Math.random() - 0.5) * 1.8).toFixed(1))
        );
        return {
          ...prev,
          l2Gfri: nextL2,
          l1DataGfri: nextL1,
          status: classifyGasStatus(
            nextL2,
            nextL1,
            strategy.maxL2Gfri,
            strategy.maxL1DataGfri
          ),
        };
      });

      setMockSeats((prev) =>
        prev.map((seat) => {
          if (seat.status === "target_reached" || seat.status === "paused") return seat;
          if (Math.random() > 0.45) return seat;

          const nextMoves = seat.moves + 1;
          const nextStrk = +(seat.strkSpent + 0.01).toFixed(2);
          const nextXp = seat.xp + 7;
          let nextLevel = seat.level;
          let nextLevelXp = seat.nextLevelXp;
          let nextStatus: SeatState["status"] = seat.status;
          let nextAction = seat.lastAction;

          if (nextXp >= nextLevelXp) {
            nextLevel += 1;
            nextLevelXp = (nextLevel + 1) * (nextLevel + 1);
            nextAction = "Level Up (+DEX/+VIT)";
          }

          if (
            seat.mission === "level_grind" &&
            seat.targetLevel &&
            nextLevel >= seat.targetLevel
          ) {
            nextStatus = "target_reached";
            nextAction = `Target Lv. ${seat.targetLevel} Reached`;
          }

          return {
            ...seat,
            moves: nextMoves,
            strkSpent: nextStrk,
            xp: nextXp,
            level: nextLevel,
            nextLevelXp,
            status: nextStatus,
            lastAction: nextAction,
          };
        })
      );
    }, 3500);

    return () => clearInterval(timer);
  }, [useMockData, runnerActive, strategy.maxL2Gfri]);

  const activeSeatsCount = seats.filter(
    (s) => s.status === "active" || s.status === "combat"
  ).length;

  const handleToggleMockData = () => {
    setUseMockData((prev) => {
      const next = !prev;
      setInspectedSeat(null);
      setQueuedDtickets({ count: 0 });
      setMintingDticketsCount(0);
      setWorkerQueuedRawIds([]);
      setWorkerPendingDtickets(0);
      autoSelectMintedRef.current.clear();
      showToast(
        next
          ? "Mock Data enabled: showing simulated runs, seats, and beasts"
          : storedSession
            ? "Live mode enabled: showing your connected Starknet automation wallet"
            : "Mock Data disabled: connect a wallet to spin up your automation address"
      );
      return next;
    });
  };

  const applyNewSession = async (
    session: StoredAutomationSession,
    welcomeMsg: string,
    precheckedDeployed?: boolean
  ) => {
    setChainHydrated(false);
    setHistoryHydrated(false);
    await saveSession(session);
    setStoredSession(session);
    setUseMockData(false);
    setLiveWallet({
      connected: true,
      signerType: session.signerType,
      signerProvider: session.signerProvider,
      signerAddress: session.signerAddress,
      destinationAddress: session.destinationAddress,
      destinationStatus: session.destinationStatus,
      burnerAddress: session.automationAddress,
      burnerDeployed: precheckedDeployed ?? false,
      strkBalance: 0,
      dticketBalance: 0,
      survivorBalance: 0,
      wakeLockEnabled: false,
      backupExported: false,
    });
    setWalletModalOpen(false);
    if (precheckedDeployed === false) {
      setActiveTab("vault");
    }
    showToast(welcomeMsg);
    const hist = await loadHistory(session.automationAddress).catch(() => null);
    setLiveRuns(hist?.runs ?? []);
    setLiveBeasts(hist?.beasts ?? []);
    setLiveFinishedGameIds(hist?.finishedGameIds ?? []);
    setLiveSurvivingReturns(hist?.survivingReturns ?? []);
    setHistoryHydrated(true);
    await refreshLiveChainState(session, strategy.customRpcUrl);
    void runClaimsScan(session, strategy.customRpcUrl, true);
  };

  const handleConnectEvm = async (picked: DiscoveredEvmWallet) => {
    setWalletModalError(null);
    setWalletModalBusy("Waiting for wallet connection & signature...");
    try {
      const derived = await connectEvmAndDerive(picked.provider, picked.name);
      setWalletModalBusy("Resolving your Loot Survivor Game Account...");
      const [resolved, deployed] = await Promise.all([
        resolveLootSurvivorGameAccount(strategy.customRpcUrl, derived.signerAddress),
        isAccountDeployed(strategy.customRpcUrl, derived.automationAddress).catch(() => false),
      ]);
      const session: StoredAutomationSession = {
        ...derived,
        destinationAddress: resolved?.address ?? "",
        destinationStatus: resolved?.status ?? "empty",
      };
      await applyNewSession(
        session,
        resolved
          ? "Connected EVM wallet & auto-verified your Loot Survivor Game Account"
          : "Connected EVM wallet & derived automation address (verify destination on Wallet tab)",
        deployed
      );
    } catch (err) {
      setWalletModalError(extractErrorMessage(err, "Failed to connect EVM wallet."));
    } finally {
      setWalletModalBusy(null);
    }
  };

  const handleConnectStarknet = async (walletId: "argentX" | "braavos") => {
    setWalletModalError(null);
    setWalletModalBusy("Connecting Starknet wallet...");
    try {
      const created = await connectStarknetAndCreate(walletId);
      const [verified, deployed] = await Promise.all([
        verifyDestinationAddress(strategy.customRpcUrl, created.destinationAddress),
        isAccountDeployed(strategy.customRpcUrl, created.automationAddress).catch(() => false),
      ]);
      const session: StoredAutomationSession = {
        ...created,
        destinationAddress: verified.normalized ?? created.destinationAddress,
        destinationStatus: verified.status,
      };
      await applyNewSession(
        session,
        `Connected ${created.signerProvider} & created automation wallet`,
        deployed
      );
    } catch (err) {
      setWalletModalError(
        extractErrorMessage(err, "Failed to connect Starknet wallet.")
      );
    } finally {
      setWalletModalBusy(null);
    }
  };

  const handleImportBackup = async (jsonText: string, passphrase: string) => {
    setWalletModalError(null);
    setWalletModalBusy("Decrypting backup...");
    try {
      const session = await decryptSessionBackup(jsonText, passphrase);
      const deployed = await isAccountDeployed(
        strategy.customRpcUrl,
        session.automationAddress
      ).catch(() => false);
      await applyNewSession(
        session,
        "Restored automation wallet from encrypted backup",
        deployed
      );
    } catch (err) {
      setWalletModalError(err instanceof Error ? err.message : "Failed to restore backup.");
    } finally {
      setWalletModalBusy(null);
    }
  };

  const handleDisconnect = () => {
    if (useMockData) {
      setMockWallet((w) => ({ ...w, connected: false }));
      showToast("Disconnected mock wallet session");
      return;
    }
    if (liveRunnerRunning && workerRef.current) {
      workerRef.current.postMessage({ type: "stop" } satisfies RunnerWorkerCommand);
    }
    setLiveRunnerRunning(false);
    setLiveRunnerPaused(false);
    setLiveSeats([]);
    setLiveRuns([]);
    setLiveBeasts([]);
    setLiveSurvivingReturns([]);
    setLiveFinishedGameIds([]);
    clearSession().catch(() => undefined);
    setStoredSession(null);
    setLiveWallet(EMPTY_WALLET);
    setLiveOwnedGames([]);
    setLiveAllHeldGameIds([]);
    setLiveHeldBeastCount(0);
    setPendingClaims([]);
    setQueuedDtickets({ count: 0 });
    setMintingDticketsCount(0);
    setWorkerQueuedRawIds([]);
    setWorkerPendingDtickets(0);
    autoSelectMintedRef.current.clear();
    setChainHydrated(false);
    setHistoryHydrated(true);
    showToast("Disconnected & cleared browser automation session");
  };

  const handleDeployWallet = async () => {
    if (useMockData) {
      setMockWallet((w) => ({ ...w, burnerDeployed: true }));
      showToast("Preview: Deployed mock automation wallet");
      return;
    }
    if (!storedSession) return;
    setVaultBusy("deploy");
    try {
      const txHash = await deployAutomationAccount(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.publicKey,
        storedSession.automationAddress
      );
      showToast(
        txHash === "already-deployed"
          ? "Automation wallet is already deployed on Mainnet"
          : `Deployed automation wallet (tx ${txHash.slice(0, 10)}...)`
      );
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
    } catch (err) {
      recordError("Deploy Wallet", err, { fallback: "Deploy failed." });
    } finally {
      setVaultBusy(null);
    }
  };

  const handleRefreshOnChain = async () => {
    if (useMockData) {
      showToast("Preview: Refreshed mock balances");
      return;
    }
    if (!storedSession) return;
    setVaultBusy("refresh");
    try {
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
      void runClaimsScan(storedSession, strategy.customRpcUrl, true);
      showToast("Refreshed Mainnet STRK, beasts & owned games");
    } catch (err) {
      recordError("Refresh Chain State", err, { fallback: "Refresh failed." });
    } finally {
      setVaultBusy(null);
    }
  };

  const handleRescanGames = async () => {
    if (useMockData) {
      showToast("Preview: Scanned mock owned games");
      return;
    }
    if (!storedSession) {
      showToast("Connect a wallet first to scan owned games.");
      return;
    }
    setScanningGames(true);
    try {
      const games = await scanOwnedGameNfts(strategy.customRpcUrl, storedSession.automationAddress);
      setLiveOwnedGames((prev) => {
        const prevMap = new Map(prev.map((g) => [g.rawId ?? String(g.tokenId), g]));
        return games.map((g) => {
          const key = g.rawId ?? String(g.tokenId);
          const old = prevMap.get(key);
          if (!old && g.rawId && autoSelectMintedRef.current.has(g.rawId)) {
            const mintedMeta = autoSelectMintedRef.current.get(g.rawId)!;
            autoSelectMintedRef.current.delete(g.rawId);
            return {
              ...g,
              selected: true,
              missionOverride: mintedMeta.mission,
              targetLevelOverride:
                mintedMeta.mission === "level_grind" ? mintedMeta.targetLevel : undefined,
            };
          }
          return {
            ...g,
            selected: old?.selected ?? false,
            missionOverride: old?.missionOverride,
            targetLevelOverride: old?.targetLevelOverride,
          };
        });
      });
      showToast(`Found ${games.length} unplayed game NFTs in automation wallet`);
    } catch (err) {
      recordError("Scan Owned Games", err, { fallback: "Game scan failed." });
    } finally {
      setScanningGames(false);
    }
  };

  const handleUpdateDestination = async (rawAddr: string) => {
    if (useMockData) {
      setMockWallet((w) => ({
        ...w,
        destinationAddress: rawAddr,
        destinationStatus: rawAddr.trim() ? "deployed_manual" : "empty",
      }));
      showToast("Preview: Updated mock destination address");
      return;
    }
    if (!storedSession) return;
    setVaultBusy("verify_dest");
    try {
      const res = await verifyDestinationAddress(
        strategy.customRpcUrl,
        rawAddr,
        storedSession.signerType === "evm" ? storedSession.signerAddress : undefined
      );
      const updated: StoredAutomationSession = {
        ...storedSession,
        destinationAddress: res.normalized ?? rawAddr.trim(),
        destinationStatus: res.status,
      };
      setStoredSession(updated);
      await saveSession(updated);
      setLiveWallet((w) => ({
        ...w,
        destinationAddress: updated.destinationAddress,
        destinationStatus: updated.destinationStatus,
      }));
      showToast(
        res.status === "registry_verified"
          ? "Verified as your Loot Survivor Game Account"
          : res.status === "deployed_manual"
            ? "Verified: deployed Starknet account"
            : "Address is invalid or undeployed on Mainnet"
      );
    } finally {
      setVaultBusy(null);
    }
  };

  const applyClaimResult = useCallback(
    (
      game: PendingClaimGame,
      res: Awaited<ReturnType<typeof claimOutstandingGameBeasts>>
    ) => {
      if (res.claimedBeasts.length > 0) {
        setLiveBeasts((prev) => {
          const seen = new Set(prev.map((b) => b.id));
          const fresh = res.claimedBeasts.filter((b) => !seen.has(b.id));
          return [...fresh, ...prev];
        });
        setLiveRuns((prev) =>
          prev.map((r) => {
            const match = r.rawId ? r.rawId === game.rawId : r.id === game.gameId;
            if (!match) return r;
            return {
              ...r,
              claimed: r.claimed + res.claimedBeasts.length,
              unclaimedCount: undefined,
              settlementError: undefined,
              settlementStrk: +(r.settlementStrk + res.settlementStrk).toFixed(4),
              totalStrk: +(r.totalStrk + res.settlementStrk).toFixed(4),
              beasts: [...r.beasts, ...res.runBeasts],
              txHash: res.lastTxHash || r.txHash,
            };
          })
        );
      }
      setPendingClaims((prev) => prev.filter((g) => g.rawId !== game.rawId));
    },
    []
  );

  const handleScanOutstandingClaims = async () => {
    if (useMockData) {
      showToast("Preview: No unclaimed mock beasts pending");
      return;
    }
    if (!storedSession) {
      showToast("Connect a wallet first to scan for unclaimed beasts.");
      return;
    }
    await runClaimsScan(storedSession, strategy.customRpcUrl, false);
  };

  const handleClaimOutstandingGame = async (game: PendingClaimGame) => {
    if (!storedSession || useMockData) return;
    setClaimingStatus(`Preparing settlement for Game #${game.gameId}...`);
    try {
      const res = await claimOutstandingGameBeasts(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.automationAddress,
        storedSession.destinationAddress,
        game,
        (msg) => setClaimingStatus(msg)
      );
      applyClaimResult(game, res);
      if (res.claimedBeasts.length > 0) {
        showToast(
          `Claimed ${res.claimedBeasts.length} beast${res.claimedBeasts.length > 1 ? "s" : ""} from Game #${game.gameId}!`
        );
      } else {
        showToast(`Game #${game.gameId} had no remaining claimable beasts.`);
      }
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
    } catch (err) {
      recordError("Claim Beasts", err, {
        fallback: `Failed to claim beasts from #${game.gameId}.`,
        toastPrefix: `Game #${game.gameId}`,
      });
    } finally {
      setClaimingStatus(null);
    }
  };

  const handleClaimAllOutstanding = async () => {
    if (!storedSession || useMockData || pendingClaims.length === 0) return;
    let totalClaimed = 0;
    const list = [...pendingClaims];
    for (let i = 0; i < list.length; i++) {
      const game = list[i];
      setClaimingStatus(
        `Claiming Game #${game.gameId} (${i + 1}/${list.length})...`
      );
      try {
        const res = await claimOutstandingGameBeasts(
          strategy.customRpcUrl,
          storedSession.privateKey,
          storedSession.automationAddress,
          storedSession.destinationAddress,
          game,
          (msg) => setClaimingStatus(`[${i + 1}/${list.length}] ${msg}`)
        );
        applyClaimResult(game, res);
        totalClaimed += res.claimedBeasts.length;
      } catch (err) {
        recordError("Claim Beasts", err, {
          fallback: "Claim failed",
          toastPrefix: `Game #${game.gameId}`,
        });
      }
    }
    setClaimingStatus(null);
    if (totalClaimed > 0) {
      showToast(`Successfully claimed ${totalClaimed} beast${totalClaimed > 1 ? "s" : ""}!`);
    }
    await refreshLiveChainState(storedSession, strategy.customRpcUrl);
  };

  const handleSweepBeasts = async () => {
    if (useMockData) {
      if (heldBeastsCount === 0 && mockWallet.survivorBalance <= 0) return;
      const survAmt = mockWallet.survivorBalance;
      setMockBeasts((prev) =>
        prev.map((b) => (b.status === "held" ? { ...b, status: "swept" } : b))
      );
      if (survAmt > 0) {
        setMockWallet((w) => ({ ...w, survivorBalance: 0 }));
      }
      showToast(
        survAmt > 0
          ? `Preview: Swept ${heldBeastsCount} beasts & ${survAmt.toFixed(2)} SURVIVOR to destination wallet`
          : `Preview: Swept ${heldBeastsCount} beasts to destination wallet`
      );
      return;
    }
    if (!storedSession) return;
    setVaultBusy("sweep");
    try {
      const { count, survivorSent, txHash } = await sweepAllBeasts(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.automationAddress,
        storedSession.destinationAddress
      );
      showToast(
        survivorSent > 0
          ? `Swept ${count} beasts & ${survivorSent.toFixed(2)} SURVIVOR in 1 multicall (tx ${txHash.slice(0, 10)}...)`
          : `Swept ${count} beasts in 1 multicall (tx ${txHash.slice(0, 10)}...)`
      );
      setLiveBeasts((prev) =>
        prev.map((b) => (b.status === "held" ? { ...b, status: "swept" } : b))
      );
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
    } catch (err) {
      recordError("Sweep Beasts", err, { fallback: "Beast sweep failed." });
    } finally {
      setVaultBusy(null);
    }
  };

  const handleSweepSurvivor = async () => {
    if (useMockData) {
      const amt = mockWallet.survivorBalance;
      if (amt <= 0) return;
      setMockWallet((w) => ({ ...w, survivorBalance: 0 }));
      showToast(`Preview: Sent ${amt.toFixed(2)} SURVIVOR to destination wallet`);
      return;
    }
    if (!storedSession) return;
    setVaultBusy("sweep_survivor");
    try {
      const { amount, txHash } = await sweepSurvivorTokens(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.automationAddress,
        storedSession.destinationAddress
      );
      showToast(
        `Sent ${amount.toFixed(2)} SURVIVOR to your Loot Survivor account (tx ${txHash.slice(0, 10)}...)`
      );
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
    } catch (err) {
      recordError("SURVIVOR Transfer", err, {
        fallback: "SURVIVOR transfer failed.",
      });
    } finally {
      setVaultBusy(null);
    }
  };

  const handleReturnAllHeldGames = async () => {
    if (useMockData) {
      if (mockOwnedGames.length === 0) return;
      const count = mockOwnedGames.length;
      setMockOwnedGames([]);
      showToast(`Preview: Returned ${count} held game NFTs to your destination wallet`);
      return;
    }
    if (!storedSession) return;
    setVaultBusy("return_held_games");
    try {
      const heldIds = await fetchAllHeldGameTokenIds(
        strategy.customRpcUrl,
        storedSession.automationAddress
      );
      if (heldIds.length === 0) {
        showToast("No game NFTs held in automation wallet.");
        return;
      }
      const { count, txHash } = await returnGameNfts(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.automationAddress,
        storedSession.destinationAddress,
        heldIds
      );
      showToast(`Returned ${count} held game NFTs (tx ${txHash.slice(0, 10)}...)`);
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
    } catch (err) {
      recordError("Return Held Games", err, {
        fallback: "Return held games failed.",
      });
    } finally {
      setVaultBusy(null);
    }
  };

  const handleReturnPlayableGames = async () => {
    if (useMockData) {
      if (mockOwnedGames.length === 0) return;
      const count = mockOwnedGames.length;
      setMockOwnedGames([]);
      showToast(`Preview: Returned ${count} playable game NFTs to your destination wallet`);
      return;
    }
    if (!storedSession) return;
    const rawIds = visibleLiveOwnedGames
      .map((g) => g.rawId)
      .filter((x): x is string => Boolean(x));
    if (rawIds.length === 0) {
      showToast("No playable game NFTs held in automation wallet.");
      return;
    }
    setVaultBusy("return_playable_games");
    try {
      const { count, txHash } = await returnGameNfts(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.automationAddress,
        storedSession.destinationAddress,
        rawIds
      );
      showToast(`Returned ${count} playable game NFTs (tx ${txHash.slice(0, 10)}...)`);
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
    } catch (err) {
      recordError("Return Playable Games", err, {
        fallback: "Return playable games failed.",
      });
    } finally {
      setVaultBusy(null);
    }
  };

  const handleWithdrawAll = async () => {
    if (useMockData) {
      showToast("Preview: Full sweep simulation complete");
      return;
    }
    if (!storedSession) return;
    setVaultBusy("withdraw");
    try {
      const res = await withdrawAllAssets(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.automationAddress,
        storedSession.destinationAddress
      );
      showToast(
        `Withdrew ${res.strkSent.toFixed(2)} STRK, ${
          res.dticketsSent > 0 ? `${res.dticketsSent.toFixed(2)} DTICKET, ` : ""
        }${
          res.survivorSent > 0 ? `${res.survivorSent.toFixed(2)} SURVIVOR, ` : ""
        }${res.beasts} beasts, ${res.games} games (${res.txHash.slice(0, 10)}...)`
      );
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
    } catch (err) {
      recordError("Withdraw All", err, { fallback: "Withdraw All failed." });
    } finally {
      setVaultBusy(null);
    }
  };

  const handleRedeemDtickets = async (count: number) => {
    const requested = Math.floor(count);
    if (requested < 1) return;
    if (useMockData) {
      const n = Math.min(requested, Math.floor(mockWallet.dticketBalance));
      if (n <= 0) return;
      setMockWallet((w) => ({
        ...w,
        dticketBalance: Math.max(0, +(w.dticketBalance - n).toFixed(4)),
      }));
      setMockOwnedGames((prev) => {
        const base = Math.max(200000, ...prev.map((g) => g.tokenId)) + 1;
        const minted: OwnedGameToken[] = Array.from({ length: n }, (_, i) => ({
          tokenId: base + i,
          dungeon: "beastMode",
          currentLevel: 1,
          moves: 0,
          selected: true,
          previewGear: ["40 Starting Gold", "12 Rolled Stats"],
          estimatedValueNote: "Beast Mode",
        }));
        return [...minted, ...prev];
      });
      showToast(
        `Preview: Redeemed ${n} DTICKET${n > 1 ? "s" : ""} into Beast Mode game${n > 1 ? "s" : ""}`
      );
      return;
    }
    if (!storedSession) return;
    setVaultBusy("redeem_dtickets");
    try {
      const res = await redeemDtickets(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.automationAddress,
        requested
      );
      showToast(
        `Redeemed ${res.count} DTICKET${res.count > 1 ? "s" : ""} into Beast Mode game${res.count > 1 ? "s" : ""} (tx ${res.txHash.slice(0, 10)}...)`
      );
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
    } catch (err) {
      recordError("Redeem DTICKETs", err, {
        fallback: "Failed to redeem DTICKETs.",
      });
    } finally {
      setVaultBusy(null);
    }
  };

  const handleSendDevTip = async (amountStrk: number): Promise<string> => {
    if (useMockData) {
      setMockWallet((w) => ({
        ...w,
        strkBalance: Math.max(0, +(w.strkBalance - amountStrk).toFixed(4)),
      }));
      showToast(`Preview: Sent ${amountStrk} STRK tip to LS Grinder developer`);
      return "0xmocktip";
    }
    if (!storedSession) {
      throw new Error("Connect your wallet first.");
    }
    setVaultBusy("tip");
    try {
      const res = await sendStrkTip(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.automationAddress,
        amountStrk
      );
      showToast(`Thank you! Sent ${res.amountStrk} STRK tip (tx ${res.txHash.slice(0, 10)}...)`);
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
      return res.txHash;
    } finally {
      setVaultBusy(null);
    }
  };

  const handleExportBackup = async (passphrase: string) => {
    if (useMockData) {
      setMockWallet((w) => ({ ...w, backupExported: true }));
      showToast("Preview: Encrypted recovery JSON prepared");
      return;
    }
    if (!storedSession) return;
    const jsonText = await encryptSessionBackup(storedSession, passphrase);
    const blob = new Blob([jsonText], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ls-grinder-backup-${storedSession.automationAddress.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setLiveWallet((w) => ({ ...w, backupExported: true }));
    showToast("Downloaded encrypted automation wallet backup");
  };

  const handleSaveStrategySettings = () => {
    saveStrategy(strategy).catch(() => undefined);
    if (!useMockData && liveRunnerRunning && workerRef.current) {
      workerRef.current.postMessage({
        type: "updateStrategy",
        strategy,
      } satisfies RunnerWorkerCommand);
    }
    showToast("Strategy settings saved & applied");
  };

  const handleToggleGameMission = (key: string) => {
    const setter = useMockData ? setMockOwnedGames : setLiveOwnedGames;
    setter((list) =>
      list.map((g) => {
        if (gameKey(g) !== key) return g;
        const currentMission = g.missionOverride ?? strategy.mission;
        const nextMission: MissionType =
          currentMission === "beast_farm" ? "level_grind" : "beast_farm";
        return {
          ...g,
          missionOverride: nextMission,
          targetLevelOverride:
            nextMission === "level_grind"
              ? (g.targetLevelOverride ?? strategy.targetLevel)
              : undefined,
        };
      })
    );
  };

  const handleAddDticketsToSchedule = (addCount: number) => {
    const maxWhole = Math.max(
      0,
      Math.floor(wallet.dticketBalance) - (useMockData ? 0 : workerPendingDtickets)
    );
    if (maxWhole <= 0 || addCount < 1) return;
    setQueuedDtickets((prev) => ({
      ...prev,
      count: Math.min(maxWhole, prev.count + Math.floor(addCount)),
    }));
  };

  const handleClearQueuedDtickets = () => {
    setQueuedDtickets({ count: 0 });
  };

  const handleToggleQueuedDticketsMission = () => {
    setQueuedDtickets((prev) => {
      const currentMission = prev.missionOverride ?? strategy.mission;
      const nextMission: MissionType =
        currentMission === "beast_farm" ? "level_grind" : "beast_farm";
      return {
        ...prev,
        missionOverride: nextMission,
        targetLevelOverride:
          nextMission === "level_grind"
            ? (prev.targetLevelOverride ?? strategy.targetLevel)
            : undefined,
      };
    });
  };

  const handleStartLiveGrind = () => {
    if (useMockData) {
      const mockTicketCount = Math.min(
        queuedDtickets.count,
        Math.floor(mockWallet.dticketBalance)
      );
      if (mockTicketCount > 0) {
        setMockWallet((w) => ({
          ...w,
          dticketBalance: Math.max(0, +(w.dticketBalance - mockTicketCount).toFixed(4)),
        }));
        setMockOwnedGames((prev) => {
          const base = Math.max(200000, ...prev.map((g) => g.tokenId)) + 1;
          const minted: OwnedGameToken[] = Array.from({ length: mockTicketCount }, (_, i) => ({
            tokenId: base + i,
            dungeon: "beastMode",
            currentLevel: 1,
            moves: 0,
            selected: true,
            missionOverride: queuedDtickets.missionOverride,
            targetLevelOverride: queuedDtickets.targetLevelOverride,
            previewGear: ["40 Starting Gold", "12 Rolled Stats"],
            estimatedValueNote: "Beast Mode",
          }));
          return [...minted, ...prev];
        });
        setQueuedDtickets({ count: 0 });
      }
      setActiveTab("arena");
      showToast(
        mockTicketCount > 0
          ? `Preview: Auto-minted ${mockTicketCount} Beast Mode game${mockTicketCount > 1 ? "s" : ""} from DTICKETs`
          : strategy.mission === "level_grind"
            ? `Switched mission to Level ${strategy.targetLevel} cap`
            : "Applied Beast Farming configuration"
      );
      return;
    }
    if (!storedSession || !liveWallet.connected) {
      setWalletModalOpen(true);
      showToast("Connect a wallet first to start live grinding.");
      return;
    }
    if (!liveWallet.burnerDeployed) {
      setActiveTab("vault");
      showToast("Deposit STRK & deploy your Automation Wallet before starting.");
      return;
    }
    if (liveWallet.strkBalance < strategy.strkFloor) {
      setActiveTab("vault");
      showToast(
        `STRK balance (${liveWallet.strkBalance.toFixed(2)}) is below safety floor (${strategy.strkFloor} STRK).`
      );
      return;
    }
    const queue: QueuedMissionGame[] = visibleLiveOwnedGames
      .filter((g) => g.selected && g.rawId)
      .map((g) => ({
        rawId: g.rawId!,
        mission: g.missionOverride ?? strategy.mission,
        targetLevel: g.targetLevelOverride ?? strategy.targetLevel,
      }));
    const ticketCount = Math.min(
      queuedDtickets.count,
      Math.max(0, Math.floor(liveWallet.dticketBalance) - workerPendingDtickets)
    );
    if (queue.length + ticketCount === 0) {
      setActiveTab("arena");
      showToast("Select at least 1 game or queue DTICKETs first.");
      return;
    }
    const pendingDtickets: QueuedDticketBatch | undefined =
      ticketCount > 0
        ? {
            count: ticketCount,
            mission: queuedDtickets.missionOverride ?? strategy.mission,
            targetLevel: queuedDtickets.targetLevelOverride ?? strategy.targetLevel,
          }
        : undefined;
    const destValid =
      liveWallet.destinationStatus === "registry_verified" ||
      liveWallet.destinationStatus === "deployed_manual";
    if (!destValid) {
      showToast("Set/verify a Destination Account on the Wallet tab for auto-sweeps.");
    }
    if (!workerRef.current) {
      showToast("Runner worker is still initializing.");
      return;
    }

    const wasRunning = liveRunnerRunning;
    if (!wasRunning) {
      setWorkerQueuedRawIds(queue.map((q) => q.rawId));
      setWorkerPendingDtickets(ticketCount);
      setLiveSessionStats({
        scheduledTotal: queue.length + ticketCount,
        completed: 0,
        returned: 0,
        died: 0,
        completedSpentStrk: 0,
        beastsCaptured: 0,
      });
    } else {
      const activeKeys = new Set(liveSeats.map((s) => gameKey(s)));
      const newPendingCount = queue.filter((q) => !activeKeys.has(q.rawId)).length;
      setLiveSessionStats((prev) => ({
        ...prev,
        scheduledTotal: Math.max(
          prev.scheduledTotal + ticketCount,
          prev.completed + liveSeats.length + newPendingCount + ticketCount
        ),
      }));
    }
    setLiveRunnerRunning(true);
    setLiveRunnerPaused(false);
    setLiveStatusLine(
      ticketCount > 0
        ? `Minting ${ticketCount} Beast Mode game${ticketCount > 1 ? "s" : ""} from DTICKETs...`
        : wasRunning
          ? `Applying live config & updated queue (${queue.length} selected)...`
          : `Starting ${queue.length} owned game(s)...`
    );
    const cmd: RunnerWorkerCommand = {
      type: "start",
      rpcUrl: strategy.customRpcUrl,
      automationAddress: storedSession.automationAddress,
      privateKey: storedSession.privateKey,
      destinationAddress: liveWallet.destinationAddress,
      destinationValid: destValid,
      strategy,
      queue,
      pendingDtickets,
    };
    workerRef.current.postMessage(cmd);
    if (ticketCount > 0) {
      setMintingDticketsCount((prev) => prev + ticketCount);
      setQueuedDtickets({ count: 0 });
    }
    setActiveTab("arena");
    showToast(
      ticketCount > 0
        ? `Minting ${ticketCount} Beast Mode game${ticketCount > 1 ? "s" : ""} from DTICKETs & starting grind`
        : wasRunning
          ? `Applied live config & updated queue (${queue.length} selected)`
          : `Started live grind for ${queue.length} owned game(s)`
    );
  };

  const handleToggleRunner = () => {
    if (useMockData) {
      setRunnerActive((prev) => {
        const next = !prev;
        setMockSeats((list) =>
          list.map((s) =>
            s.status === "target_reached"
              ? s
              : { ...s, status: next ? (s.encounter ? "combat" : "active") : "paused" }
          )
        );
        showToast(next ? "Browser runner resumed" : "Browser runner paused");
        return next;
      });
      return;
    }
    if (!liveRunnerRunning) {
      handleStartLiveGrind();
      return;
    }
    const nextPaused = !liveRunnerPaused;
    setLiveRunnerPaused(nextPaused);
    workerRef.current?.postMessage({
      type: nextPaused ? "pause" : "resume",
    } satisfies RunnerWorkerCommand);
  };

  const handleStopAll = () => {
    if (useMockData) {
      setRunnerActive(false);
      setMockSeats((list) =>
        list.map((s) => (s.status === "target_reached" ? s : { ...s, status: "paused" }))
      );
      showToast("All active seats halted gracefully");
      return;
    }
    workerRef.current?.postMessage({ type: "stop" } satisfies RunnerWorkerCommand);
    setLiveRunnerPaused(false);
    showToast("Stopping live runner after current on-chain step...");
  };

  const handleSelectModeProfile = (
    dungeon: DungeonMode,
    mission: MissionType,
    profile: RiskProfileId
  ) => {
    const p = RISK_PROFILE_PRESETS[profile];
    setStrategy((prev) => ({
      ...prev,
      policies: {
        ...prev.policies,
        [dungeon]: {
          ...prev.policies[dungeon],
          [mission]: {
            profile,
            customized: false,
            ...p.params,
          },
        },
      },
    }));
    showToast(
      `${DUNGEON_META[dungeon].label} (${mission === "beast_farm" ? "Beast Farming" : "Leveling Skip"}): set to "${p.label}"`
    );
  };

  const handleCustomizeModePolicy = (
    dungeon: DungeonMode,
    mission: MissionType,
    patch: Partial<ModePolicyParams>
  ) => {
    setStrategy((prev) => {
      const current = prev.policies[dungeon][mission];
      return {
        ...prev,
        policies: {
          ...prev.policies,
          [dungeon]: {
            ...prev.policies[dungeon],
            [mission]: {
              ...current,
              ...patch,
              customized: true,
            },
          },
        },
      };
    });
  };

  const handleResetModePolicy = (dungeon: DungeonMode, mission: MissionType) => {
    const current = strategy.policies[dungeon][mission];
    const preset = RISK_PROFILE_PRESETS[current.profile];
    setStrategy((prev) => ({
      ...prev,
      policies: {
        ...prev.policies,
        [dungeon]: {
          ...prev.policies[dungeon],
          [mission]: {
            profile: current.profile,
            customized: false,
            ...preset.params,
          },
        },
      },
    }));
    showToast(`Reset ${DUNGEON_META[dungeon].label} tuning to "${preset.label}" defaults`);
  };

  const handleReturnSeat = async (gameId: number) => {
    if (useMockData) {
      const seat = mockSeats.find((s) => s.gameId === gameId);
      setMockSurvivingReturns((prev) => prev.filter((r) => r.gameId !== gameId));
      if (seat) {
        setMockRuns((prev) => [
          {
            id: seat.gameId,
            startedAt: formatTimestamp(),
            dungeon: seat.dungeon,
            bagId: seat.bagId,
            mission: "level_grind",
            targetLevel: seat.targetLevel,
            outcome: "returned",
            level: seat.level,
            moves: seat.moves,
            gameplayStrk: seat.strkSpent,
            settlementStrk: 0.14,
            totalStrk: +(seat.strkSpent + 0.14).toFixed(2),
            namedSlain: seat.namedKills,
            claimed: seat.claimedCount,
            beasts: [],
            ending: `Reached Lv. ${seat.level} safely (${seat.hp}/${seat.maxHp} HP). NFT returned to destination wallet.`,
            txHash: "0x7f19c28a440b19e82110c4a2e69b1177d4029e5a108c4120b7e91f02a6c48d3",
          },
          ...prev,
        ]);
        setMockSeats((prev) => prev.filter((s) => s.gameId !== gameId));
      }
      showToast(`Preview: Transferred surviving Game #${gameId} back to your wallet`);
      return;
    }

    if (!storedSession) return;
    const token = liveSurvivingReturns.find((r) => r.gameId === gameId);
    const seat = liveSeats.find((s) => s.gameId === gameId);
    const rawId = token?.rawId ?? seat?.rawId;
    if (!rawId) {
      showToast(`Could not locate on-chain ID for Game #${gameId}`);
      return;
    }
    setVaultBusy("return_runs");
    try {
      const { txHash } = await returnGameNfts(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.automationAddress,
        storedSession.destinationAddress,
        [rawId]
      );
      setLiveSurvivingReturns((prev) =>
        prev.filter((r) => (r.rawId ? r.rawId !== rawId : r.gameId !== gameId))
      );
      setLiveSeats((prev) =>
        prev.filter((s) => (s.rawId ? s.rawId !== rawId : s.gameId !== gameId))
      );
      setLiveFinishedGameIds((prev) => (prev.includes(rawId) ? prev : [...prev, rawId]));
      if (seat || token) {
        setLiveRuns((prev) => [
          {
            id: gameId,
            rawId,
            startedAt: formatTimestamp(),
            dungeon: (seat ?? token)!.dungeon,
            bagId: (seat ?? token)!.bagId,
            mission: "level_grind",
            targetLevel: (seat ?? token)!.targetLevel,
            outcome: "returned",
            level: (seat ?? token)!.level,
            moves: seat?.moves ?? 0,
            gameplayStrk: seat?.strkSpent ?? 0,
            settlementStrk: 0.04,
            totalStrk: +((seat?.strkSpent ?? 0) + 0.04).toFixed(4),
            namedSlain: seat?.namedKills ?? 0,
            claimed: seat?.claimedCount ?? 0,
            beasts: [],
            ending: `Reached Lv. ${(seat ?? token)!.level} safely. NFT returned to your account.`,
            txHash,
          },
          ...prev.filter((r) => (r.rawId ? r.rawId !== rawId : r.id !== gameId)),
        ]);
      }
      showToast(`Returned Game #${gameId} (tx ${txHash.slice(0, 10)}...)`);
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
    } catch (err) {
      recordError("Return Game NFT", err, { fallback: "Return NFT failed." });
    } finally {
      setVaultBusy(null);
    }
  };

  const handleReturnAllSurviving = async () => {
    if (useMockData) {
      const count = survivingReturns.length;
      if (count === 0) return;
      const ids = new Set(survivingReturns.map((r) => r.gameId));
      setMockSurvivingReturns([]);
      setMockSeats((prev) => prev.filter((s) => !ids.has(s.gameId)));
      showToast(`Preview: Returned ${count} surviving game NFTs in 1 multicall tx`);
      return;
    }

    if (!storedSession || liveSurvivingReturns.length === 0) return;
    const rawIds = liveSurvivingReturns
      .map((r) => r.rawId)
      .filter((x): x is string => Boolean(x));
    if (rawIds.length === 0) return;

    setVaultBusy("return_runs");
    try {
      const { count, txHash } = await returnGameNfts(
        strategy.customRpcUrl,
        storedSession.privateKey,
        storedSession.automationAddress,
        storedSession.destinationAddress,
        rawIds
      );
      const shortIds = new Set(liveSurvivingReturns.map((r) => r.gameId));
      setLiveRuns((prev) => [
        ...liveSurvivingReturns.map((tok) => ({
          id: tok.gameId,
          startedAt: tok.reachedAt,
          dungeon: tok.dungeon,
          bagId: tok.bagId,
          mission: "level_grind" as const,
          targetLevel: tok.targetLevel,
          outcome: "returned" as const,
          level: tok.level,
          moves: 0,
          gameplayStrk: 0,
          settlementStrk: +(0.04 / Math.max(1, liveSurvivingReturns.length)).toFixed(4),
          totalStrk: +(0.04 / Math.max(1, liveSurvivingReturns.length)).toFixed(4),
          namedSlain: 0,
          claimed: 0,
          beasts: [],
          ending: `Reached Lv. ${tok.level} safely. Batch-returned to your account.`,
          txHash,
        })),
        ...prev.filter((r) => !shortIds.has(r.id)),
      ]);
      setLiveSurvivingReturns([]);
      setLiveSeats((prev) => prev.filter((s) => !shortIds.has(s.gameId)));
      setLiveFinishedGameIds((prev) => [...new Set([...prev, ...rawIds])]);
      showToast(`Returned ${count} surviving game NFTs (tx ${txHash.slice(0, 10)}...)`);
      await refreshLiveChainState(storedSession, strategy.customRpcUrl);
    } catch (err) {
      recordError("Batch Return Games", err, {
        fallback: "Batch return failed.",
      });
    } finally {
      setVaultBusy(null);
    }
  };

  const isInitialChainLoading = !useMockData && Boolean(storedSession) && !chainHydrated;
  const isHistoryLoading = !useMockData && Boolean(storedSession) && !historyHydrated;
  const isGasLoading = !useMockData && !gasLoaded;

  return (
    <div
      data-theme={theme}
      className="min-h-screen w-full bg-black text-[#f4f7f3] flex flex-col"
    >
      <TopBar
        activeTab={activeTab}
        theme={theme}
        onSelectTab={setActiveTab}
        activeSeatsCount={activeSeatsCount}
        heldBeastsCount={heldBeastsCount}
        unclaimedBeastsCount={
          useMockData
            ? 0
            : pendingClaims.reduce((s, g) => s + g.claimableBeasts.length, 0)
        }
        beastBatchSize={strategy.beastBatchSize}
        survivingReturnsCount={survivingReturns.length}
        gas={gas}
        gasLoading={isGasLoading}
        maxL2Gfri={strategy.maxL2Gfri}
        maxL1DataGfri={strategy.maxL1DataGfri}
        wallet={wallet}
        useMockData={useMockData}
        onToggleMockData={handleToggleMockData}
        onOpenWalletModal={() => {
          setWalletModalError(null);
          setWalletModalOpen(true);
        }}
        onJumpToGas={() => {
          setActiveTab("mission");
          setTimeout(() => {
            document.getElementById("gas-protection")?.scrollIntoView({
              behavior: "smooth",
              block: "start",
            });
          }, 50);
        }}
        onSelectGasLimits={(maxL2Gfri, maxL1DataGfri) => {
          setStrategy((prev) => ({ ...prev, maxL2Gfri, maxL1DataGfri }));
          showToast(`Updated gas auto-pause limits (${maxL2Gfri} L2 / ${maxL1DataGfri} L1 gfri)`);
        }}
      />

      <main className="flex-1 w-full overflow-x-clip">
        {activeTab === "home" ? (
          <HomeView
            theme={theme}
            wallet={wallet}
            activeSeatsCount={activeSeatsCount}
            ownedGamesCount={ownedGames.length}
            heldBeastsCount={heldBeastsCount}
            totalRunsCount={runs.length}
            loadingChain={isInitialChainLoading}
            onNavigate={setActiveTab}
            onOpenWalletModal={() => {
              setWalletModalError(null);
              setWalletModalOpen(true);
            }}
          />
        ) : (
          <div
            className={`mx-auto max-w-[1440px] px-3 sm:px-6 lg:px-8 ${
              theme === "christmas"
                ? "pt-8 pb-4 sm:pt-9 sm:pb-6"
                : "py-4 sm:py-6"
            }`}
          >
            {activeTab === "arena" && (() => {
              const activeKeys = new Set(seats.map((s) => gameKey(s)));
              const pendingCount = ownedGames.filter(
                (g) => g.selected && !activeKeys.has(gameKey(g))
              ).length;
              const effectiveQueuedTickets = Math.min(
                queuedDtickets.count,
                Math.max(
                  0,
                  Math.floor(wallet.dticketBalance) -
                    (useMockData ? 0 : workerPendingDtickets)
                )
              );
              const liveQueuedCount = workerQueuedRawIds.length + workerPendingDtickets;
              const sessionQueued = useMockData
                ? pendingCount + effectiveQueuedTickets
                : liveRunnerRunning
                  ? liveQueuedCount
                  : pendingCount + effectiveQueuedTickets;
              const sessionTotal = useMockData
                ? seats.length + pendingCount + effectiveQueuedTickets
                : liveRunnerRunning
                  ? liveSessionStats.completed + seats.length + liveQueuedCount
                  : Math.max(
                      liveSessionStats.scheduledTotal,
                      liveSessionStats.completed +
                        seats.length +
                        pendingCount +
                        effectiveQueuedTickets
                    );
              return (
              <ArenaView
                theme={theme}
                seats={seats}
                ownedGames={ownedGames}
                strategy={strategy}
                runnerActive={useMockData ? runnerActive : liveRunnerRunning && !liveRunnerPaused}
                scanningGames={scanningGames}
                loadingChain={isInitialChainLoading}
                liveStatus={!useMockData ? liveStatusLine : null}
                wakeLockActive={!useMockData && wakeLockActive}
                isLiveMode={!useMockData}
                runnerRunning={!useMockData && liveRunnerRunning}
                walletConnected={wallet.connected}
                walletDeployed={wallet.burnerDeployed}
                strkBalance={wallet.strkBalance}
                dticketBalance={wallet.dticketBalance}
                mintingDticketsCount={!useMockData ? mintingDticketsCount : 0}
                pendingWorkerDticketsCount={!useMockData ? workerPendingDtickets : 0}
                queuedDticketsCount={effectiveQueuedTickets}
                queuedDticketsMission={queuedDtickets.missionOverride}
                queuedDticketsTargetLevel={queuedDtickets.targetLevelOverride}
                burnerAddress={wallet.burnerAddress}
                destinationReady={
                  wallet.destinationStatus === "registry_verified" ||
                  wallet.destinationStatus === "deployed_manual"
                }
                busyAction={vaultBusy}
                sessionCompleted={useMockData ? 0 : liveSessionStats.completed}
                sessionReturned={useMockData ? 0 : liveSessionStats.returned}
                sessionDied={useMockData ? 0 : liveSessionStats.died}
                sessionTotal={sessionTotal}
                sessionQueued={sessionQueued}
                sessionCompletedSpentStrk={
                  useMockData ? 0 : liveSessionStats.completedSpentStrk
                }
                sessionCapturedBeasts={
                  useMockData ? 0 : liveSessionStats.beastsCaptured
                }
                onStartLiveGrind={handleStartLiveGrind}
                onToggleRunner={handleToggleRunner}
                onStopAll={handleStopAll}
                onInspectSeat={setInspectedSeat}
                onReturnSeat={handleReturnSeat}
                onChangeParallelSeats={(parallelSeats) =>
                  setStrategy((prev) => ({ ...prev, parallelSeats }))
                }
                onToggleGame={(key) => {
                  const setter = useMockData ? setMockOwnedGames : setLiveOwnedGames;
                  setter((list) =>
                    list.map((g) =>
                      gameKey(g) === key ? { ...g, selected: !g.selected } : g
                    )
                  );
                }}
                onToggleGameMission={handleToggleGameMission}
                onSelectAllGames={(select, dungeonFilter) => {
                  const setter = useMockData ? setMockOwnedGames : setLiveOwnedGames;
                  setter((list) =>
                    list.map((g) =>
                      !dungeonFilter || dungeonFilter === "all" || g.dungeon === dungeonFilter
                        ? { ...g, selected: select }
                        : g
                    )
                  );
                }}
                onRescanGames={handleRescanGames}
                onGoToMission={() => setActiveTab("mission")}
                onGoToVault={() => setActiveTab("vault")}
                onOpenWalletModal={() => {
                  setWalletModalError(null);
                  setWalletModalOpen(true);
                }}
                onDeployWallet={handleDeployWallet}
                onAddDticketsToSchedule={handleAddDticketsToSchedule}
                onClearQueuedDtickets={handleClearQueuedDtickets}
                onToggleQueuedDticketsMission={handleToggleQueuedDticketsMission}
              />
              );
            })()}

            {activeTab === "mission" && (
              <MissionView
                theme={theme}
                strategy={strategy}
                gas={gas}
                gasLoading={isGasLoading}
                isLiveMode={!useMockData}
                runnerRunning={!useMockData && liveRunnerRunning}
                onChangeStrategy={(patch) =>
                  setStrategy((prev) => ({ ...prev, ...patch }))
                }
                onSelectModeProfile={handleSelectModeProfile}
                onCustomizeModePolicy={handleCustomizeModePolicy}
                onResetModePolicy={handleResetModePolicy}
                onSaveSettings={handleSaveStrategySettings}
                onGoToArena={() => setActiveTab("arena")}
              />
            )}

            {activeTab === "vault" && (
              <VaultView
                theme={theme}
                onChangeTheme={handleChangeTheme}
                wallet={wallet}
                useMockData={useMockData}
                strkFloor={strategy.strkFloor}
                heldBeastsCount={heldBeastsCount}
                totalHeldGamesCount={totalHeldGamesCount}
                beastBatchSize={strategy.beastBatchSize}
                ownedGames={ownedGames}
                survivingReturns={survivingReturns}
                busyAction={vaultBusy}
                loadingChain={isInitialChainLoading}
                runnerRunning={!useMockData && liveRunnerRunning}
                scanningGames={scanningGames}
                pendingClaimsCount={
                  useMockData
                    ? 0
                    : pendingClaims.reduce((s, g) => s + g.claimableBeasts.length, 0)
                }
                pendingClaimsGamesCount={useMockData ? 0 : pendingClaims.length}
                scanningClaims={scanningClaims}
                claimingStatus={claimingStatus}
                onDeployWallet={handleDeployWallet}
                onRefreshOnChain={handleRefreshOnChain}
                onUpdateDestination={handleUpdateDestination}
                onSweepBeasts={handleSweepBeasts}
                onSweepSurvivor={handleSweepSurvivor}
                onReturnAllHeldGames={handleReturnAllHeldGames}
                onReturnPlayableGames={handleReturnPlayableGames}
                onReturnAllSurviving={handleReturnAllSurviving}
                onWithdrawAll={handleWithdrawAll}
                onSendDevTip={handleSendDevTip}
                onExportBackup={handleExportBackup}
                onOpenWalletModal={() => {
                  setWalletModalError(null);
                  setWalletModalOpen(true);
                }}
                onScanOutstandingClaims={handleScanOutstandingClaims}
                onClaimAllOutstanding={handleClaimAllOutstanding}
                onGoToBeasts={() => setActiveTab("beasts")}
                onRescanGames={handleRescanGames}
                onGoToGrind={() => setActiveTab("arena")}
                onRedeemDtickets={handleRedeemDtickets}
              />
            )}

            {activeTab === "beasts" && (
              <BeastsView
                theme={theme}
                beasts={beasts}
                beastBatchSize={strategy.beastBatchSize}
                onChainHeldCount={heldBeastsCount}
                loadingChain={isInitialChainLoading}
                pendingClaims={useMockData ? [] : pendingClaims}
                scanningClaims={scanningClaims}
                claimingStatus={claimingStatus}
                walletConnected={!useMockData && wallet.connected}
                burnerDeployed={!useMockData && wallet.burnerDeployed}
                onSweepBeasts={handleSweepBeasts}
                onScanOutstandingClaims={handleScanOutstandingClaims}
                onClaimOutstandingGame={handleClaimOutstandingGame}
                onClaimAllOutstanding={handleClaimAllOutstanding}
              />
            )}

            {activeTab === "analytics" && (
              <AnalyticsView
                theme={theme}
                runs={runs}
                loading={isHistoryLoading}
                onGoToBeasts={() => setActiveTab("beasts")}
              />
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-[#162015] bg-[#030503]">
        <div className="mx-auto flex max-w-[1440px] flex-col sm:flex-row items-center justify-between gap-2 px-4 py-4 sm:px-6 lg:px-8 text-center sm:text-left font-mono-num text-[11px] text-[#6d776b]">
          <span>LS Grinder · 100% client-side automation for Loot Survivor</span>
          <span>
            Built with gratitude on{" "}
            <a
              href="https://github.com/djizus/ls-agent"
              target="_blank"
              rel="noreferrer"
              className="text-[#c2ccc0] underline decoration-[#2c422a] underline-offset-4 hover:text-[#80ff00] hover:decoration-[#80ff00] transition-colors"
            >
              djizus/ls-agent
            </a>{" "}
            core engine
            <span className="mx-2 text-[#2c3a2b]">·</span>
            <button
              type="button"
              onClick={() => {
                if (errorLogs.length > 0 && !selectedErrorId) {
                  setSelectedErrorId(errorLogs[0].id);
                }
                setErrorModalOpen(true);
              }}
              className={`underline underline-offset-4 transition-colors cursor-pointer ${
                errorLogs.length > 0
                  ? "text-amber-300 decoration-amber-400/50 hover:text-amber-200 hover:decoration-amber-300"
                  : "text-[#7a8478] decoration-[#2c3a2b] hover:text-[#80ff00] hover:decoration-[#80ff00]"
              }`}
            >
              {errorLogs.length > 0
                ? `Report Bug (${errorLogs.length})`
                : "Report Bug"}
            </button>
          </span>
        </div>
      </footer>

      {/* Modals */}
      <WalletModal
        open={walletModalOpen}
        wallet={wallet}
        useMockData={useMockData}
        busyLabel={walletModalBusy}
        errorMsg={walletModalError}
        onClose={() => setWalletModalOpen(false)}
        onOpenWalletTab={() => {
          setWalletModalOpen(false);
          setActiveTab("vault");
        }}
        onConnectEvm={handleConnectEvm}
        onConnectStarknet={handleConnectStarknet}
        onImportBackup={handleImportBackup}
        onDisconnect={handleDisconnect}
      />

      <SeatDetailModal
        seat={inspectedSeat}
        onClose={() => setInspectedSeat(null)}
        onReturnSeat={handleReturnSeat}
      />

      <ErrorReportModal
        open={errorModalOpen}
        entries={errorLogs}
        selectedEntryId={selectedErrorId}
        context={reportContext}
        onSelectEntry={(id) => setSelectedErrorId(id)}
        onClearLogs={() => {
          setErrorLogs([]);
          setSelectedErrorId(null);
        }}
        onClose={() => setErrorModalOpen(false)}
      />

      {/* Floating Toast */}
      {toast &&
        (toast.kind === "error" ? (
          toast.reportState === "sent" ? (
            <div
              role="status"
              className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[24rem] sm:max-w-[calc(100vw-2.5rem)] z-50 rounded-[2px] border border-[#80ff00]/55 bg-[#071106]/95 px-3.5 py-3 shadow-2xl backdrop-blur-md"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2 min-w-0">
                  <Check className="h-4 w-4 shrink-0 mt-0.5 text-[#80ff00]" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-mono-num text-xs font-semibold text-[#80ff00]">
                      Bug reported — thank you!
                    </div>
                    <div className="text-[11px] leading-snug text-[#c7d1c5]">
                      We&apos;ve received the error details and will look into it.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={dismissToast}
                  aria-label="Dismiss confirmation"
                  className="shrink-0 rounded-[2px] p-0.5 text-[#98a296] hover:text-[#f4f7f3] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div
              role="alert"
              className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[26rem] sm:max-w-[calc(100vw-2.5rem)] z-50 rounded-[2px] border border-[#ff4d4d]/65 bg-[#120606]/95 px-3.5 py-3 shadow-2xl backdrop-blur-md space-y-2"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#ff7070]" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-mono-num text-xs font-semibold leading-snug text-[#ff9b9b] break-words">
                      {toast.message}
                    </div>
                    {toast.hint && (
                      <div className="text-[11px] leading-snug text-amber-200/85 break-words">
                        {toast.hint}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={dismissToast}
                  aria-label="Dismiss error notification"
                  className="shrink-0 rounded-[2px] p-0.5 text-[#ff9b9b]/70 hover:text-[#f4f7f3] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {toast.reportState === "failed" && toast.reportError && (
                <div className="font-mono-num text-[10px] leading-snug text-amber-300/95 break-words">
                  {toast.reportError}
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-0.5">
                {toast.reportState === "failed" && (
                  <button
                    type="button"
                    onClick={() => {
                      const target =
                        (toast.errorEntryId
                          ? errorLogs.find((e) => e.id === toast.errorEntryId)
                          : null) ?? errorLogs[0] ?? null;
                      const text = formatErrorReportMarkdown(target, reportContext);
                      navigator.clipboard
                        ?.writeText(text)
                        .then(() => {
                          setToastCopied(true);
                          setTimeout(() => setToastCopied(false), 1800);
                        })
                        .catch(() => undefined);
                    }}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#ff4d4d]/40 bg-black/60 px-2 py-1 font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#ffb4b4] hover:border-[#ff8888] hover:text-white transition-colors cursor-pointer"
                  >
                    {toastCopied ? (
                      <>
                        <Check className="h-3 w-3 text-[#80ff00]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy Report</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleToastReportBug()}
                  disabled={toast.reportState === "sending"}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-amber-400/50 bg-amber-400/12 px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider text-amber-300 hover:bg-amber-400 hover:text-black disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  {toast.reportState === "sending"
                    ? "Sending..."
                    : toast.reportState === "failed"
                      ? "Retry"
                      : "Report Bug"}
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:max-w-md z-50 rounded-[2px] border border-[#80ff00]/55 bg-[#060906]/95 px-4 py-2.5 font-mono-num text-xs font-medium text-[#80ff00] shadow-2xl backdrop-blur-md break-words">
            {toast.message}
          </div>
        ))}
    </div>
  );
}
