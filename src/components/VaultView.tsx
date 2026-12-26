import { Check, ChevronDown, ChevronUp, Copy, Heart, X } from "lucide-react";
import { useEffect, useState } from "react";
import { DEV_TIP_ADDRESS, gameKey } from "../lib/contracts";
import { SITE_THEMES, type SiteTheme } from "../lib/theme";
import type { OwnedGameToken, SurvivingRunToken, WalletProfile } from "../types/agent";
import { DticketRedeemCard } from "./DticketRedeemCard";
import { PixelSnowCap } from "./FestiveDecor";
import { SetupChecklist } from "./SetupChecklist";
import { DungeonBadge, shortAddr } from "./ui/Badges";
import {
  BTN_CYAN,
  BTN_HIGHLIGHT,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_SM_DANGER,
  BTN_SM_HIGHLIGHT,
  BTN_SM_SECONDARY,
  INPUT_SHARP,
} from "./ui/styles";

interface VaultViewProps {
  theme: SiteTheme;
  onChangeTheme: (theme: SiteTheme) => void;
  wallet: WalletProfile;
  useMockData: boolean;
  strkFloor: number;
  heldBeastsCount: number;
  totalHeldGamesCount: number;
  beastBatchSize: number;
  ownedGames: OwnedGameToken[];
  survivingReturns: SurvivingRunToken[];
  busyAction: string | null;
  loadingChain?: boolean;
  runnerRunning?: boolean;
  scanningGames?: boolean;
  pendingClaimsCount?: number;
  pendingClaimsGamesCount?: number;
  scanningClaims?: boolean;
  claimingStatus?: string | null;
  onDeployWallet: () => void;
  onRefreshOnChain: () => void;
  onUpdateDestination: (address: string) => void;
  onSweepBeasts: () => void;
  onSweepSurvivor?: () => void;
  onReturnAllHeldGames: () => void;
  onReturnPlayableGames?: () => void;
  onReturnAllSurviving: () => void;
  onWithdrawAll: () => void;
  onSendDevTip: (amountStrk: number) => Promise<string>;
  onExportBackup: (passphrase: string) => Promise<void>;
  onOpenWalletModal: () => void;
  onScanOutstandingClaims?: () => void;
  onClaimAllOutstanding?: () => void;
  onGoToBeasts?: () => void;
  onRescanGames?: () => void;
  onGoToGrind?: () => void;
  onRedeemDtickets?: (count: number) => void;
}

