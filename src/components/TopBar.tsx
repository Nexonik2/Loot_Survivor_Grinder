import { Menu, X } from "lucide-react";
import { useState } from "react";
import { icon } from "../lib/art";
import type { GasTelemetry, NavTab, WalletProfile } from "../types/agent";
import { shortAddr } from "./ui/Badges";

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeSeatsCount: number;
  heldBeastsCount: number;
  beastBatchSize: number;
  survivingReturnsCount: number;
  gas: GasTelemetry;
  maxL2Gfri: number;
  maxL1DataGfri: number;
  wallet: WalletProfile;
  useMockData: boolean;
  onToggleMockData: () => void;
  onOpenWalletModal: () => void;
  onJumpToGas: () => void;
}

export function TopBar({
  activeTab,
  onSelectTab,
  activeSeatsCount,
  heldBeastsCount,
  beastBatchSize,
  survivingReturnsCount,
  gas,
  maxL2Gfri,
  maxL1DataGfri,
  wallet,
  useMockData,
  onToggleMockData,
  onOpenWalletModal,
  onJumpToGas,
}: TopBarProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const gasStyle: Record<
    GasTelemetry["status"],
    { dot: string; pill: string; label: string; pillText: string }
  > = {
    cheap: {
      dot: "bg-[#80ff00]",
      pill: "border-[#233321] bg-[#090e09] text-[#a5afa3] hover:border-[#80ff00]/50 hover:text-[#80ff00]",
      label: "LOW",
      pillText: "GAS: LOW",
    },
    moderate: {
      dot: "bg-yellow-400",
      pill: "border-yellow-400/35 bg-[#0e0d05] text-yellow-200 hover:border-yellow-400/70",
      label: "MEDIUM",
      pillText: "GAS: MED",
    },
    high: {
      dot: "bg-orange-400",
      pill: "border-orange-400/45 bg-[#120a04] text-orange-200 hover:border-orange-400/75",
      label: "HIGH",
      pillText: "GAS: HIGH",
    },
    spike: {
      dot: "bg-[#ff4d4d]",
      pill: "border-[#ff4d4d]/55 bg-[#160606] text-[#ff8888] hover:border-[#ff4d4d]",
      label: "PAUSED (SPIKE)",
      pillText: "GAS: PAUSED",
    },
  };
  const currentGasStyle = gasStyle[gas.status];
  const l2Ratio = maxL2Gfri > 0 ? gas.l2Gfri / maxL2Gfri : 0;
  const l1Ratio = maxL1DataGfri > 0 ? gas.l1DataGfri / maxL1DataGfri : 0;
  const gasLimitPct = Math.round(Math.max(l2Ratio, l1Ratio) * 100);

  const navItems: { id: NavTab; label: string; count?: string }[] = [
    { id: "home", label: "Overview" },
    {
      id: "arena",
      label: "Live Arena",
      count: activeSeatsCount > 0 ? `${activeSeatsCount}` : undefined,
    },
    { id: "mission", label: "Strategy" },
    {
      id: "vault",
      label: "Wallet",
      count: survivingReturnsCount > 0 ? `${survivingReturnsCount}` : undefined,
    },
    {
      id: "beasts",
      label: "Beasts",
      count: heldBeastsCount > 0 ? `${heldBeastsCount}/${beastBatchSize}` : undefined,
    },
    { id: "analytics", label: "Analytics" },
  ];

  const handleNav = (tab: NavTab) => {
    onSelectTab(tab);
    setMobileNavOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#192618] bg-black/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: Brand with larger Skull sprite + neon terminal label */}
        <button
          type="button"
          onClick={() => handleNav("home")}
          className="flex items-center gap-3 text-left group shrink-0 cursor-pointer"
        >
          <img
            src={icon.skull}
            alt="LS Grinder"
            className="h-8 w-8 sm:h-9 sm:w-9 object-contain pixel-art brightness-125"
          />
          <span className="font-mono-num text-base sm:text-lg font-bold tracking-tight text-[#80ff00] group-hover:text-[#a3ff47] transition-colors">
            LS Grinder
          </span>
        </button>

        {/* Center: Sharp Terminal Nav Tabs */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 font-mono-num text-xs font-medium tracking-wide transition-colors cursor-pointer ${
                  active
                    ? "bg-[#80ff00]/12 text-[#80ff00] border border-[#80ff00]/45 shadow-[inset_0_1px_0_rgba(128,255,0,0.28)]"
                    : "border border-transparent text-[#98a296] hover:border-[#243622] hover:bg-[#0b110b] hover:text-[#f4f7f3]"
                }`}
              >
                <span>{item.label}</span>
                {item.count && (
                  <span
                    className={`text-[10px] ${
                      active ? "text-[#80ff00]" : "text-[#636e62]"
                    }`}
                  >
                    [{item.count}]
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Sharp Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Mock Data Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={useMockData}
            onClick={onToggleMockData}
            title="Switch between sample demo data and an empty workspace"
            className={`inline-flex items-center gap-2 rounded-[2px] border px-2.5 py-1.5 font-mono-num text-[11px] font-medium transition-colors cursor-pointer ${
              useMockData
                ? "border-[#80ff00]/50 bg-[#80ff00]/10 text-[#80ff00]"
                : "border-[#233321] bg-[#090e09] text-[#98a296] hover:border-[#80ff00]/50 hover:text-[#f4f7f3]"
            }`}
          >
            <span className="hidden sm:inline">MOCK DATA</span>
            <span className="sm:hidden">MOCK</span>
            <span
              className={`relative inline-flex h-3.5 w-6 items-center transition-colors ${
                useMockData ? "bg-[#80ff00]" : "bg-[#1e2a1d]"
              }`}
            >
              <span
                className={`inline-block h-2.5 w-2.5 transform bg-black transition-transform ${
                  useMockData ? "translate-x-3" : "translate-x-0.5"
                }`}
              />
            </span>
          </button>

          {/* Gas Status */}
          <button
            type="button"
            onClick={onJumpToGas}
            title={`Starknet Gas (${currentGasStyle.label}) · ${gasLimitPct}% of auto-pause limit · L2: ${gas.l2Gfri.toFixed(1)}/${maxL2Gfri} gfri · L1 Data: ${gas.l1DataGfri.toFixed(1)}/${maxL1DataGfri} gfri`}
            className={`hidden md:inline-flex items-center gap-2 rounded-[2px] border px-2.5 py-1.5 font-mono-num text-[11px] transition-colors cursor-pointer ${currentGasStyle.pill}`}
          >
            <span className={`h-1.5 w-1.5 ${currentGasStyle.dot}`} />
            <span>{currentGasStyle.pillText}</span>
          </button>

          {/* Primary Wallet Button */}
          <button
            type="button"
            onClick={onOpenWalletModal}
            className={`inline-flex items-center gap-2 rounded-[2px] px-3.5 py-1.5 font-mono-num text-xs font-bold tracking-wide transition-colors cursor-pointer ${
              wallet.connected
                ? "border border-[#2b4228] bg-[#0b120b] text-[#f4f7f3] hover:border-[#80ff00] hover:text-[#80ff00]"
                : "bg-[#80ff00] text-black hover:bg-[#9aff33]"
            }`}
          >
            {wallet.connected ? (
              <>
                <span className="h-1.5 w-1.5 bg-[#80ff00]" />
                <span>{shortAddr(wallet.signerAddress, 6, 4)}</span>
              </>
            ) : (
              <span>CONNECT WALLET</span>
            )}
          </button>

          {/* Mobile Nav Toggle */}
          <button
            type="button"
            onClick={() => setMobileNavOpen((o) => !o)}
            className="lg:hidden rounded-[2px] border border-[#233321] bg-[#0b110b] p-2 text-[#98a296] hover:border-[#80ff00]/50 hover:text-[#80ff00] cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Nav */}
      {mobileNavOpen && (
        <div className="lg:hidden border-t border-[#182218] bg-[#040704] px-4 py-3">
          <div className="grid grid-cols-2 gap-2">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`flex items-center justify-between rounded-[2px] border px-3 py-2 font-mono-num text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-[#80ff00]/50 bg-[#80ff00]/12 text-[#80ff00]"
                      : "border-[#1d2b1c] bg-black text-[#a5afa3] hover:border-[#80ff00]/40 hover:text-[#f4f7f3]"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.count && (
                    <span className="text-[10px] opacity-80">[{item.count}]</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
