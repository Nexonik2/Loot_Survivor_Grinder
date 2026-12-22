import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GAS_PRESETS } from "../data/mockState";
import { icon } from "../lib/art";
import type { SiteTheme } from "../lib/theme";
import type { GasTelemetry, NavTab, WalletProfile } from "../types/agent";
import { HeaderChristmasLights, PixelSnowCap } from "./FestiveDecor";
import { shortAddr } from "./ui/Badges";

interface TopBarProps {
  activeTab: NavTab;
  theme: SiteTheme;
  onSelectTab: (tab: NavTab) => void;
  activeSeatsCount: number;
  heldBeastsCount: number;
  unclaimedBeastsCount?: number;
  beastBatchSize: number;
  survivingReturnsCount: number;
  gas: GasTelemetry;
  gasLoading?: boolean;
  maxL2Gfri: number;
  maxL1DataGfri: number;
  wallet: WalletProfile;
  useMockData: boolean;
  onToggleMockData: () => void;
  onOpenWalletModal: () => void;
  onJumpToGas: () => void;
  onSelectGasLimits: (maxL2Gfri: number, maxL1DataGfri: number) => void;
}

export function TopBar({
  activeTab,
  theme,
  onSelectTab,
  activeSeatsCount,
  heldBeastsCount,
  unclaimedBeastsCount = 0,
  beastBatchSize,
  survivingReturnsCount,
  gas,
  gasLoading = false,
  maxL2Gfri,
  maxL1DataGfri,
  wallet,
  useMockData,
  onToggleMockData,
  onOpenWalletModal,
  onJumpToGas,
  onSelectGasLimits,
}: TopBarProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [gasPopoverOpen, setGasPopoverOpen] = useState(false);
  const gasPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!gasPopoverOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (gasPopoverRef.current && !gasPopoverRef.current.contains(e.target as Node)) {
        setGasPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGasPopoverOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [gasPopoverOpen]);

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

  const walletAttentionParts: string[] = [];
  if (unclaimedBeastsCount > 0) walletAttentionParts.push(`${unclaimedBeastsCount} unclaimed beasts`);
  if (heldBeastsCount > 0) walletAttentionParts.push(`${heldBeastsCount} held beasts to sweep`);
  if (wallet.connected && wallet.survivorBalance > 0) {
    walletAttentionParts.push(`${wallet.survivorBalance.toFixed(2)} SURVIVOR to send`);
  }
  if (survivingReturnsCount > 0) walletAttentionParts.push(`${survivingReturnsCount} surviving games to return`);
  const walletHasAttention = walletAttentionParts.length > 0;
  const walletTitle = walletHasAttention ? `Ready: ${walletAttentionParts.join(" · ")}` : undefined;

  const navItems: { id: NavTab; label: string; count?: string; highlight?: boolean; title?: string }[] = [
    { id: "home", label: "Overview" },
    {
      id: "arena",
      label: "Grind",
      count: activeSeatsCount > 0 ? `${activeSeatsCount}` : undefined,
    },
    { id: "mission", label: "Strategy" },
    {
      id: "vault",
      label: "Wallet",
      highlight: walletHasAttention,
      title: walletTitle,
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
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 lg:px-8">
        {/* Left: Brand with larger Skull sprite + neon terminal label */}
        <button
          type="button"
          onClick={() => handleNav("home")}
          className="flex items-center gap-2 sm:gap-3 text-left group shrink-0 cursor-pointer"
        >
          <img
            src={icon.skull}
            alt="LS Grinder"
            className="h-7 w-7 sm:h-9 sm:w-9 object-contain pixel-art brightness-125"
          />
          <span className="font-mono-num text-sm sm:text-lg font-bold tracking-tight whitespace-nowrap text-[#80ff00] group-hover:text-[#a3ff47] transition-colors">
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
                title={item.title}
                className={`inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1.5 font-mono-num text-xs font-medium tracking-wide transition-colors cursor-pointer ${
                  active
                    ? "bg-[#80ff00]/12 text-[#80ff00] border border-[#80ff00]/45 shadow-[inset_0_1px_0_rgba(128,255,0,0.28)]"
                    : item.highlight
                      ? "border border-amber-400/50 bg-amber-400/10 text-amber-300 hover:border-amber-400/80 hover:bg-amber-400/15"
                      : "border border-transparent text-[#98a296] hover:border-[#243622] hover:bg-[#0b110b] hover:text-[#f4f7f3]"
                }`}
              >
                {item.highlight && !active && (
                  <span className="h-1.5 w-1.5 bg-amber-400" />
                )}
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
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Mock Data Toggle Switch (desktop/tablet header; also available in mobile drawer) */}
          <button
            type="button"
            role="switch"
            aria-checked={useMockData}
            onClick={onToggleMockData}
            title="Switch between sample demo data and an empty workspace"
            className={`hidden sm:inline-flex items-center gap-2 rounded-[2px] border px-2.5 py-1.5 font-mono-num text-[11px] font-medium transition-colors cursor-pointer ${
              useMockData
                ? "border-[#80ff00]/50 bg-[#80ff00]/10 text-[#80ff00]"
                : "border-[#233321] bg-[#090e09] text-[#98a296] hover:border-[#80ff00]/50 hover:text-[#f4f7f3]"
            }`}
          >
            <span>MOCK DATA</span>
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

          {/* Gas Status + Interactive Popover */}
          <div className="relative" ref={gasPopoverRef}>
            <button
              type="button"
              onClick={() => {
                setGasPopoverOpen((v) => !v);
                setMobileNavOpen(false);
              }}
              aria-expanded={gasPopoverOpen}
              aria-label={
                gasLoading
                  ? "Fetching live Starknet gas"
                  : `Starknet Gas (${currentGasStyle.label}) - click for live L2 and L1 gas details`
              }
              className={`inline-flex items-center gap-1.5 sm:gap-2 rounded-[2px] border px-2 sm:px-2.5 py-1.5 font-mono-num text-[11px] transition-colors cursor-pointer ${
                gasLoading
                  ? "border-[#233321] bg-[#090e09] text-[#8a9488]"
                  : currentGasStyle.pill
              }`}
            >
              <span
                className={`h-1.5 w-1.5 ${
                  gasLoading ? "bg-[#80ff00] animate-pulse" : currentGasStyle.dot
                }`}
              />
              <span className="hidden sm:inline">
                {gasLoading ? "GAS: SYNCING" : currentGasStyle.pillText}
              </span>
              <span className="sm:hidden">GAS</span>
            </button>

            {gasPopoverOpen && (
              <div className="sharp-surface fixed inset-x-3 top-[68px] w-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 p-4 shadow-2xl z-50 space-y-3.5">
                <div className="flex items-center justify-between gap-2 border-b border-[#182218] pb-2.5">
                  <span className="font-mono-num text-[10px] font-bold uppercase tracking-[0.14em] text-[#80ff00]">
                    STARKNET NETWORK GAS
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase ${
                      gasLoading
                        ? "border-[#233321] bg-[#090e09] text-[#8a9488]"
                        : currentGasStyle.pill
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 ${
                        gasLoading ? "bg-[#80ff00] animate-pulse" : currentGasStyle.dot
                      }`}
                    />
                    {gasLoading ? "SYNCING" : currentGasStyle.label}
                  </span>
                </div>

                {gasLoading ? (
                  <div className="rounded-[2px] border border-[#1d2b1c] bg-black px-3 py-4 text-center font-mono-num text-[11px] text-[#80ff00] animate-pulse">
                    Fetching live Starknet gas...
                  </div>
                ) : (
                  <>
                    {/* Live L2 & L1 Data Gas Bars */}
                    <div className="space-y-2.5">
                      {[
                        {
                          label: "L2 GAS",
                          current: gas.l2Gfri,
                          max: maxL2Gfri,
                          ratio: l2Ratio,
                        },
                        {
                          label: "L1 DATA GAS",
                          current: gas.l1DataGfri,
                          max: maxL1DataGfri,
                          ratio: l1Ratio,
                        },
                      ].map((m) => {
                        const over = m.max > 0 && m.current > m.max;
                        const warn = !over && m.ratio >= 0.8;
                        const pct = Math.min(100, Math.max(4, Math.round(m.ratio * 100)));
                        return (
                          <div key={m.label} className="space-y-1">
                            <div className="flex items-center justify-between font-mono-num text-[11px]">
                              <span className="text-[#8a9488]">{m.label}</span>
                              <span
                                className={`font-semibold ${
                                  over
                                    ? "text-[#ff7070]"
                                    : warn
                                      ? "text-amber-300"
                                      : "text-[#f4f7f3]"
                                }`}
                              >
                                {m.current.toFixed(1)} / {m.max} gfri
                                {over && (
                                  <span className="ml-1.5 rounded-[2px] border border-[#ff4d4d]/50 bg-[#ff4d4d]/15 px-1 py-0.2 text-[9px] font-bold text-[#ff7070]">
                                    OVER
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden border border-[#1d2b1c] bg-black">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  over
                                    ? "bg-[#ff4d4d]"
                                    : warn
                                      ? "bg-amber-400"
                                      : "bg-[#80ff00]"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between font-mono-num text-[10px] text-[#7a8478]">
                      <span>Est. ~{gas.estStrkPerMove.toFixed(4)} STRK/move</span>
                      <span>Updated {gas.updatedAt}</span>
                    </div>
                  </>
                )}

                {/* Quick Limit Presets */}
                <div className="space-y-1.5 border-t border-[#182218] pt-2.5">
                  <div className="font-mono-num text-[9px] font-semibold uppercase tracking-wider text-[#7a8478]">
                    QUICK AUTO-PAUSE LIMIT
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {GAS_PRESETS.map((gp) => {
                      const isMatch =
                        gp.maxL2 === maxL2Gfri && gp.maxL1Data === maxL1DataGfri;
                      return (
                        <button
                          key={gp.id}
                          type="button"
                          onClick={() => onSelectGasLimits(gp.maxL2, gp.maxL1Data)}
                          className={`rounded-[2px] border px-2 py-1.5 text-center font-mono-num text-[10px] font-semibold transition-colors cursor-pointer ${
                            isMatch
                              ? "border-[#80ff00]/65 bg-[#0b150b] text-[#80ff00]"
                              : "border-[#1d2b1c] bg-black text-[#98a296] hover:border-[#2e442c] hover:text-[#f4f7f3]"
                          }`}
                        >
                          <div>{gp.label}</div>
                          <div className="text-[9px] opacity-75">
                            {gp.maxL2}/{gp.maxL1Data}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setGasPopoverOpen(false);
                    onJumpToGas();
                  }}
                  className="w-full rounded-[2px] border border-[#243622] bg-black px-3 py-1.5 font-mono-num text-[11px] font-semibold text-[#80ff00] hover:border-[#80ff00]/60 hover:bg-[#0b150b] transition-colors cursor-pointer"
                >
                  Gas Limits &amp; RPC →
                </button>
              </div>
            )}
          </div>

          {/* Primary Wallet Button */}
          <button
            type="button"
            onClick={onOpenWalletModal}
            className={`relative inline-flex items-center gap-1.5 sm:gap-2 rounded-[2px] px-2.5 sm:px-3.5 py-1.5 font-mono-num text-[11px] sm:text-xs font-bold tracking-wide whitespace-nowrap transition-colors cursor-pointer ${
              wallet.connected
                ? "border border-[#2b4228] bg-[#0b120b] text-[#f4f7f3] hover:border-[#80ff00] hover:text-[#80ff00]"
                : "bg-[#80ff00] text-black hover:bg-[#9aff33]"
            }`}
          >
            {theme === "christmas" && <PixelSnowCap variant="button-sm" />}
            {wallet.connected ? (
              <>
                <span className="h-1.5 w-1.5 bg-[#80ff00]" />
                <span className="sm:hidden">{shortAddr(wallet.signerAddress, 4, 3)}</span>
                <span className="hidden sm:inline">{shortAddr(wallet.signerAddress, 6, 4)}</span>
              </>
            ) : (
              <>
                <span className="sm:hidden">CONNECT</span>
                <span className="hidden sm:inline">CONNECT WALLET</span>
              </>
            )}
          </button>

          {/* Mobile Nav Toggle */}
          <button
            type="button"
            onClick={() => setMobileNavOpen((o) => !o)}
            className="relative lg:hidden rounded-[2px] border border-[#233321] bg-[#0b110b] p-2 text-[#98a296] hover:border-[#80ff00]/50 hover:text-[#80ff00] cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {walletHasAttention && !mobileNavOpen && (
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 bg-amber-400" />
            )}
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Nav */}
      {mobileNavOpen && (
        <div className="lg:hidden border-t border-[#182218] bg-[#040704] px-3 sm:px-4 py-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  title={item.title}
                  className={`flex items-center justify-between rounded-[2px] border px-3 py-2 font-mono-num text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-[#80ff00]/50 bg-[#80ff00]/12 text-[#80ff00]"
                      : item.highlight
                        ? "border-amber-400/50 bg-amber-400/10 text-amber-300 hover:border-amber-400/80"
                        : "border-[#1d2b1c] bg-black text-[#a5afa3] hover:border-[#80ff00]/40 hover:text-[#f4f7f3]"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {item.highlight && !active && (
                      <span className="h-1.5 w-1.5 bg-amber-400" />
                    )}
                    <span>{item.label}</span>
                  </span>
                  {item.count && (
                    <span className="text-[10px] opacity-80">[{item.count}]</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="sm:hidden border-t border-[#182218] pt-2.5">
            <button
              type="button"
              role="switch"
              aria-checked={useMockData}
              onClick={onToggleMockData}
              className={`flex w-full items-center justify-between rounded-[2px] border px-3 py-2 font-mono-num text-xs font-medium transition-colors cursor-pointer ${
                useMockData
                  ? "border-[#80ff00]/50 bg-[#80ff00]/10 text-[#80ff00]"
                  : "border-[#1d2b1c] bg-black text-[#98a296] hover:border-[#80ff00]/50 hover:text-[#f4f7f3]"
              }`}
            >
              <span>MOCK DATA</span>
              <span
                className={`relative inline-flex h-4 w-7 items-center transition-colors ${
                  useMockData ? "bg-[#80ff00]" : "bg-[#1e2a1d]"
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 transform bg-black transition-transform ${
                    useMockData ? "translate-x-3.5" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      )}
      {theme === "christmas" && <HeaderChristmasLights />}
    </header>
  );
}
