import { beastArt, icon, lootArt } from "../lib/art";
import type { SiteTheme } from "../lib/theme";
import type { NavTab, WalletProfile } from "../types/agent";
import {
  PixelSnowCap,
  SurtrGroundSnowBack,
  SurtrGroundSnowFront,
  SurtrSantaHat,
} from "./FestiveDecor";

interface HomeViewProps {
  theme: SiteTheme;
  wallet: WalletProfile;
  activeSeatsCount: number;
  ownedGamesCount: number;
  heldBeastsCount: number;
  totalRunsCount: number;
  loadingChain?: boolean;
  onNavigate: (tab: NavTab) => void;
  onOpenWalletModal: () => void;
}

const BTN_PRIMARY =
  "inline-flex items-center justify-center rounded-[2px] bg-[#80ff00] px-6 py-3 font-mono-num text-xs sm:text-sm font-bold uppercase tracking-wider text-black hover:bg-[#9eff3d] shadow-[0_0_24px_-6px_rgba(128,255,0,0.6)] transition-all cursor-pointer";

const BTN_HIGHLIGHT =
  "inline-flex items-center justify-center rounded-[2px] border border-[#80ff00]/65 bg-gradient-to-b from-[#80ff00]/16 to-[#80ff00]/6 px-5 py-2.5 font-mono-num text-xs font-bold uppercase tracking-wider text-[#80ff00] shadow-[inset_0_1px_0_rgba(128,255,0,0.3)] hover:bg-[#80ff00] hover:text-black transition-all cursor-pointer";

const BTN_SECONDARY =
  "inline-flex items-center justify-center rounded-[2px] border border-[#2a4026] bg-gradient-to-b from-[#111a10] to-[#080c08] px-5 py-2.5 font-mono-num text-xs font-semibold uppercase tracking-wider text-[#eef3ed] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-[#80ff00] hover:text-[#80ff00] transition-all cursor-pointer";

