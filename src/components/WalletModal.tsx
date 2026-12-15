import { X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  discoverEvmWallets,
  discoverStarknetWallets,
  type DiscoveredEvmWallet,
} from "../lib/walletAuth";
import type { WalletProfile } from "../types/agent";
import { BTN_PRIMARY, BTN_SM_DANGER, BTN_SM_HIGHLIGHT, BTN_SM_SECONDARY, INPUT_SHARP } from "./ui/styles";

interface WalletModalProps {
  open: boolean;
  wallet: WalletProfile;
  useMockData: boolean;
  busyLabel: string | null;
  errorMsg: string | null;
  onClose: () => void;
  onOpenWalletTab: () => void;
  onConnectEvm: (wallet: DiscoveredEvmWallet) => Promise<void>;
  onConnectStarknet: (walletId: "argentX" | "braavos") => Promise<void>;
  onImportBackup: (jsonText: string, passphrase: string) => Promise<void>;
  onDisconnect: () => void;
}

export function WalletModal({
  open,
  wallet,
  useMockData,
  busyLabel,
  errorMsg,
  onClose,
  onOpenWalletTab,
  onConnectEvm,
  onConnectStarknet,
  onImportBackup,
  onDisconnect,
}: WalletModalProps) {
  const [evmWallets, setEvmWallets] = useState<DiscoveredEvmWallet[]>([]);
  const [starknetWallets, setStarknetWallets] = useState<
    { id: "argentX" | "braavos"; name: string; detected: boolean; icon?: string }[]
  >([]);
  const [showImport, setShowImport] = useState(false);
  const [backupJson, setBackupJson] = useState("");
  const [backupFileName, setBackupFileName] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<"automation" | "destination" | null>(null);

  const copyValue = (field: "automation" | "destination", text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedField(field);
    setTimeout(() => {
      setCopiedField((prev) => (prev === field ? null : prev));
    }, 1600);
  };

  useEffect(() => {
    if (!open) return;
    setLocalError(null);
    discoverEvmWallets().then(setEvmWallets);
    setStarknetWallets(discoverStarknetWallets());
  }, [open]);

  if (!open) return null;

  const displayError = localError || errorMsg;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setBackupJson(String(reader.result ?? ""));
    reader.readAsText(file);
  };

  const handleRestore = async () => {
    setLocalError(null);
    if (!backupJson) {
      setLocalError("Choose an encrypted backup JSON file first.");
      return;
    }
    if (!passphrase) {
      setLocalError("Enter the backup passphrase.");
      return;
    }
    await onImportBackup(backupJson, passphrase);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-black/85 backdrop-blur-sm" onClick={onClose} />
      <div className="sharp-surface relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-[#182218] pb-4">
          <div>
            <div className="font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] text-[#80ff00]">
              {wallet.connected && !useMockData
                ? "LIVE SESSION ACTIVE"
                : wallet.connected
                  ? "MOCK DEMO SESSION"
                  : "WALLET AUTHENTICATION"}
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-[#f4f7f3]">
              {wallet.connected ? "Connected Identity" : "Connect Your Wallet"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] border border-[#223320] bg-black p-1.5 text-[#8a9488] hover:border-[#80ff00] hover:text-[#80ff00] cursor-pointer"
            aria-label="Close wallet dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Security Architecture Callout */}
        <div className="card-surface p-3.5 text-xs space-y-1.5">
          <div className="font-mono-num text-[11px] font-bold uppercase tracking-wider text-[#80ff00]">
            HOW YOUR AUTOMATION WALLET WORKS
          </div>
          <p className="leading-relaxed text-[#98a296]">
            Signing a free message derives a Starknet automation wallet inside your browser&apos;s IndexedDB. With an EVM wallet, we also auto-derive and verify your official Loot Survivor Starknet Game Account on-chain.
          </p>
        </div>

        {busyLabel && (
          <div className="rounded-[2px] border border-[#80ff00]/50 bg-[#80ff00]/10 px-3.5 py-2.5 font-mono-num text-xs font-semibold text-[#80ff00]">
            {busyLabel}
          </div>
        )}

        {displayError && (
          <div className="rounded-[2px] border border-[#ff4d4d]/55 bg-[#1a0707] px-3.5 py-2.5 text-xs text-[#ff8888]">
            {displayError}
          </div>
        )}

        {wallet.connected && !useMockData ? (
          <div className="space-y-4">
            <div className="card-surface p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono-num text-[11px] text-[#8a9488]">
                  SIGNER ({wallet.signerProvider})
                </span>
                <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#80ff00]">
                  AUTHENTICATED
                </span>
              </div>
              <div className="font-mono-num text-xs text-[#f4f7f3] break-all bg-black rounded-[2px] px-3 py-2 border border-[#1f2e1e]">
                {wallet.signerAddress}
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-num text-[11px] text-[#8a9488]">
                    AUTOMATION ADDRESS
                  </span>
                  <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#80ff00]">
                    {wallet.burnerDeployed ? "DEPLOYED" : "SEND STRK & GAMES HERE"}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex-1 font-mono-num text-xs text-[#80ff00] break-all bg-black rounded-[2px] px-3 py-2 border border-[#1f2e1e]">
                    {wallet.burnerAddress}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyValue("automation", wallet.burnerAddress)}
                    className={`${BTN_SM_HIGHLIGHT} w-full sm:w-auto shrink-0 py-2`}
                  >
                    {copiedField === "automation" ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-num text-[11px] text-[#8a9488]">
                    DESTINATION (LOOT SURVIVOR GAME ACCOUNT)
                  </span>
                  <span
                    className={`font-mono-num text-[10px] font-bold uppercase tracking-wider ${
                      wallet.destinationStatus === "registry_verified"
                        ? "text-[#80ff00]"
                        : wallet.destinationStatus === "deployed_manual"
                          ? "text-[#bfff7f]"
                          : wallet.destinationStatus === "invalid"
                            ? "text-[#ff7070]"
                            : "text-[#8a9488]"
                    }`}
                  >
                    {wallet.destinationStatus === "registry_verified"
                      ? "VERIFIED LS ACCOUNT"
                      : wallet.destinationStatus === "deployed_manual"
                        ? "DEPLOYED ACCOUNT"
                        : wallet.destinationStatus === "invalid"
                          ? "INVALID ADDRESS"
                          : "NOT SET"}
                  </span>
                </div>
                {wallet.destinationAddress ? (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex-1 font-mono-num text-xs text-[#f4f7f3] break-all bg-black rounded-[2px] px-3 py-2 border border-[#1f2e1e]">
                      {wallet.destinationAddress}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyValue("destination", wallet.destinationAddress)}
                      className={`${BTN_SM_HIGHLIGHT} w-full sm:w-auto shrink-0 py-2`}
                    >
                      {copiedField === "destination" ? "Copied" : "Copy"}
                    </button>
                  </div>
                ) : (
                  <div className="rounded-[2px] border border-dashed border-[#243622] bg-black px-3 py-2 text-xs text-[#8a9488]">
                    Not detected on-chain yet. Set manually on the Wallet tab.
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onDisconnect();
                  onClose();
                }}
                className={`${BTN_SM_DANGER} w-full sm:w-auto`}
              >
                Disconnect &amp; Clear Session
              </button>
              <button
                type="button"
                onClick={onOpenWalletTab}
                className={`${wallet.burnerDeployed ? BTN_SM_HIGHLIGHT : BTN_PRIMARY} w-full sm:w-auto`}
              >
                {wallet.burnerDeployed ? "Open Wallet Tab" : "Continue Setup in Wallet"}
              </button>
              <button
                type="button"
                onClick={onClose}
                className={`${wallet.burnerDeployed ? BTN_PRIMARY : BTN_SM_SECONDARY} w-full sm:w-auto`}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {useMockData && (
              <div className="rounded-[2px] border border-[#2a3f28] bg-[#091108] px-3 py-2 font-mono-num text-[11px] text-[#98a296]">
                Connecting a real wallet below automatically switches Mock Data OFF and loads your live Starknet automation workspace.
              </div>
            )}

            {/* EVM Wallets */}
            <div className="space-y-2">
              <div className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#7a8478]">
                EVM WALLETS (DETERMINISTIC OZ DERIVATION)
              </div>
              {evmWallets.length === 0 ? (
                <div className="rounded-[2px] border border-dashed border-[#243622] bg-black px-3.5 py-3 text-xs text-[#8a9488]">
                  No EVM browser extension detected. Unlock Rabby or MetaMask and reload, or restore an encrypted backup below.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {evmWallets.map((w) => (
                    <button
                      key={w.rdns}
                      type="button"
                      disabled={Boolean(busyLabel)}
                      onClick={() => onConnectEvm(w)}
                      className="flex items-center justify-between rounded-[2px] border border-[#223320] bg-black px-3.5 py-3 text-left text-xs font-semibold text-[#f4f7f3] hover:border-[#80ff00] hover:text-[#80ff00] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {w.icon ? (
                          <img
                            src={w.icon}
                            alt=""
                            className="h-5 w-5 shrink-0 object-contain rounded-[2px]"
                          />
                        ) : (
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border border-[#223320] bg-[#091108] font-mono-num text-[10px] font-bold text-[#80ff00]">
                            {w.name.charAt(0).toUpperCase()}
                          </span>
                        )}
                        <span className="truncate">{w.name}</span>
                      </span>
                      <span className="font-mono-num text-[10px] font-bold text-[#80ff00] shrink-0">
                        DETECTED
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Native Starknet Wallets */}
            <div className="space-y-2">
              <div className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#7a8478]">
                STARKNET WALLETS (INDEXEDDB + BACKUP KEY)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {starknetWallets.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    disabled={!w.detected || Boolean(busyLabel)}
                    onClick={() => onConnectStarknet(w.id)}
                    className="flex items-center justify-between rounded-[2px] border border-[#223320] bg-black px-3.5 py-3 text-left text-xs font-semibold text-[#f4f7f3] hover:border-[#80ff00] hover:text-[#80ff00] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {w.icon ? (
                        <img
                          src={w.icon}
                          alt=""
                          className={`h-5 w-5 shrink-0 object-contain rounded-[2px] ${
                            w.detected ? "" : "opacity-40 grayscale"
                          }`}
                        />
                      ) : (
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border border-[#223320] bg-[#091108] font-mono-num text-[10px] font-bold text-[#80ff00]">
                          {w.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span className="truncate">{w.name}</span>
                    </span>
                    <span
                      className={`font-mono-num text-[10px] shrink-0 ${
                        w.detected ? "text-[#80ff00] font-bold" : "text-[#636e62]"
                      }`}
                    >
                      {w.detected ? "DETECTED" : "NOT FOUND"}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Encrypted Backup Restore */}
            <div className="border-t border-[#182218] pt-3 space-y-3">
              <button
                type="button"
                onClick={() => setShowImport((v) => !v)}
                className={BTN_SM_SECONDARY}
              >
                {showImport ? "Hide Backup Import" : "Import Encrypted Backup"}
              </button>

              {showImport && (
                <div className="card-surface p-3.5 space-y-3">
                  <div className="space-y-1.5">
                    <label className="block font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                      BACKUP FILE (.JSON)
                    </label>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleFileChange}
                      className="block w-full font-mono-num text-xs text-[#98a296] file:mr-3 file:rounded-[2px] file:border file:border-[#2a4026] file:bg-[#0b110b] file:px-3 file:py-1.5 file:font-mono-num file:text-[11px] file:font-semibold file:text-[#f4f7f3] hover:file:border-[#80ff00] cursor-pointer"
                    />
                    {backupFileName && (
                      <div className="font-mono-num text-[10px] text-[#80ff00]">
                        LOADED: {backupFileName}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-mono-num text-[10px] uppercase tracking-wider text-[#7a8478]">
                      PASSPHRASE
                    </label>
                    <input
                      type="password"
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder="Enter backup passphrase"
                      className={INPUT_SHARP}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(busyLabel)}
                    onClick={handleRestore}
                    className={`${BTN_SM_HIGHLIGHT} w-full`}
                  >
                    Restore Automation Wallet
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
