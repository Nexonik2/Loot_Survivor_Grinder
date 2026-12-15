import { Check, Copy, RefreshCw } from "lucide-react";
import { useState } from "react";
import { BTN_PRIMARY, BTN_SM_HIGHLIGHT, BTN_SM_SECONDARY } from "./ui/styles";

interface SetupChecklistProps {
  context: "vault" | "grind";
  walletConnected: boolean;
  burnerDeployed: boolean;
  burnerAddress: string;
  strkBalance: number;
  strkFloor: number;
  dticketBalance?: number;
  ownedGamesCount: number;
  destinationReady: boolean;
  loadingChain: boolean;
  runnerRunning: boolean;
  busyAction?: string | null;
  scanningGames?: boolean;
  onOpenWalletModal?: () => void;
  onDeployWallet?: () => void;
  onRescanGames?: () => void;
  onGoToVault?: () => void;
  onGoToGrind?: () => void;
}

export function SetupChecklist({
  context,
  walletConnected,
  burnerDeployed,
  burnerAddress,
  strkBalance,
  strkFloor,
  dticketBalance = 0,
  ownedGamesCount,
  destinationReady,
  loadingChain,
  runnerRunning,
  busyAction = null,
  scanningGames = false,
  onOpenWalletModal,
  onDeployWallet,
  onRescanGames,
  onGoToVault,
  onGoToGrind,
}: SetupChecklistProps) {
  const [copiedStep, setCopiedStep] = useState<string | null>(null);

  if (loadingChain || runnerRunning) return null;

  const wholeDtickets = Math.floor(dticketBalance);
  const step1Done = walletConnected;
  const step2Done = walletConnected && burnerDeployed && strkBalance >= strkFloor;
  const step3Done = walletConnected && (ownedGamesCount > 0 || wholeDtickets > 0);
  const allReady = step1Done && step2Done && step3Done;
  const completedCount = Number(step1Done) + Number(step2Done) + Number(step3Done);

  const copyAddress = (stepKey: string) => {
    if (!burnerAddress) return;
    navigator.clipboard?.writeText(burnerAddress);
    setCopiedStep(stepKey);
    setTimeout(() => {
      setCopiedStep((prev) => (prev === stepKey ? null : prev));
    }, 1500);
  };

  if (allReady) {
    if (context === "grind") return null;

    return (
      <div className="sharp-surface border-[#80ff00]/50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 font-mono-num text-[11px] font-bold uppercase tracking-[0.16em] text-[#80ff00]">
            <span className="h-2 w-2 bg-[#80ff00]" />
            <span>READY TO GRIND</span>
          </div>
          <p className="text-xs text-[#c7d1c5]">
            {ownedGamesCount > 0 && wholeDtickets > 0
              ? `${ownedGamesCount} playable game${ownedGamesCount === 1 ? "" : "s"} & ${wholeDtickets} DTICKET${wholeDtickets === 1 ? "" : "s"} ready.`
              : ownedGamesCount > 0
                ? `${ownedGamesCount} playable game${ownedGamesCount === 1 ? "" : "s"} ready in your automation wallet.`
                : `${wholeDtickets} DTICKET${wholeDtickets === 1 ? "" : "s"} ready to auto-mint & grind.`}
            {!destinationReady && (
              <span className="block sm:inline sm:ml-1.5 text-amber-300">
                Tip: verify your destination address below to enable auto-sweeps.
              </span>
            )}
          </p>
        </div>
        {onGoToGrind && (
          <button
            type="button"
            onClick={onGoToGrind}
            className={`${BTN_PRIMARY} w-full sm:w-auto shrink-0`}
          >
            Go to Grind
          </button>
        )}
      </div>
    );
  }

  const activeStep = !step1Done ? 1 : !step2Done ? 2 : !step3Done ? 3 : 4;

  const cardStyle = (stepNum: number, done: boolean) => {
    if (done) {
      return "border-[#243822] bg-black/70";
    }
    if (activeStep === stepNum) {
      return "border-[#80ff00]/55 bg-[#091208]";
    }
    return "border-[#182218] bg-black/50";
  };

  return (
    <div className="sharp-surface p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-mono-num text-[11px] font-bold uppercase tracking-[0.16em] text-[#80ff00]">
          GETTING STARTED
        </div>
        <span className="rounded-[2px] border border-[#223320] bg-black px-2 py-0.5 font-mono-num text-[10px] font-bold text-[#c7d1c5]">
          {completedCount}/3 READY
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {/* Step 01: Connect Wallet */}
        <div
          className={`rounded-[2px] border p-3 flex flex-col justify-between gap-2.5 ${cardStyle(1, step1Done)}`}
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 font-mono-num text-[10px] font-bold uppercase tracking-wider">
              <span className={step1Done ? "text-[#80ff00]" : "text-[#c7d1c5]"}>
                01 · CONNECT WALLET
              </span>
              {step1Done && <Check className="h-3.5 w-3.5 text-[#80ff00] shrink-0" />}
            </div>
            <p className="text-[11px] text-[#8a9488]">
              {step1Done ? "Connected" : "Sign in to derive your local automation wallet."}
            </p>
          </div>

          {!step1Done && onOpenWalletModal && (
            <button
              type="button"
              onClick={onOpenWalletModal}
              className={`${BTN_SM_HIGHLIGHT} w-full`}
            >
              Connect Wallet
            </button>
          )}
        </div>

        {/* Step 02: Fund & Deploy */}
        <div
          className={`rounded-[2px] border p-3 flex flex-col justify-between gap-2.5 ${cardStyle(2, step2Done)}`}
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 font-mono-num text-[10px] font-bold uppercase tracking-wider">
              <span className={step2Done ? "text-[#80ff00]" : "text-[#c7d1c5]"}>
                02 · FUND &amp; DEPLOY
              </span>
              {step2Done && <Check className="h-3.5 w-3.5 text-[#80ff00] shrink-0" />}
            </div>
            <p className="text-[11px] text-[#8a9488]">
              {step2Done
                ? `${strkBalance.toFixed(2)} STRK · Deployed`
                : !walletConnected
                  ? "Requires connected wallet"
                  : !burnerDeployed && strkBalance >= 0.25
                    ? `${strkBalance.toFixed(2)} STRK funded — ready to deploy.`
                    : !burnerDeployed
                      ? "Send ≥0.5 STRK to deploy"
                      : `Deposit STRK (floor: ${strkFloor})`}
            </p>
          </div>

          {!step2Done && walletConnected && (
            <div className="flex flex-wrap items-center gap-1.5">
              {!burnerDeployed && strkBalance >= 0.25 && onDeployWallet ? (
                <button
                  type="button"
                  onClick={onDeployWallet}
                  disabled={Boolean(busyAction)}
                  className={`${BTN_SM_HIGHLIGHT} flex-1`}
                >
                  {busyAction === "deploy" ? "Deploying..." : "Deploy Now"}
                </button>
              ) : context === "grind" && onGoToVault ? (
                <button
                  type="button"
                  onClick={onGoToVault}
                  className={`${BTN_SM_HIGHLIGHT} flex-1`}
                >
                  Open Wallet
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => copyAddress("step2")}
                  className={`${BTN_SM_HIGHLIGHT} flex-1 inline-flex items-center justify-center gap-1`}
                >
                  <Copy className="h-3 w-3" />
                  <span>{copiedStep === "step2" ? "Copied" : "Copy Address"}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Step 03: Send Games */}
        <div
          className={`rounded-[2px] border p-3 flex flex-col justify-between gap-2.5 ${cardStyle(3, step3Done)}`}
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 font-mono-num text-[10px] font-bold uppercase tracking-wider">
              <span className={step3Done ? "text-[#80ff00]" : "text-[#c7d1c5]"}>
                03 · SEND GAMES
              </span>
              {step3Done && <Check className="h-3.5 w-3.5 text-[#80ff00] shrink-0" />}
            </div>
            <p className="text-[11px] text-[#8a9488]">
              {step3Done
                ? ownedGamesCount > 0 && wholeDtickets > 0
                  ? `${ownedGamesCount} games · ${wholeDtickets} DTICKETs`
                  : ownedGamesCount > 0
                    ? `${ownedGamesCount} playable`
                    : `${wholeDtickets} DTICKETs ready`
                : walletConnected
                  ? "Transfer unplayed game NFTs or DTICKETs to your automation address"
                  : "Transfer unplayed game NFTs or DTICKETs"}
            </p>
          </div>

          {!step3Done && walletConnected && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => copyAddress("step3")}
                className={`${BTN_SM_SECONDARY} flex-1 inline-flex items-center justify-center gap-1`}
              >
                <Copy className="h-3 w-3" />
                <span>{copiedStep === "step3" ? "Copied" : "Copy Address"}</span>
              </button>
              {onRescanGames && (
                <button
                  type="button"
                  onClick={onRescanGames}
                  disabled={scanningGames}
                  className={`${BTN_SM_SECONDARY} inline-flex items-center justify-center gap-1`}
                >
                  <RefreshCw className={`h-3 w-3 ${scanningGames ? "animate-spin" : ""}`} />
                  <span>Rescan</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Step 04: Launch in Grind */}
        <div
          className={`rounded-[2px] border p-3 flex flex-col justify-between gap-2.5 ${cardStyle(4, false)}`}
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 font-mono-num text-[10px] font-bold uppercase tracking-wider">
              <span className="text-[#c7d1c5]">04 · LAUNCH IN GRIND</span>
            </div>
            <p className="text-[11px] text-[#8a9488]">
              {context === "grind" ? "Pick games below to start" : "Select games & press Start"}
            </p>
          </div>

          {context === "vault" && onGoToGrind && (
            <button
              type="button"
              onClick={onGoToGrind}
              disabled={!allReady}
              className={`${BTN_SM_HIGHLIGHT} w-full`}
            >
              Go to Grind
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