export function HomeView({
  theme,
  wallet,
  activeSeatsCount,
  ownedGamesCount,
  heldBeastsCount,
  totalRunsCount,
  loadingChain = false,
  onNavigate,
  onOpenWalletModal,
}: HomeViewProps) {
  const highlights = [
    {
      label: "SUPPORTS",
      value: "Beast Mode, Loot Dungeon, Abstract Dungeon",
    },
    {
      label: "UP TO",
      value: "8x Parallel Runs",
    },
    {
      label: "SAVE UP TO",
      value: "50% Gas",
    },
    {
      label: "NO CENTRALIZED SERVICE",
      value: "Full Control of Your Automation",
    },
  ];

  const sections: {
    tab: NavTab;
    name: string;
    summary: string;
    meta: string;
    cta: string;
  }[] = [
    {
      tab: "arena",
      name: "Grind",
      summary: "Select games from your wallet, launch up to 8 parallel runs, and track live HP, odds, and progress.",
      meta: activeSeatsCount > 0 ? `${activeSeatsCount} LIVE RUNS` : "NO LIVE RUNS",
      cta: "Open Grind",
    },
    {
      tab: "mission",
      name: "Strategy",
      summary:
        "Set per-dungeon risk profiles for Beast Farming and Leveling Skip, batch sizes, and gas limits.",
      meta: loadingChain ? "FETCHING GAMES..." : `${ownedGamesCount} UNPLAYED GAMES`,
      cta: "Configure Strategy",
    },
    {
      tab: "vault",
      name: "Automation Wallet",
      summary: "Copy your automation address, check STRK, sweep beasts, or withdraw everything.",
      meta: !wallet.connected
        ? "NOT CONNECTED"
        : loadingChain
          ? "FETCHING BALANCE..."
          : `${wallet.strkBalance.toFixed(1)} STRK REMAINING`,
      cta: "Open Wallet",
    },
    {
      tab: "beasts",
      name: "Collected Beasts",
      summary: "Browse captured beasts and see which ones are waiting to be sent to your main wallet.",
      meta: loadingChain ? "FETCHING BEASTS..." : `${heldBeastsCount} IN AUTOMATION WALLET`,
      cta: "View Beasts",
    },
    {
      tab: "analytics",
      name: "Run Log & Analytics",
      summary: "Review past runs, STRK spent, levels reached, and beast drops.",
      meta: `${totalRunsCount} RUNS TRACKED`,
      cta: "View History",
    },
  ];

  return (
    <div className="relative w-full overflow-x-clip">
      {/* HERO SECTION: Left-aligned punchy copy + flipped static Surtr on right edge */}
      <section className="relative overflow-hidden border-b border-[#192618] bg-[radial-gradient(ellipse_60%_70%_at_76%_50%,rgba(128,255,0,0.07),transparent_70%)]">
        {/* Right-edge static Surtr (256x256 integer-scaled, flipped to face copy) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden md:flex items-center justify-end w-[52%] max-w-[660px]"
        >
          <div className="relative translate-x-[6%] lg:translate-x-[4%]">
            <div className="absolute inset-8 rounded-full bg-[#80ff00]/10 blur-[110px]" />
            {theme === "christmas" && (
              <SurtrGroundSnowBack className="pointer-events-none absolute inset-0 h-full w-full opacity-75 lg:opacity-85 select-none" />
            )}
            <img
              src={beastArt("Surtr", "lootBag")}
              alt=""
              className="relative h-[384px] w-[384px] lg:h-[512px] lg:w-[512px] -scale-x-100 object-contain pixel-art opacity-75 lg:opacity-90 select-none"
            />
            {theme === "christmas" && (
              <>
                <SurtrGroundSnowFront className="pointer-events-none absolute inset-0 h-full w-full opacity-80 lg:opacity-90 select-none" />
                <SurtrSantaHat className="pointer-events-none absolute inset-0 h-full w-full opacity-80 lg:opacity-95 select-none" />
              </>
            )}
          </div>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black to-transparent"
        />

        {/* Left-aligned Hero Copy */}
        <div className="relative z-10 mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
          <div className="max-w-2xl space-y-5 sm:space-y-6 text-left flex flex-col items-start">
            <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono-num text-xs uppercase tracking-[0.18em] text-[#80ff00]">
              <img
                src={icon.skull}
                alt=""
                className="h-5 w-5 object-contain pixel-art brightness-125"
              />
              <span>Loot Survivor</span>
              <span className="h-1 w-1 bg-[#80ff00]" />
              <span>Browser Automation</span>
            </div>

            <h1 className="font-display text-3xl sm:text-5xl lg:text-[54px] font-bold leading-[1.05] tracking-tight text-[#f4f7f3]">
              Play Loot Survivor automatically, right from your browser.
            </h1>

            <p className="text-base sm:text-lg leading-relaxed text-[#a3ada1] max-w-lg">
              Farm collectible beasts or grind fresh games to your target level while you are away. Everything runs locally in your browser.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-start gap-2.5 sm:gap-3 pt-2 w-full sm:w-auto">
              {wallet.connected ? (
                <button
                  type="button"
                  onClick={() => onNavigate("vault")}
                  className={`${BTN_PRIMARY} w-full sm:w-auto`}
                >
                  Open Automation Wallet
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenWalletModal}
                  className={`${BTN_PRIMARY} w-full sm:w-auto`}
                >
                  Connect Wallet
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate("arena")}
                className={`${BTN_SECONDARY} w-full sm:w-auto`}
              >
                Go to Grind
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* FULL-WIDTH 4-FEATURE HIGHLIGHT STRIP */}
      <section className="border-b border-[#192618] bg-[#040704]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#182417]">
            {highlights.map((item) => (
              <div key={item.label} className="py-5 sm:px-5 first:sm:pl-0 last:sm:pr-0">
                <dt className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.16em] text-[#80ff00]">
                  {item.label}
                </dt>
                <dd className="mt-1.5 font-display text-sm sm:text-base font-bold text-[#f4f7f3] leading-snug">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* MAIN CONTENT BODY */}
      <div className="mx-auto max-w-6xl space-y-12 sm:space-y-16 px-4 py-10 sm:py-14 sm:px-6 lg:px-8">
        {/* TWO MAIN MODES */}
        <section className="space-y-6">
          <div className="space-y-1.5">
            <div className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#80ff00]">
              Two Ways to Play
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#f4f7f3]">
              Pick your goal.
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Mode Card 1: Beast Farming (static 256x256 Gashadokuro backdrop) */}
            <div className="sharp-surface-hover group relative p-5 sm:p-8 flex flex-col justify-between sm:min-h-[330px]">
              {theme === "christmas" && <PixelSnowCap variant="wide" />}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2px]"
              >
                <div className="absolute -top-20 -right-20 h-64 w-64 rounded-full bg-[#80ff00]/8 blur-[80px] group-hover:bg-[#80ff00]/14 transition-colors" />
                <img
                  src={beastArt("Gashadokuro", "lootBag")}
                  alt=""
                  className="absolute -right-4 -bottom-4 h-40 w-40 sm:h-64 sm:w-64 object-contain pixel-art opacity-25 sm:opacity-35 group-hover:opacity-55 transition-opacity duration-300 select-none"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#050805] via-[#050805]/85 to-transparent" />
              </div>

              <div className="relative z-10 max-w-md space-y-4">
                <h3 className="font-display text-2xl sm:text-[26px] font-bold text-[#f4f7f3]">
                  Beast Farming
                </h3>

                <p className="text-sm leading-relaxed text-[#a6b0a4]">
                  Plays your games from start to finish with a strategy tuned to your dungeon. New beasts are automatically sent to your wallet (in batches to save gas).
                </p>

                <div className="h-px w-40 sm:w-56 bg-gradient-to-r from-[#243622] via-[#192618] to-transparent" />

                <ul className="space-y-2 font-mono-num text-xs text-[#c7d1c5]">
                  <li>+ Checks onchain odds before making a choice</li>
                  <li>+ Supports multiple game modes</li>
                  <li>+ Auto-sends captured beasts to your wallet</li>
                </ul>
              </div>

              <div className="relative z-10 mt-6 sm:mt-8">
                <button
                  type="button"
                  onClick={() => onNavigate("mission")}
                  className={`${BTN_HIGHLIGHT} w-full sm:w-auto`}
                >
                  Set up Beast Farming
                </button>
              </div>
            </div>

            {/* Mode Card 2: Leveling Skip (256x256 Katana pixel backdrop at exact 1x) */}
            <div className="sharp-surface-hover group relative p-5 sm:p-8 flex flex-col justify-between sm:min-h-[330px]">
              {theme === "christmas" && (
                <>
                  <PixelSnowCap variant="medium" />
                  <PixelSnowCap variant="short" />
                </>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2px]"
              >
                <div className="absolute -top-20 -right-20 h-64 w-64 rounded-full bg-[#80ff00]/8 blur-[80px] group-hover:bg-[#80ff00]/14 transition-colors" />
                <img
                  src={lootArt("Katana")}
                  alt=""
                  className="absolute -right-4 -bottom-4 h-40 w-40 sm:h-64 sm:w-64 object-contain pixel-art opacity-20 sm:opacity-30 group-hover:opacity-45 transition-opacity duration-300 select-none"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#050805] via-[#050805]/85 to-transparent" />
              </div>

              <div className="relative z-10 max-w-md space-y-4">
                <h3 className="font-display text-2xl sm:text-[26px] font-bold text-[#f4f7f3]">
                  Leveling Skip
                </h3>

                <p className="text-sm leading-relaxed text-[#a6b0a4]">
                  Skip the early game. The automation plays your games until a level of your choice is reached. All surviving runs are sent back to your wallet.
                </p>

                <div className="h-px w-40 sm:w-56 bg-gradient-to-r from-[#243622] via-[#192618] to-transparent" />

                <ul className="space-y-2 font-mono-num text-xs text-[#c7d1c5]">
                  <li>+ Pick a target level: 5-30</li>
                  <li>+ Prioritizes survival</li>
                  <li>+ Returns games in a batch to save on gas</li>
                </ul>
              </div>

              <div className="relative z-10 mt-6 sm:mt-8">
                <button
                  type="button"
                  onClick={() => onNavigate("mission")}
                  className={`${BTN_HIGHLIGHT} w-full sm:w-auto`}
                >
                  Set up Leveling Skip
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* CORE GUARANTEES */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 border-y border-[#182417] py-10">
          {[
            {
              title: "Automation wallet",
              body: "Signing in spins up an automation wallet only you can access. Others can still send games to it, but can't execute automation.",
            },
            {
              title: "Lower gas fees",
              body: "Lowers gas fees (up to 50%) by batching transactions. Automation pauses during gas spikes to avoid unnecessary fees.",
            },
            {
              title: "Grinds your games",
              body: "Optimized for each game mode. Send your games and STRK for gas and see the automation grind the way you want!",
            },
          ].map((item) => (
            <div key={item.title} className="space-y-2">
              <h3 className="font-display text-base font-bold text-[#f4f7f3]">
                {item.title}
              </h3>
              <p className="text-sm leading-relaxed text-[#929c90]">{item.body}</p>
            </div>
          ))}
        </section>

        {/* GETTING STARTED */}
        <section className="space-y-6">
          <div className="space-y-1.5">
            <div className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#80ff00]">
              Getting Started
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#f4f7f3]">
              Start in three steps.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                step: "01",
                title: "Connect wallet",
                desc: "Sign in with your EVM or Starknet wallet to create your local automation address.",
                action: wallet.connected ? "Open Automation Wallet" : "Connect Wallet",
                onClick: wallet.connected ? () => onNavigate("vault") : onOpenWalletModal,
              },
              {
                step: "02",
                title: "Fund & send games",
                desc: "Send STRK for gas and the unplayed games you want automated.",
                action: "Get Automation Address",
                onClick: () => onNavigate("vault"),
              },
              {
                step: "03",
                title: "Start grinding",
                desc: 'Select your games, pick "Beast Farming" or "Leveling Skip", press Start, and keep the tab open.',
                action: "Go to Grind",
                onClick: () => onNavigate("arena"),
              },
            ].map((item) => (
              <div
                key={item.step}
                className="sharp-surface-hover relative flex flex-col justify-between p-5 sm:p-6 space-y-5 sm:space-y-6"
              >
                {theme === "christmas" && item.step === "01" && (
                  <PixelSnowCap variant="corner-left" alignClass="left-4" />
                )}
                {theme === "christmas" && item.step === "03" && (
                  <PixelSnowCap variant="short" alignClass="right-4" />
                )}
                <div className="space-y-2.5">
                  <div className="font-mono-num text-xs font-bold text-[#80ff00]">
                    STEP {item.step}
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#f4f7f3]">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#929c90]">{item.desc}</p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={item.onClick}
                    className={`${BTN_SECONDARY} w-full sm:w-auto`}
                  >
                    {item.action}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* EXPLORE THE APP */}
        <section className="space-y-5">
          <div className="space-y-1.5">
            <div className="font-mono-num text-[11px] uppercase tracking-[0.18em] text-[#80ff00]">
              Explore the App
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#f4f7f3]">
              Manage your runs, wallet, and drops.
            </h2>
          </div>

          <div className="sharp-surface relative divide-y divide-[#172316]">
            {theme === "christmas" && (
              <PixelSnowCap variant="ledge-right" alignClass="right-6" />
            )}
            {sections.map((sec) => (
              <div
                key={sec.tab}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 px-4 py-4 sm:px-6 hover:bg-[#0b120b] transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <h3 className="font-display text-base font-bold text-[#f4f7f3]">
                      {sec.name}
                    </h3>
                    <span className="font-mono-num text-[11px] text-[#7c877a]">
                      [{sec.meta}]
                    </span>
                  </div>
                  <p className="text-sm text-[#929c90]">{sec.summary}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(sec.tab)}
                  className={`${BTN_SECONDARY} shrink-0 w-full sm:w-fit`}
                >
                  {sec.cta}
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
