import { useEffect, useState } from "react";
import type { OwnedGameToken, SurvivingRunToken, WalletProfile } from "../types/agent";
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
  wallet: WalletProfile;
  useMockData: boolean;
  strkFloor: number;
  heldBeastsCount: number;
  totalHeldGamesCount: number;
  beastBatchSize: number;
  ownedGames: OwnedGameToken[];
  survivingReturns: SurvivingRunToken[];
  busyAction: string | null;
  onDeployWallet: () => void;
  onRefreshOnChain: () => void;
  onUpdateDestination: (address: string) => void;
  onSweepBeasts: () => void;
  onReturnAllHeldGames: () => void;
  onReturnAllSurviving: () => void;
  onWithdrawAll: () => void;
  onExportBackup: (passphrase: string) => Promise<void>;
  onOpenWalletModal: () => void;
}

export function VaultView({
  wallet,
  useMockData,
  strkFloor,
  heldBeastsCount,
  totalHeldGamesCount,
  beastBatchSize,
  ownedGames,
  survivingReturns,
  busyAction,
  onDeployWallet,
  onRefreshOnChain,
  onUpdateDestination,
  onSweepBeasts,
  onReturnAllHeldGames,
  onReturnAllSurviving,
  onWithdrawAll,
  onExportBackup,
  onOpenWalletModal,
}: VaultViewProps) {
  const [copied, setCopied] = useState(false);
  const [withdrawConfirm, setWithdrawConfirm] = useState(false);
  const [destInput, setDestInput] = useState(wallet.destinationAddress);
  const [showExportPrompt, setShowExportPrompt] = useState(false);
  const [exportPass, setExportPass] = useState("");
  const [exportError, setExportError] = useState<string | null>(null);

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
              className={`${BTN_SM_HIGHLIGHT} shrink-0`}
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
        <div className="sharp-surface lg:col-span-7 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-[#80ff00]">
              STARKNET AUTOMATION ADDRESS
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider ${
                wallet.burnerDeployed
                  ? "border-[#80ff00]/40 bg-[#80ff00]/10 text-[#80ff00]"
                  : "border-amber-400/40 bg-amber-400/10 text-amber-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 ${
                  wallet.burnerDeployed ? "bg-[#80ff00]" : "bg-amber-400"
                }`}
              />
              {wallet.burnerDeployed ? "DEPLOYED ON MAINNET" : "NOT DEPLOYED"}
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
              SEND STRK &amp; GAME NFTS TO THIS AUTOMATION ADDRESS
            </div>
            {wallet.connected ? (
              <>
                <div className="flex items-center gap-2">
                  <div className="flex-1 rounded-[2px] border border-[#223320] bg-black px-3.5 py-2.5 font-mono-num text-xs text-[#f4f7f3] break-all">
                    {wallet.burnerAddress}
                  </div>
                  <button
                    type="button"
                    onClick={copyAddr}
                    className={`${BTN_SM_HIGHLIGHT} shrink-0 py-2.5`}
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>

                {!wallet.burnerDeployed && (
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
              <div className="flex items-center gap-2">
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
                  className={`${BTN_SM_HIGHLIGHT} shrink-0 py-2`}
                >
                  {busyAction === "verify_dest" ? "Checking..." : "Verify"}
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="card-surface p-3.5">
              <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                STRK BALANCE
              </div>
              <div className="mt-1 font-mono-num text-2xl font-bold text-[#f4f7f3]">
                {wallet.strkBalance.toFixed(2)}
              </div>
              <div className="mt-1 font-mono-num text-[10px] text-[#80ff00]">
                FLOOR: {strkFloor} STRK
              </div>
            </div>

            <div className="card-surface p-3.5 flex flex-col justify-between gap-2">
              <div>
                <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                  HELD GAMES
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono-num text-2xl font-bold text-[#80ff00]">
                    {ownedGames.length}
                  </span>
                  <span className="font-mono-num text-[10px] text-[#7a8478]">
                    UNPLAYED · {totalHeldGamesCount} TOTAL
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onReturnAllHeldGames}
                disabled={totalHeldGamesCount === 0 || !destReady || Boolean(busyAction)}
                className={BTN_SM_HIGHLIGHT}
              >
                {busyAction === "return_held_games"
                  ? "Returning Games..."
                  : `Return ${totalHeldGamesCount} Held Games`}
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

          {/* Emergency Withdraw All */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#ff4d4d]/35 bg-[#120606] px-4 py-3">
            <span className="text-xs text-[#e2c2c2]">
              Done grinding? Sweep every remaining STRK token, beast, and game NFT back to your destination account.
            </span>
            {!withdrawConfirm ? (
              <button
                type="button"
                onClick={() => setWithdrawConfirm(true)}
                disabled={!wallet.connected || !destReady || Boolean(busyAction)}
                className={BTN_SM_DANGER}
              >
                {busyAction === "withdraw" ? "Withdrawing..." : "Withdraw All"}
              </button>
            ) : (
              <div className="flex items-center gap-2">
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
        </div>

        {/* Right Custody Actions: Beast Batch Sweep + Surviving Leveling Skip Returns */}
        <div className="lg:col-span-5 space-y-5">
          {/* Batch Beast Sweep Card */}
          <div className="sharp-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-mono-num text-xs font-bold uppercase tracking-[0.16em] text-[#80ff00]">
                COLLECTED BEASTS (BATCH SWEEP)
              </h3>
              <span className="font-mono-num text-xs font-bold text-[#80ff00]">
                {heldBeastsCount} / {beastBatchSize}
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
                {heldBeastsCount >= beastBatchSize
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
                : `Sweep ${heldBeastsCount} Beasts Now (1 Multicall)`}
            </button>
          </div>

          {/* Surviving Runs Ready to Return */}
          <div className="sharp-surface p-5 space-y-4">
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
        </div>
      </div>
    </div>
  );
}