export function VaultView({
  theme,
  onChangeTheme,
  wallet,
  useMockData,
  strkFloor,
  heldBeastsCount,
  totalHeldGamesCount,
  beastBatchSize,
  ownedGames,
  survivingReturns,
  busyAction,
  loadingChain = false,
  runnerRunning = false,
  scanningGames = false,
  pendingClaimsCount = 0,
  pendingClaimsGamesCount = 0,
  scanningClaims = false,
  claimingStatus = null,
  onDeployWallet,
  onRefreshOnChain,
  onUpdateDestination,
  onSweepBeasts,
  onSweepSurvivor,
  onReturnAllHeldGames,
  onReturnPlayableGames,
  onReturnAllSurviving,
  onWithdrawAll,
  onSendDevTip,
  onExportBackup,
  onOpenWalletModal,
  onScanOutstandingClaims,
  onClaimAllOutstanding,
  onGoToBeasts,
  onRescanGames,
  onGoToGrind,
  onRedeemDtickets,
}: VaultViewProps) {
  const [copied, setCopied] = useState(false);
  const [withdrawConfirm, setWithdrawConfirm] = useState(false);
  const [destInput, setDestInput] = useState(wallet.destinationAddress);
  const [showExportPrompt, setShowExportPrompt] = useState(false);
  const [exportPass, setExportPass] = useState("");
  const [exportError, setExportError] = useState<string | null>(null);
  const [showTipModal, setShowTipModal] = useState(false);
  const [tipAmountInput, setTipAmountInput] = useState("10");
  const [tipStep, setTipStep] = useState<"select" | "confirm" | "sent">("select");
  const [tipError, setTipError] = useState<string | null>(null);
  const [tipTxHash, setTipTxHash] = useState<string | null>(null);
  const [tipAddrCopied, setTipAddrCopied] = useState(false);
  const [showHeldDetails, setShowHeldDetails] = useState(false);

  const endedGamesCount = Math.max(0, totalHeldGamesCount - ownedGames.length);

  useEffect(() => {
    setDestInput(wallet.destinationAddress);
  }, [wallet.destinationAddress]);

  const copyAddr = () => {
    if (!wallet.burnerAddress) return;
    navigator.clipboard?.writeText(wallet.burnerAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const batchPct = Math.min(100, Math.round((heldBeastsCount / Math.max(beastBatchSize, 1)) * 100));
  const destReady =
    wallet.destinationStatus === "registry_verified" ||
    wallet.destinationStatus === "deployed_manual";
  const parsedTip = Number(tipAmountInput);
  const maxTipStrk = Math.max(0, +(wallet.strkBalance - 0.05).toFixed(4));
  const canSendFromAutomation =
    useMockData || (wallet.connected && wallet.burnerDeployed);
  const tipAmountValid =
    Number.isFinite(parsedTip) &&
    parsedTip > 0 &&
    parsedTip <= maxTipStrk;

  const openTipModal = () => {
    setTipStep("select");
    setTipError(null);
    setTipTxHash(null);
    setShowTipModal(true);
  };

  const copyTipAddress = () => {
    navigator.clipboard?.writeText(DEV_TIP_ADDRESS);
    setTipAddrCopied(true);
    setTimeout(() => setTipAddrCopied(false), 1600);
  };

  const handleConfirmTip = async () => {
    if (!Number.isFinite(parsedTip) || parsedTip <= 0) return;
    setTipError(null);
    try {
      const txHash = await onSendDevTip(parsedTip);
      setTipTxHash(txHash);
      setTipStep("sent");
    } catch (err) {
      setTipError(err instanceof Error ? err.message : "Tip transfer failed.");
    }
  };

  const handleConfirmExport = async () => {
    setExportError(null);
    if (!useMockData && exportPass.length < 4) {
      setExportError("Passphrase must be at least 4 characters.");
      return;
    }
    try {
      await onExportBackup(exportPass);
      setShowExportPrompt(false);
      setExportPass("");
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Failed to export backup.");
    }
  };

  return (
    <div className="space-y-6">
      {!useMockData && (
        <SetupChecklist
          context="vault"
          walletConnected={wallet.connected}
          burnerDeployed={wallet.burnerDeployed}
          burnerAddress={wallet.burnerAddress}
          strkBalance={wallet.strkBalance}
          strkFloor={strkFloor}
          dticketBalance={wallet.dticketBalance}
          ownedGamesCount={ownedGames.length}
          destinationReady={destReady}
          loadingChain={loadingChain}
          runnerRunning={runnerRunning}
          busyAction={busyAction}
          scanningGames={scanningGames}
          onOpenWalletModal={onOpenWalletModal}
          onDeployWallet={onDeployWallet}
          onRescanGames={onRescanGames}
          onGoToGrind={onGoToGrind}
        />
      )}

      {/* Architecture Banner */}
      <div className="sharp-surface p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="font-mono-num text-[11px] font-bold uppercase tracking-[0.16em] text-[#80ff00]">
              NON-CUSTODIAL AUTOMATION WALLET
            </div>
            <p className="text-xs text-[#98a296] max-w-2xl leading-relaxed">
              Signing in spins up an automation wallet only you can access. Others can still send games to it, but cannot execute automation. Keep this tab open while running, and withdraw 100% of remaining STRK, beasts, and game NFTs anytime.
            </p>
          </div>
          {wallet.connected && (
            <button
              type="button"
              onClick={() => {
                if (useMockData) {
                  onExportBackup("demo");
                } else {
                  setExportError(null);
                  setShowExportPrompt((v) => !v);
                }
              }}
              className={`${BTN_SM_HIGHLIGHT} w-full sm:w-auto shrink-0`}
            >
              {wallet.backupExported ? "Backup Exported" : "Export Encrypted Backup"}
            </button>
          )}
        </div>

        {showExportPrompt && !useMockData && (
          <div className="card-surface p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              type="password"
              value={exportPass}
              onChange={(e) => setExportPass(e.target.value)}
              placeholder="Set encryption passphrase (min 4 chars)"
              className={`${INPUT_SHARP} sm:max-w-xs`}
            />
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleConfirmExport} className={BTN_SM_HIGHLIGHT}>
                Download .json
              </button>
              <button
                type="button"
                onClick={() => setShowExportPrompt(false)}
                className={BTN_SM_SECONDARY}
              >
                Cancel
              </button>
            </div>
            {exportError && (
              <span className="font-mono-num text-[11px] text-[#ff7070]">{exportError}</span>
            )}
          </div>
        )}
      </div>

      {/* Identity & Funding Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Automation Deposit & Balances Card */}
        <div className="sharp-surface relative lg:col-span-7 p-4 sm:p-5 space-y-5">
          {theme === "christmas" && (
            <PixelSnowCap variant="wide" alignClass="left-5" />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-[#80ff00]">
              STARKNET AUTOMATION ADDRESS
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider ${
                loadingChain
                  ? "border-[#2a3f28] bg-[#0a120a] text-[#80ff00] animate-pulse"
                  : wallet.burnerDeployed
                    ? "border-[#80ff00]/40 bg-[#80ff00]/10 text-[#80ff00]"
                    : "border-amber-400/40 bg-amber-400/10 text-amber-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 ${
                  loadingChain
                    ? "bg-[#80ff00]"
                    : wallet.burnerDeployed
                      ? "bg-[#80ff00]"
                      : "bg-amber-400"
                }`}
              />
              {loadingChain
                ? "SYNCING..."
                : wallet.burnerDeployed
                  ? "DEPLOYED ON MAINNET"
                  : "NOT DEPLOYED"}
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
              SEND STRK, DTICKETS &amp; GAME NFTS TO THIS AUTOMATION ADDRESS
            </div>
            {wallet.connected ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex-1 rounded-[2px] border border-[#223320] bg-black px-3.5 py-2.5 font-mono-num text-xs text-[#f4f7f3] break-all">
                    {wallet.burnerAddress}
                  </div>
                  <button
                    type="button"
                    onClick={copyAddr}
                    className={`${BTN_SM_HIGHLIGHT} w-full sm:w-auto shrink-0 py-2.5`}
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>

                {!loadingChain && !wallet.burnerDeployed && (
                  <div className="card-surface p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-amber-400/35">
                    <div className="text-xs text-[#c7d1c5]">
                      This Starknet account is counterfactual until deployed once on-chain (~0.3 STRK gas).{" "}
                      {wallet.strkBalance < 0.25 && (
                        <span className="text-amber-300">
                          Deposit at least 0.5-1 STRK first.
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={onDeployWallet}
                      disabled={Boolean(busyAction) || wallet.strkBalance < 0.25}
                      className={`${BTN_PRIMARY} shrink-0`}
                    >
                      {busyAction === "deploy" ? "Deploying..." : "Deploy Automation Wallet"}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-dashed border-[#2a3f28] bg-black px-4 py-3.5">
                <span className="text-xs text-[#98a296]">
                  Connect your EVM or Starknet wallet to generate your local automation address.
                </span>
                <button type="button" onClick={onOpenWalletModal} className={BTN_PRIMARY}>
                  Connect Wallet
                </button>
              </div>
            )}
          </div>

          {/* Destination Loot Survivor Starknet Address Verification */}
          {wallet.connected && (
            <div className="card-surface p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#8a9488]">
                  DESTINATION LOOT SURVIVOR ACCOUNT (RECEIVES BEASTS &amp; RETURNS)
                </span>
                <span
                  className={`rounded-[2px] border px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider ${
                    wallet.destinationStatus === "registry_verified"
                      ? "border-[#80ff00]/50 bg-[#80ff00]/12 text-[#80ff00]"
                      : wallet.destinationStatus === "deployed_manual"
                        ? "border-[#80ff00]/35 bg-[#80ff00]/8 text-[#bfff7f]"
                        : "border-[#ff4d4d]/45 bg-[#ff4d4d]/10 text-[#ff7070]"
                  }`}
                >
                  {wallet.destinationStatus === "registry_verified"
                    ? "VERIFIED LS GAME ACCOUNT"
                    : wallet.destinationStatus === "deployed_manual"
                      ? "DEPLOYED STARKNET ACCOUNT"
                      : wallet.destinationStatus === "invalid"
                        ? "UNDEPLOYED OR INVALID: BLOCKED"
                        : "NOT SET"}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  type="text"
                  value={destInput}
                  onChange={(e) => setDestInput(e.target.value)}
                  placeholder="0x... your Loot Survivor Starknet account address"
                  className={INPUT_SHARP}
                />
                <button
                  type="button"
                  onClick={() => onUpdateDestination(destInput)}
                  disabled={Boolean(busyAction)}
                  className={`${BTN_SM_HIGHLIGHT} w-full sm:w-auto shrink-0 py-2`}
                >
                  {busyAction === "verify_dest" ? "Checking..." : "Verify"}
                </button>
              </div>
            </div>
          )}

          {wallet.connected && wallet.dticketBalance > 0 && onRedeemDtickets && (
            <DticketRedeemCard
              dticketBalance={wallet.dticketBalance}
              burnerDeployed={wallet.burnerDeployed}
              busyAction={busyAction}
              onRedeem={onRedeemDtickets}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="card-surface p-3.5">
              <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                STRK BALANCE
              </div>
              {loadingChain ? (
                <div className="mt-2 font-mono-num text-sm font-semibold text-[#8a9488] animate-pulse">
                  Fetching...
                </div>
              ) : (
                <div className="mt-1 font-mono-num text-2xl font-bold text-[#f4f7f3]">
                  {wallet.strkBalance.toFixed(2)}
                </div>
              )}
              <div className="mt-1 font-mono-num text-[10px] text-[#80ff00]">
                FLOOR: {strkFloor} STRK
              </div>
            </div>

            <div className="card-surface p-3.5 flex flex-col justify-between gap-2">
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                    HELD GAMES
                  </span>
                  {!loadingChain && totalHeldGamesCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowHeldDetails((v) => !v)}
                      className="inline-flex items-center gap-0.5 font-mono-num text-[10px] font-semibold text-[#80ff00] hover:underline cursor-pointer"
                    >
                      <span>{showHeldDetails ? "Hide" : "Details"}</span>
                      {showHeldDetails ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </button>
                  )}
                </div>
                {loadingChain ? (
                  <div className="mt-2 font-mono-num text-sm font-semibold text-[#8a9488] animate-pulse">
                    Fetching...
                  </div>
                ) : (
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono-num text-2xl font-bold text-[#80ff00]">
                      {ownedGames.length}
                    </span>
                    <span className="font-mono-num text-[10px] text-[#7a8478]">
                      PLAYABLE · {endedGamesCount} ENDED
                    </span>
                  </div>
                )}
                {!loadingChain && totalHeldGamesCount >= 200 && (
                  <p className="mt-1.5 font-mono-num text-[10px] leading-snug text-amber-300/85">
                    {totalHeldGamesCount} NFTs held · scans are cached locally — set a custom RPC in Strategy or return old games for faster sync.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onReturnAllHeldGames}
                disabled={loadingChain || totalHeldGamesCount === 0 || !destReady || Boolean(busyAction)}
                className={BTN_SM_HIGHLIGHT}
              >
                {loadingChain
                  ? "Syncing..."
                  : busyAction === "return_held_games"
                    ? "Returning Games..."
                    : `Return All (${totalHeldGamesCount})`}
              </button>
            </div>

            <div className="card-surface p-3.5 space-y-2">
              <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                SIGNER WALLET
              </div>
              <div className="font-mono-num text-sm font-bold text-[#f4f7f3]">
                {wallet.connected ? shortAddr(wallet.signerAddress, 8, 5) : "NOT CONNECTED"}
              </div>
              <button type="button" onClick={onOpenWalletModal} className={BTN_SM_SECONDARY}>
                {wallet.connected ? "Manage Session" : "Connect"}
              </button>
            </div>
          </div>

          {showHeldDetails && totalHeldGamesCount > 0 && (
            <div className="card-surface p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#182218] pb-2.5">
                <div>
                  <div className="font-mono-num text-[10px] font-bold uppercase tracking-[0.14em] text-[#80ff00]">
                    HELD GAME NFTS
                  </div>
                  <div className="font-mono-num text-[10px] text-[#8a9488] mt-0.5">
                    {ownedGames.length} PLAYABLE · {endedGamesCount} ENDED
                  </div>
                </div>
                {onReturnPlayableGames && (
                  <button
                    type="button"
                    onClick={onReturnPlayableGames}
                    disabled={ownedGames.length === 0 || !destReady || Boolean(busyAction)}
                    className={BTN_SM_SECONDARY}
                  >
                    {busyAction === "return_playable_games"
                      ? "Returning Playable..."
                      : `Return Playable Only (${ownedGames.length})`}
                  </button>
                )}
              </div>

              {ownedGames.length > 0 ? (
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {ownedGames.map((g) => {
                    const dot =
                      g.dungeon === "lootBag"
                        ? "bg-[#80ff00]"
                        : g.dungeon === "abstract"
                          ? "bg-purple-400"
                          : "bg-amber-400";
                    const label =
                      g.dungeon === "lootBag"
                        ? g.bagId
                          ? `Loot Bag #${g.bagId}`
                          : "Loot Dungeon"
                        : g.dungeon === "abstract"
                          ? "Abstract Dungeon"
                          : "Beast Mode";
                    return (
                      <div
                        key={gameKey(g)}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-[2px] border border-[#1a2619] bg-black px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`h-1.5 w-1.5 shrink-0 ${dot}`} />
                          <span className="truncate font-medium text-[#f4f7f3]">{label}</span>
                          <span className="font-mono-num text-[10px] text-[#636e62] shrink-0">
                            #{g.tokenId}
                          </span>
                        </div>
                        {g.moves !== undefined && g.moves > 0 ? (
                          <span className="rounded-[2px] border border-amber-400/45 bg-amber-400/12 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-amber-300 shrink-0">
                            {g.currentLevel ? `LV.${g.currentLevel} · ` : ""}
                            {g.moves}m
                          </span>
                        ) : (
                          <span className="rounded-[2px] border border-[#1e2d1d] bg-[#070b07] px-1.5 py-0.5 font-mono-num text-[9px] font-semibold uppercase tracking-wider text-[#80ff00] shrink-0">
                            NEW
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-[2px] border border-dashed border-[#20301e] bg-black py-4 text-center text-xs text-[#7a8478]">
                  No playable or unplayed games held.
                </div>
              )}

              {endedGamesCount > 0 && (
                <p className="font-mono-num text-[10px] leading-relaxed text-[#7a8478]">
                  {endedGamesCount} ended game NFT{endedGamesCount > 1 ? "s" : ""} remain in the automation wallet as finished run trophies. Any with unclaimed beasts appear under &ldquo;Unclaimed beasts in finished runs&rdquo;.
                </p>
              )}
            </div>
          )}

          {/* Emergency Withdraw All */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 rounded-[2px] border border-[#ff4d4d]/35 bg-[#120606] px-4 py-3">
            <span className="text-xs text-[#e2c2c2]">
              Done grinding? Sweep every remaining STRK, DTICKET, SURVIVOR, beast, and game NFT back to your destination account.
            </span>
            {!withdrawConfirm ? (
              <button
                type="button"
                onClick={() => setWithdrawConfirm(true)}
                disabled={!wallet.connected || !destReady || Boolean(busyAction)}
                className={`${BTN_SM_DANGER} w-full sm:w-auto shrink-0`}
              >
                {busyAction === "withdraw" ? "Withdrawing..." : "Withdraw All"}
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setWithdrawConfirm(false)}
                  className={BTN_SM_SECONDARY}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWithdrawConfirm(false);
                    onWithdrawAll();
                  }}
                  className="rounded-[2px] bg-[#ff4d4d] px-3 py-1.5 font-mono-num text-[11px] font-bold uppercase tracking-wider text-black hover:bg-[#ff6666] cursor-pointer"
                >
                  Confirm Full Sweep
                </button>
              </div>
            )}
          </div>

          {/* Optional Tip Developer Strip */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 rounded-[2px] border border-[#1a2619] bg-black/75 px-4 py-3">
            <div>
              <div className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#80ff00]">
                SUPPORT LS GRINDER
              </div>
              <p className="mt-0.5 text-xs text-[#98a296]">
                Optional STRK tip for the LS Grinder developer (separate from djizus/ls-agent).
              </p>
            </div>
            <button
              type="button"
              onClick={openTipModal}
              disabled={Boolean(busyAction)}
              className={`${BTN_SM_HIGHLIGHT} inline-flex items-center justify-center gap-1.5 w-full sm:w-auto shrink-0`}
            >
              <Heart className="h-3.5 w-3.5" />
              <span>Tip Developer</span>
            </button>
          </div>
        </div>

        {/* Right Custody Actions: Beast Batch Sweep + Surviving Leveling Skip Returns */}
        <div className="lg:col-span-5 space-y-5">
          {/* Outstanding Beast Claims Alert / Scanner */}
          {wallet.connected && !useMockData && (
            <div
              className={`sharp-surface p-4 sm:p-5 space-y-3 ${
                pendingClaimsCount > 0 ? "border-amber-400/55" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-[#80ff00]">
                  Unclaimed beasts in finished runs
                </h3>
                {pendingClaimsCount > 0 && (
                  <span className="rounded-[2px] border border-amber-400/50 bg-amber-400/14 px-2 py-0.5 font-mono-num text-[10px] font-bold text-amber-300">
                    {pendingClaimsCount} READY
                  </span>
                )}
              </div>
              <p className="text-xs text-[#98a296]">
                {pendingClaimsCount > 0 ? (
                  `${pendingClaimsCount} unclaimed beast${pendingClaimsCount > 1 ? "s" : ""} found across ${pendingClaimsGamesCount} ended run${pendingClaimsGamesCount > 1 ? "s" : ""}. Mint them so you don't lose caught beasts.`
                ) : scanningClaims ? (
                  <span className="font-mono-num text-[#80ff00] animate-pulse">
                    Fetching ended runs &amp; checking for unclaimed beasts...
                  </span>
                ) : (
                  "Scan ended game NFTs in your automation wallet for any unminted or yoinkable beasts."
                )}
              </p>
              {claimingStatus && (
                <div className="rounded-[2px] border border-[#80ff00]/35 bg-[#0a140a] px-2.5 py-1.5 font-mono-num text-[10px] text-[#80ff00]">
                  {claimingStatus}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {pendingClaimsCount > 0 && onClaimAllOutstanding && (
                  <button
                    type="button"
                    onClick={onClaimAllOutstanding}
                    disabled={!wallet.burnerDeployed || Boolean(claimingStatus) || Boolean(busyAction)}
                    className={`${BTN_PRIMARY} flex-1`}
                  >
                    {claimingStatus ? "Claiming..." : `Claim All (${pendingClaimsCount})`}
                  </button>
                )}
                {onScanOutstandingClaims && (
                  <button
                    type="button"
                    onClick={onScanOutstandingClaims}
                    disabled={scanningClaims || Boolean(claimingStatus)}
                    className={BTN_SM_SECONDARY}
                  >
                    {scanningClaims ? "Scanning..." : "Scan Now"}
                  </button>
                )}
                {pendingClaimsCount > 0 && onGoToBeasts && (
                  <button
                    type="button"
                    onClick={onGoToBeasts}
                    className={BTN_SM_HIGHLIGHT}
                  >
                    View in Beasts
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Batch Beast Sweep Card */}
          <div className="sharp-surface relative p-4 sm:p-5 space-y-4">
            {theme === "christmas" && <PixelSnowCap variant="corner-left" />}
            <div className="flex items-center justify-between">
              <h3 className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-[#80ff00]">
                COLLECTED BEASTS (BATCH SWEEP)
              </h3>
              <span className="font-mono-num text-xs font-bold text-[#80ff00]">
                {loadingChain && heldBeastsCount === 0
                  ? "Fetching..."
                  : `${heldBeastsCount} / ${beastBatchSize}`}
              </span>
            </div>

            <div className="space-y-2">
              <div className="h-2.5 w-full overflow-hidden border border-[#223320] bg-black">
                <div
                  className="h-full bg-[#80ff00] transition-all duration-500"
                  style={{ width: `${batchPct}%` }}
                />
              </div>
              <p className="text-xs text-[#98a296]">
                {loadingChain && heldBeastsCount === 0
                  ? "Fetching beast holdings from Starknet..."
                  : heldBeastsCount >= beastBatchSize
                    ? "Batch threshold reached. Ready for single-tx multicall sweep."
                    : `Holding ${heldBeastsCount} beasts in your automation wallet to save gas. Auto-sweeps at ${beastBatchSize}.`}
              </p>
            </div>

            <button
              type="button"
              onClick={onSweepBeasts}
              disabled={heldBeastsCount === 0 || !destReady || Boolean(busyAction)}
              className={`${BTN_HIGHLIGHT} w-full`}
            >
              {busyAction === "sweep"
                ? "Sweeping Beasts..."
                : wallet.survivorBalance > 0 && heldBeastsCount > 0
                  ? `Sweep ${heldBeastsCount} Beasts + ${wallet.survivorBalance.toFixed(2)} SURVIVOR`
                  : `Sweep ${heldBeastsCount} Beasts Now (1 Multicall)`}
            </button>
          </div>

          {/* SURVIVOR Token Rewards Card */}
          <div className="sharp-surface p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-[#80ff00]">
                SURVIVOR REWARDS
              </h3>
              <span
                className={`font-mono-num text-xs font-bold ${
                  wallet.survivorBalance > 0 ? "text-[#80ff00]" : "text-[#8a9488]"
                }`}
              >
                {loadingChain && wallet.survivorBalance === 0
                  ? "Fetching..."
                  : `${wallet.survivorBalance.toFixed(2)} SURVIVOR`}
              </span>
            </div>
            <p className="text-xs text-[#98a296]">
              Earned automatically when claiming Beast Mode captures. Included in beast sweeps and Withdraw All.
            </p>
            {wallet.survivorBalance > 0 && onSweepSurvivor && (
              <button
                type="button"
                onClick={onSweepSurvivor}
                disabled={!destReady || Boolean(busyAction)}
                className={`${BTN_SM_HIGHLIGHT} w-full`}
              >
                {busyAction === "sweep_survivor"
                  ? "Sending SURVIVOR..."
                  : `Send ${wallet.survivorBalance.toFixed(2)} SURVIVOR to Account`}
              </button>
            )}
          </div>

          {/* Surviving Runs Ready to Return */}
          <div className="sharp-surface p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-sky-300">
                SURVIVING RUNS READY TO RETURN
              </h3>
              <span className="rounded-[2px] border border-sky-400/40 bg-sky-400/12 px-2 py-0.5 font-mono-num text-[11px] font-bold text-sky-300">
                {survivingReturns.length}
              </span>
            </div>

            {survivingReturns.length === 0 ? (
              <div className="rounded-[2px] border border-dashed border-[#243622] bg-black py-6 text-center text-xs text-[#737e71]">
                No paused surviving runs awaiting transfer.
              </div>
            ) : (
              <div className="space-y-2">
                {survivingReturns.map((run) => (
                  <div
                    key={run.gameId}
                    className="card-surface flex items-center justify-between gap-2 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-xs font-bold text-[#f4f7f3]">
                          #{run.gameId}
                        </span>
                        <DungeonBadge dungeon={run.dungeon} bagId={run.bagId} />
                      </div>
                      <div className="mt-0.5 font-mono-num text-[11px] text-[#8a9488]">
                        LV.{run.level} · {run.hp}/{run.maxHp} HP · {run.gold}G
                      </div>
                    </div>
                    <span className="font-mono-num text-[11px] text-sky-300 font-medium shrink-0">
                      {run.reachedAt}
                    </span>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={onReturnAllSurviving}
                  disabled={!destReady || Boolean(busyAction)}
                  className={`${BTN_CYAN} w-full mt-2`}
                >
                  {busyAction === "return_runs"
                    ? "Returning NFTs..."
                    : `Return All ${survivingReturns.length} Surviving NFTs`}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onRefreshOnChain}
              disabled={!wallet.connected || Boolean(busyAction)}
              className={`${BTN_SECONDARY} w-full`}
            >
              {busyAction === "refresh"
                ? "Refreshing On-Chain State..."
                : "Refresh On-Chain Balances"}
            </button>
          </div>

          {/* Site Theme Selector */}
          <div className="sharp-surface relative p-4 sm:p-5 space-y-3">
            {theme === "christmas" && <PixelSnowCap variant="short" />}
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-[#80ff00]">
                SITE THEME
              </h3>
              <span className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                SEASONAL
              </span>
            </div>
            <p className="text-xs text-[#98a296]">
              {SITE_THEMES.find((t) => t.id === theme)?.description}
            </p>
            <select
              aria-label="Site theme"
              value={theme}
              onChange={(e) => onChangeTheme(e.target.value as SiteTheme)}
              className="w-full rounded-[2px] border border-[#223320] bg-black px-3 py-2 font-mono-num text-xs text-[#f4f7f3] focus:border-[#80ff00] focus:outline-none cursor-pointer"
            >
              {SITE_THEMES.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Tip Developer Confirmation Modal */}
      {showTipModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm"
          onClick={() => {
            if (busyAction !== "tip") setShowTipModal(false);
          }}
        >
          <div
            className="sharp-surface w-full max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#182218] pb-3.5">
              <div>
                <div className="font-mono-num text-[10px] font-bold uppercase tracking-[0.16em] text-[#80ff00]">
                  OPTIONAL STRK TIP
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-[#f4f7f3]">
                  Tip LS Grinder Developer
                </h3>
              </div>
              <button
                type="button"
                disabled={busyAction === "tip"}
                onClick={() => setShowTipModal(false)}
                aria-label="Close tip modal"
                className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-[#223320] bg-black text-[#98a296] hover:border-[#80ff00] hover:text-[#f4f7f3] disabled:opacity-40 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {tipStep === "select" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between font-mono-num text-[10px] uppercase tracking-wider text-[#8a9488]">
                    <span>SELECT TIP AMOUNT (STRK)</span>
                    <span className="text-[#c7d1c5]">
                      BAL: {wallet.strkBalance.toFixed(2)} STRK
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[5, 15, 50].map((amt) => {
                      const active = Number(tipAmountInput) === amt;
                      return (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => {
                            setTipAmountInput(String(amt));
                            setTipError(null);
                          }}
                          className={`rounded-[2px] border px-3 py-2 font-mono-num text-xs font-bold transition-colors cursor-pointer ${
                            active
                              ? "border-[#80ff00]/75 bg-[#0b150b] text-[#80ff00]"
                              : "border-[#1a2619] bg-black text-[#c7d1c5] hover:border-[#2e442c]"
                          }`}
                        >
                          {amt} STRK
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0.1}
                      step="any"
                      value={tipAmountInput}
                      onChange={(e) => {
                        setTipAmountInput(e.target.value);
                        setTipError(null);
                      }}
                      placeholder="Custom amount"
                      className={INPUT_SHARP}
                    />
                    <span className="font-mono-num text-xs font-semibold text-[#8a9488] shrink-0">
                      STRK
                    </span>
                  </div>
                </div>

                {!canSendFromAutomation ? (
                  <div className="rounded-[2px] border border-amber-400/35 bg-amber-400/8 px-3 py-2 text-[11px] text-amber-200">
                    Connect and deploy your Automation Wallet to send directly from here, or copy the address below to tip from any Starknet wallet.
                  </div>
                ) : (
                  Number.isFinite(parsedTip) &&
                  parsedTip > maxTipStrk && (
                    <div className="rounded-[2px] border border-amber-400/35 bg-amber-400/8 px-3 py-2 text-[11px] text-amber-200">
                      Exceeds available balance (keeps 0.05 STRK gas reserve; max {maxTipStrk.toFixed(2)} STRK).
                    </div>
                  )
                )}

                <div className="card-surface p-3 space-y-1.5">
                  <div className="flex items-center justify-between font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                    <span>DEVELOPER STARKNET ADDRESS</span>
                    <button
                      type="button"
                      onClick={copyTipAddress}
                      className="inline-flex items-center gap-1 text-[#80ff00] hover:underline cursor-pointer"
                    >
                      {tipAddrCopied ? (
                        <>
                          <Check className="h-3 w-3" />
                          <span>COPIED</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>COPY</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="break-all font-mono-num text-[11px] text-[#c7d1c5]">
                    {DEV_TIP_ADDRESS}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowTipModal(false)}
                    className={BTN_SECONDARY}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!canSendFromAutomation || !tipAmountValid}
                    onClick={() => {
                      setTipError(null);
                      setTipStep("confirm");
                    }}
                    className={BTN_PRIMARY}
                  >
                    Review Tip
                  </button>
                </div>
              </div>
            )}

            {tipStep === "confirm" && (
              <div className="space-y-4">
                <div className="rounded-[2px] border border-[#80ff00]/45 bg-[#0a140a] p-4 space-y-2">
                  <div className="font-display text-sm font-bold text-[#f4f7f3]">
                    Are you sure you want to tip {parsedTip} STRK from your Automation Wallet?
                  </div>
                  <p className="text-xs text-[#98a296]">
                    This transfers {parsedTip} STRK on Starknet Mainnet directly to the LS Grinder developer address below.
                  </p>
                </div>

                <div className="card-surface p-3 space-y-2 font-mono-num text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#7a8478]">AMOUNT</span>
                    <span className="font-bold text-[#80ff00]">{parsedTip} STRK</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#7a8478]">EST. REMAINING BAL</span>
                    <span className="text-[#f4f7f3]">
                      {Math.max(0, wallet.strkBalance - parsedTip).toFixed(2)} STRK
                    </span>
                  </div>
                  <div className="border-t border-[#162115] pt-2">
                    <div className="text-[10px] text-[#7a8478]">RECIPIENT</div>
                    <div className="mt-0.5 break-all text-[#c7d1c5]">{DEV_TIP_ADDRESS}</div>
                  </div>
                </div>

                {tipError && (
                  <div className="rounded-[2px] border border-[#ff4d4d]/50 bg-[#160606] px-3 py-2 text-xs text-[#ff8888]">
                    {tipError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busyAction === "tip"}
                    onClick={() => setTipStep("select")}
                    className={BTN_SECONDARY}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === "tip"}
                    onClick={handleConfirmTip}
                    className={BTN_PRIMARY}
                  >
                    {busyAction === "tip" ? "Sending Tip..." : `Confirm & Send ${parsedTip} STRK`}
                  </button>
                </div>
              </div>
            )}

            {tipStep === "sent" && (
              <div className="space-y-4">
                <div className="rounded-[2px] border border-[#80ff00]/55 bg-[#0b150b] p-4 space-y-1.5">
                  <div className="font-display text-base font-bold text-[#80ff00]">
                    Tip Sent. Thank you!
                  </div>
                  <p className="text-xs text-[#c7d1c5]">
                    Your {parsedTip} STRK contribution to LS Grinder has been confirmed.
                  </p>
                  {tipTxHash && tipTxHash !== "0xmocktip" && (
                    <div className="pt-1 font-mono-num text-[11px] text-[#98a296] break-all">
                      TX: {tipTxHash}
                    </div>
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowTipModal(false)}
                    className={BTN_PRIMARY}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
