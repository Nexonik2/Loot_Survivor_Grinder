import { Info, Minus, Plus, RotateCcw, Settings2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { DUNGEON_META, GAS_PRESETS, RISK_PROFILE_PRESETS } from "../data/mockState";
import type { SiteTheme } from "../lib/theme";
import type {
  DungeonMode,
  GasTelemetry,
  MissionType,
  ModePolicyConfig,
  ModePolicyParams,
  RiskProfileId,
  StrategyConfig,
} from "../types/agent";
import { PixelSnowCap } from "./FestiveDecor";
import { BTN_HIGHLIGHT, BTN_PRIMARY, INPUT_SHARP } from "./ui/styles";

interface MissionViewProps {
  theme: SiteTheme;
  strategy: StrategyConfig;
  gas: GasTelemetry;
  gasLoading?: boolean;
  isLiveMode?: boolean;
  runnerRunning?: boolean;
  onChangeStrategy: (patch: Partial<StrategyConfig>) => void;
  onSelectModeProfile: (
    dungeon: DungeonMode,
    mission: MissionType,
    profile: RiskProfileId
  ) => void;
  onCustomizeModePolicy: (
    dungeon: DungeonMode,
    mission: MissionType,
    patch: Partial<ModePolicyParams>
  ) => void;
  onResetModePolicy: (dungeon: DungeonMode, mission: MissionType) => void;
  onSaveSettings: () => void;
  onGoToArena: () => void;
}

const DUNGEON_ORDER: DungeonMode[] = ["lootBag", "abstract", "beastMode"];
const PROFILE_ORDER: RiskProfileId[] = ["survival", "balanced", "hunt"];

interface NumberStepperProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  ariaLabel: string;
  fullWidth?: boolean;
}

function NumberStepper({
  value,
  min,
  max,
  step = 1,
  onChange,
  ariaLabel,
  fullWidth = false,
}: NumberStepperProps) {
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <div
      className={`inline-flex items-stretch rounded-[2px] border border-[#223320] bg-black ${
        fullWidth ? "w-full" : ""
      }`}
    >
      <button
        type="button"
        onClick={() => onChange(clamp(value - step))}
        disabled={value <= min}
        aria-label={`Decrease ${ariaLabel}`}
        className="inline-flex w-7 shrink-0 items-center justify-center border-r border-[#1a2619] text-[#8a9488] hover:bg-[#0b130a] hover:text-[#80ff00] disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-[#8a9488] transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        <Minus className="h-3 w-3" />
      </button>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (!Number.isNaN(parsed)) {
            onChange(clamp(parsed));
          }
        }}
        className={`${
          fullWidth ? "flex-1 min-w-0 py-1.5 text-sm" : "w-11 py-1 text-xs"
        } bg-transparent px-1.5 text-center font-mono-num font-bold text-[#f4f7f3] focus:outline-none`}
      />
      <button
        type="button"
        onClick={() => onChange(clamp(value + step))}
        disabled={value >= max}
        aria-label={`Increase ${ariaLabel}`}
        className="inline-flex w-7 shrink-0 items-center justify-center border-l border-[#1a2619] text-[#8a9488] hover:bg-[#0b130a] hover:text-[#80ff00] disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-[#8a9488] transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        <Plus className="h-3 w-3" />
      </button>
    </div>
  );
}

interface ModePolicyEditorProps {
  dungeon: DungeonMode;
  mode: MissionType;
  policy: ModePolicyConfig;
  isDefault: boolean;
  tuningOpen: boolean;
  onToggleTuning: () => void;
  onOpenGuide: () => void;
  onSetDefault: () => void;
  onSelectProfile: (profile: RiskProfileId) => void;
  onCustomize: (patch: Partial<ModePolicyParams>) => void;
  onReset: () => void;
}

function ModePolicyHeaderAndControls({
  dungeon,
  mode,
  policy,
  isDefault,
  tuningOpen,
  onToggleTuning,
  onOpenGuide,
  onSetDefault,
  onSelectProfile,
  onCustomize,
  onReset,
}: ModePolicyEditorProps) {
  const isLevelSkip = mode === "level_grind";
  const presetInfo = RISK_PROFILE_PRESETS[policy.profile];

  const stats = [
    {
      label: "EXPLORE",
      value: `${(policy.healthFloor * 100).toFixed(1)}% SAFE`,
      hint: "Explore Safety: heals before exploring to survive this % of ambush/trap hits",
    },
    {
      label: "COMMON",
      value: `${Math.round((1 - policy.fightRisk) * 100)}% WIN`,
      hint: "Common Fights: minimum win chance to fight plain or already-claimed beasts",
    },
    {
      label: "T3-T5 NAMED",
      value: `${Math.round((1 - policy.namedFightRisk) * 100)}% WIN`,
      hint: "Named Beasts (T3-T5): minimum win chance to fight claimable T3-T5 named beasts",
    },
    {
      label: "T1-T2 RARE",
      value: `${Math.round((1 - policy.rareFightRisk) * 100)}% WIN`,
      hint: "Rare Beasts (T1-T2): minimum win chance to fight claimable T1-T2 rare beasts",
    },
  ];

  const sliders = [
    {
      label: "Explore Safety",
      val: `${(policy.healthFloor * 100).toFixed(1)}% SAFE`,
      min: 0.9,
      max: 0.995,
      step: 0.005,
      raw: policy.healthFloor,
      onChange: (v: number) => onCustomize({ healthFloor: v }),
    },
    {
      label: "Common Fights",
      val: `${Math.round((1 - policy.fightRisk) * 100)}% MIN WIN`,
      min: 0.05,
      max: 0.35,
      step: 0.01,
      raw: policy.fightRisk,
      onChange: (v: number) => onCustomize({ fightRisk: v }),
    },
    {
      label: "Named Beasts (T3-T5)",
      val: `${Math.round((1 - policy.namedFightRisk) * 100)}% MIN WIN`,
      min: 0.15,
      max: 0.5,
      step: 0.01,
      raw: policy.namedFightRisk,
      onChange: (v: number) => onCustomize({ namedFightRisk: v }),
    },
    {
      label: "Rare Beasts (T1-T2)",
      val: `${Math.round((1 - policy.rareFightRisk) * 100)}% MIN WIN`,
      min: 0.2,
      max: 0.6,
      step: 0.01,
      raw: policy.rareFightRisk,
      onChange: (v: number) => onCustomize({ rareFightRisk: v }),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Mode Title & Default Queue Mode Toggle */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-[#f4f7f3]">
            {isLevelSkip ? "Leveling Skip" : "Beast Farming"}
          </h3>
          <p className="mt-0.5 text-xs text-[#98a296]">
            {isLevelSkip
              ? "Grind runs to a target level and return surviving NFTs"
              : "Play runs to completion and capture claimable T1-T5 beasts"}
          </p>
        </div>
        <button
          type="button"
          onClick={onSetDefault}
          title={
            isDefault
              ? "Currently the default mode for newly added games"
              : "Use this mode by default when adding new games in Grind"
          }
          className={`shrink-0 rounded-[2px] border px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
            isDefault
              ? isLevelSkip
                ? "border-sky-400/70 bg-sky-400/15 text-sky-300"
                : "border-[#80ff00]/70 bg-[#80ff00]/15 text-[#80ff00]"
              : "border-[#223320] bg-black text-[#737e71] hover:border-[#3c5739] hover:text-[#c7d1c5]"
          }`}
        >
          {isDefault ? "DEFAULT" : "SET DEFAULT"}
        </button>
      </div>

      {/* Risk Profile Selector + Customize Cog + Reset */}
      <div className="space-y-2 border-t border-[#182218] pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono-num text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8a9488]">
            RISK PROFILE · {DUNGEON_META[dungeon].label.toUpperCase()}
          </span>
          <div className="flex items-center gap-1.5">
            {policy.customized && (
              <>
                <span className="rounded-[2px] border border-[#2a3b28] bg-[#0b110b] px-1.5 py-0.5 font-mono-num text-[9px] font-semibold uppercase tracking-wider text-[#c7d1c5]">
                  CUSTOM
                </span>
                <button
                  type="button"
                  onClick={onReset}
                  title={`Revert custom sliders back to ${presetInfo.label}`}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[#2a3b28] bg-black px-2 py-0.5 font-mono-num text-[10px] font-semibold uppercase text-[#c7d1c5] hover:border-[#80ff00]/60 hover:text-[#80ff00] transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>Reset</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onOpenGuide}
              title="Compare profiles & parameter definitions"
              aria-label="Open risk profile guide"
              className="inline-flex h-6 w-6 items-center justify-center rounded-[2px] border border-[#223320] bg-black text-[#8a9488] hover:border-[#80ff00]/50 hover:text-[#80ff00] transition-colors cursor-pointer"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleTuning}
              title={tuningOpen ? "Hide manual sliders" : "Fine-tune risk parameters"}
              aria-label={`Customize ${presetInfo.label} sliders`}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-[2px] border transition-colors cursor-pointer ${
                tuningOpen || policy.customized
                  ? "border-[#80ff00]/65 bg-[#80ff00]/12 text-[#80ff00]"
                  : "border-[#223320] bg-black text-[#8a9488] hover:border-[#80ff00]/50 hover:text-[#f4f7f3]"
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {PROFILE_ORDER.map((pid) => {
            const p = RISK_PROFILE_PRESETS[pid];
            const active = policy.profile === pid;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => onSelectProfile(pid)}
                className={`rounded-[2px] border px-2.5 py-2 text-center font-mono-num text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? isLevelSkip
                      ? "border-sky-400/75 bg-sky-400/12 text-sky-300"
                      : "border-[#80ff00]/70 bg-[#0b150b] text-[#80ff00]"
                    : "border-[#1a2619] bg-black text-[#98a296] hover:border-[#2e442c] hover:text-[#f4f7f3]"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-[#8a9488]">{presetInfo.tagline}</p>
      </div>

      {/* At-a-Glance Compact Risk Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#162115] rounded-[2px] border border-[#162115] bg-black">
        {stats.map((st) => (
          <div key={st.label} title={st.hint} className="px-2.5 py-1.5">
            <div className="font-mono-num text-[9px] uppercase tracking-wider text-[#6d776b] truncate">
              {st.label}
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] font-semibold text-[#d8e0d6]">
              {st.value}
            </div>
          </div>
        ))}
      </div>

      {/* Expandable Manual Tuning Sliders */}
      {tuningOpen && (
        <div className="rounded-[2px] border border-[#1a2619] bg-[#040604] px-3.5 py-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#7a8478]">
              MANUAL OVERRIDE SLIDERS
            </span>
            {policy.customized && (
              <button
                type="button"
                onClick={onReset}
                className="font-mono-num text-[10px] text-[#80ff00] hover:underline cursor-pointer"
              >
                Revert to {presetInfo.shortLabel}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
            {sliders.map((ctrl) => (
              <div key={ctrl.label} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#8a9488]">{ctrl.label}</span>
                  <span className="font-mono-num font-semibold text-[#c2ccc0]">
                    {ctrl.val}
                  </span>
                </div>
                <input
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={ctrl.raw}
                  onChange={(e) => ctrl.onChange(Number(e.target.value))}
                  className="terminal-slider-muted w-full"
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function MissionView({
  theme,
  strategy,
  gas,
  gasLoading = false,
  isLiveMode = false,
  runnerRunning = false,
  onChangeStrategy,
  onSelectModeProfile,
  onCustomizeModePolicy,
  onResetModePolicy,
  onSaveSettings,
  onGoToArena,
}: MissionViewProps) {
  const [selectedDungeon, setSelectedDungeon] = useState<DungeonMode>("lootBag");
  const [openTuning, setOpenTuning] = useState<Record<MissionType, boolean>>({
    beast_farm: false,
    level_grind: false,
  });
  const [showGasAdvanced, setShowGasAdvanced] = useState(false);
  const [showProfileGuide, setShowProfileGuide] = useState(false);
  const [rpcDraft, setRpcDraft] = useState(strategy.customRpcUrl);
  const [rpcError, setRpcError] = useState<string | null>(null);

  useEffect(() => {
    setRpcDraft(strategy.customRpcUrl);
    setRpcError(null);
  }, [strategy.customRpcUrl]);

  const commitRpcDraft = () => {
    const trimmed = rpcDraft.trim();
    if (trimmed !== "" && !/^https?:\/\/.+/.test(trimmed)) {
      setRpcError("Must start with https:// or http://");
      return false;
    }
    setRpcError(null);
    if (trimmed !== strategy.customRpcUrl) {
      onChangeStrategy({ customRpcUrl: trimmed });
    }
    return true;
  };

  const dungeonMeta = DUNGEON_META[selectedDungeon];
  const dungeonPolicies = strategy.policies[selectedDungeon];

  const activeGasPreset = GAS_PRESETS.find(
    (g) => g.maxL2 === strategy.maxL2Gfri && g.maxL1Data === strategy.maxL1DataGfri
  );

  return (
    <div className="space-y-6">
      {/* 01 // Dungeon & Mode Strategy */}
      <section className="space-y-4">
        <div>
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-num text-xs font-bold text-[#80ff00]">01</span>
            <h2 className="font-display text-lg font-bold tracking-tight text-[#f4f7f3]">
              Dungeon &amp; Mode Strategy
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#98a296]">
            Pick a dungeon below to configure independent risk profiles for Beast Farming and Leveling Skip. You can mix both modes side by side in Grind.
          </p>
        </div>

        {/* Left-Aligned Dungeon Selector Tabs Attached to Mechanics Strip */}
        <div>
          <div className="grid grid-cols-3 w-full sm:inline-flex sm:w-auto items-center gap-1 rounded-t-[2px] border border-b-0 border-[#1a2619] bg-[#040704] p-1">
            {DUNGEON_ORDER.map((d) => {
              const meta = DUNGEON_META[d];
              const active = selectedDungeon === d;
              const hasCustom =
                strategy.policies[d].beast_farm.customized ||
                strategy.policies[d].level_grind.customized;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDungeon(d)}
                  className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-[2px] px-2 sm:px-3.5 py-2 font-mono-num text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? "border border-[#80ff00]/55 bg-[#0b150b] text-[#f4f7f3]"
                      : "border border-transparent text-[#8a9488] hover:text-[#f4f7f3]"
                  }`}
                >
                  <span className={`h-2 w-2 shrink-0 ${meta.dot}`} />
                  <span className="truncate">{meta.label}</span>
                  {hasCustom && (
                    <span className="h-1.5 w-1.5 shrink-0 bg-[#80ff00]" title="Customized profile" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-[2px] rounded-t-none sm:rounded-tr-[2px] sm:rounded-tl-none border border-[#1a2619] bg-[#040704] px-3.5 py-2.5">
            <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#80ff00] mr-1">
              {dungeonMeta.label} Mechanics:
            </span>
            {dungeonMeta.traits.map((trait) => (
              <span
                key={trait}
                className="rounded-[2px] border border-[#1f2e1e] bg-black px-2 py-0.5 font-mono-num text-[10px] text-[#c2ccc0]"
              >
                {trait}
              </span>
            ))}
          </div>
        </div>

        {/* Side-by-Side Mode Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {/* Card A: Beast Farming */}
          <div className="sharp-surface relative p-4 sm:p-5 flex flex-col justify-between space-y-4">
            {theme === "christmas" && (
              <PixelSnowCap variant="medium" alignClass="left-5" />
            )}
            <ModePolicyHeaderAndControls
              dungeon={selectedDungeon}
              mode="beast_farm"
              policy={dungeonPolicies.beast_farm}
              isDefault={strategy.mission === "beast_farm"}
              tuningOpen={openTuning.beast_farm}
              onToggleTuning={() =>
                setOpenTuning((prev) => ({ ...prev, beast_farm: !prev.beast_farm }))
              }
              onOpenGuide={() => setShowProfileGuide(true)}
              onSetDefault={() => onChangeStrategy({ mission: "beast_farm" })}
              onSelectProfile={(profile) =>
                onSelectModeProfile(selectedDungeon, "beast_farm", profile)
              }
              onCustomize={(patch) =>
                onCustomizeModePolicy(selectedDungeon, "beast_farm", patch)
              }
              onReset={() => onResetModePolicy(selectedDungeon, "beast_farm")}
            />

            {/* Beast Farming Delivery Settings */}
            <div className="border-t border-[#182218] pt-3.5 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-[#c7d1c5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={strategy.autoSweepBeasts}
                  onChange={(e) =>
                    onChangeStrategy({ autoSweepBeasts: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded-none accent-[#80ff00] cursor-pointer"
                />
                <span>Auto-sweep captured beasts</span>
              </label>

              {strategy.autoSweepBeasts && (
                <div className="inline-flex items-center gap-2 font-mono-num text-xs text-[#c7d1c5]">
                  <span className="text-[11px] text-[#8a9488]">BATCH EVERY</span>
                  <NumberStepper
                    value={strategy.beastBatchSize}
                    min={1}
                    max={30}
                    ariaLabel="Beast auto-sweep batch size"
                    onChange={(next) => onChangeStrategy({ beastBatchSize: next })}
                  />
                  <span className="text-[11px] text-[#8a9488]">BEASTS</span>
                </div>
              )}
            </div>
          </div>

          {/* Card B: Leveling Skip */}
          <div className="sharp-surface relative p-4 sm:p-5 flex flex-col justify-between space-y-4">
            {theme === "christmas" && (
              <PixelSnowCap variant="short" alignClass="right-5" />
            )}
            <ModePolicyHeaderAndControls
              dungeon={selectedDungeon}
              mode="level_grind"
              policy={dungeonPolicies.level_grind}
              isDefault={strategy.mission === "level_grind"}
              tuningOpen={openTuning.level_grind}
              onToggleTuning={() =>
                setOpenTuning((prev) => ({ ...prev, level_grind: !prev.level_grind }))
              }
              onOpenGuide={() => setShowProfileGuide(true)}
              onSetDefault={() => onChangeStrategy({ mission: "level_grind" })}
              onSelectProfile={(profile) =>
                onSelectModeProfile(selectedDungeon, "level_grind", profile)
              }
              onCustomize={(patch) =>
                onCustomizeModePolicy(selectedDungeon, "level_grind", patch)
              }
              onReset={() => onResetModePolicy(selectedDungeon, "level_grind")}
            />

            {/* Leveling Skip Target & Batched Auto-Return Settings */}
            <div className="border-t border-[#182218] pt-3.5 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-mono-num text-xs">
                  <span className="text-[#c7d1c5]">STOP &amp; RETURN TARGET</span>
                  <span className="font-bold text-sky-300">LEVEL {strategy.targetLevel}</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={30}
                  value={strategy.targetLevel}
                  onChange={(e) =>
                    onChangeStrategy({ targetLevel: Number(e.target.value) })
                  }
                  className="terminal-slider-cyan w-full"
                />
                <div className="flex items-center justify-between font-mono-num text-[10px] text-[#737e71]">
                  <span>LV.5 FAST</span>
                  <span>LV.10-15 SWEET SPOT</span>
                  <span>LV.30 DEEP</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#141d14] pt-3">
                <label className="inline-flex items-center gap-2 text-xs text-[#c7d1c5] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={strategy.autoReturnSurviving}
                    onChange={(e) =>
                      onChangeStrategy({ autoReturnSurviving: e.target.checked })
                    }
                    className="h-3.5 w-3.5 rounded-none accent-sky-400 cursor-pointer"
                  />
                  <span>Auto-return surviving NFTs</span>
                </label>

                {strategy.autoReturnSurviving && (
                  <div className="inline-flex items-center gap-2 font-mono-num text-xs text-[#c7d1c5]">
                    <span className="text-[11px] text-[#8a9488]">BATCH EVERY</span>
                    <NumberStepper
                      value={strategy.returnBatchSize}
                      min={1}
                      max={20}
                      ariaLabel="Surviving NFT auto-return batch size"
                      onChange={(next) => onChangeStrategy({ returnBatchSize: next })}
                    />
                    <span className="text-[11px] text-[#8a9488]">OR END</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 02 // Gas Protection, Limits & RPC */}
      <section id="gas-protection" className="sharp-surface relative p-4 sm:p-5 space-y-4 scroll-mt-20">
        {theme === "christmas" && (
          <PixelSnowCap variant="ledge-right" alignClass="right-6" />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-num text-xs font-bold text-[#80ff00]">02</span>
            <h2 className="font-display text-lg font-bold tracking-tight text-[#f4f7f3]">
              Gas Protection, Limits &amp; RPC
            </h2>
          </div>
          <span className="rounded-[2px] border border-[#1d2c1b] bg-black px-2 py-0.5 font-mono-num text-[10px] uppercase tracking-wider text-[#8a9488]">
            AUTO-PAUSES ABOVE 100% OF LIMIT
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Gas Limit Card (2 cols) */}
          <div className="card-surface lg:col-span-2 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#c7d1c5]">
                  STARKNET GAS AUTO-PAUSE LIMIT
                </div>
                <div className="text-[11px] text-[#7a8478] mt-0.5">
                  Header badge switches to GAS: PAUSED during spikes and resumes automatically when fees drop.
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!activeGasPreset && (
                  <span className="rounded-[2px] border border-[#2a3b28] bg-[#0b110b] px-1.5 py-0.5 font-mono-num text-[9px] font-semibold uppercase text-[#c7d1c5]">
                    CUSTOM
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowGasAdvanced((v) => !v)}
                  title="Edit exact gfri thresholds"
                  aria-label="Toggle exact gas gfri limits"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors cursor-pointer ${
                    showGasAdvanced || !activeGasPreset
                      ? "border-[#80ff00]/65 bg-[#80ff00]/12 text-[#80ff00]"
                      : "border-[#223320] bg-black text-[#8a9488] hover:border-[#80ff00]/50 hover:text-[#f4f7f3]"
                  }`}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Live Network Gas vs Max Thresholds */}
            <div className="rounded-[2px] border border-[#1a2619] bg-black p-3 space-y-2.5">
              {gasLoading ? (
                <div className="py-2 text-center font-mono-num text-[11px] text-[#80ff00] animate-pulse">
                  Fetching live Starknet gas...
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono-num text-[10px]">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-[2px] border px-1.5 py-0.5 font-bold uppercase ${
                          gas.status === "spike"
                            ? "border-[#ff4d4d]/55 bg-[#160606] text-[#ff8888]"
                            : gas.status === "high"
                              ? "border-orange-400/45 bg-[#120a04] text-orange-200"
                              : gas.status === "moderate"
                                ? "border-yellow-400/35 bg-[#0e0d05] text-yellow-200"
                                : "border-[#233321] bg-[#090e09] text-[#80ff00]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 ${
                            gas.status === "spike"
                              ? "bg-[#ff4d4d]"
                              : gas.status === "high"
                                ? "bg-orange-400"
                                : gas.status === "moderate"
                                  ? "bg-yellow-400"
                                  : "bg-[#80ff00]"
                          }`}
                        />
                        {gas.status === "spike"
                          ? "PAUSED (SPIKE)"
                          : gas.status === "high"
                            ? "HIGH"
                            : gas.status === "moderate"
                              ? "MEDIUM"
                              : "LOW"}
                      </span>
                      <span className="text-[#98a296]">
                        ~{gas.estStrkPerMove.toFixed(4)} STRK/move
                      </span>
                    </div>
                    <span className="text-[#6d776b]">Updated {gas.updatedAt}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      {
                        label: "LIVE L2 GAS",
                        current: gas.l2Gfri,
                        max: strategy.maxL2Gfri,
                      },
                      {
                        label: "LIVE L1 DATA",
                        current: gas.l1DataGfri,
                        max: strategy.maxL1DataGfri,
                      },
                    ].map((m) => {
                      const ratio = m.max > 0 ? m.current / m.max : 0;
                      const over = m.max > 0 && m.current > m.max;
                      const warn = !over && ratio >= 0.8;
                      const pct = Math.min(100, Math.max(4, Math.round(ratio * 100)));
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
                                <span className="ml-1.5 text-[9px] font-bold text-[#ff7070]">
                                  OVER LIMIT
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden border border-[#1d2b1c] bg-[#040704]">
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
                </>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {GAS_PRESETS.map((gp) => {
                const active = activeGasPreset?.id === gp.id;
                return (
                  <button
                    key={gp.id}
                    type="button"
                    onClick={() =>
                      onChangeStrategy({
                        maxL2Gfri: gp.maxL2,
                        maxL1DataGfri: gp.maxL1Data,
                      })
                    }
                    className={`rounded-[2px] border px-3 py-2 text-left transition-colors cursor-pointer ${
                      active
                        ? "border-[#80ff00]/65 bg-[#0b150b]"
                        : "border-[#1a2619] bg-black hover:border-[#2e442c]"
                    }`}
                  >
                    <div className="font-mono-num text-xs font-bold text-[#f4f7f3]">
                      {gp.label}
                    </div>
                    <div className="text-[11px] text-[#8a9488] mt-0.5">{gp.desc}</div>
                  </button>
                );
              })}
            </div>

            {showGasAdvanced && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#141d14] pt-3">
                <div className="space-y-1.5">
                  <span className="block font-mono-num text-[10px] uppercase tracking-wider text-[#8a9488]">
                    MAX L2 GAS (GFRI)
                  </span>
                  <NumberStepper
                    value={strategy.maxL2Gfri}
                    min={10}
                    max={500}
                    step={5}
                    fullWidth
                    ariaLabel="Max L2 Gas (gfri)"
                    onChange={(next) => onChangeStrategy({ maxL2Gfri: next })}
                  />
                  <span className="block font-mono-num text-[10px] text-[#6d776b]">
                    Live: {gas.l2Gfri.toFixed(1)} gfri · Normal ~18 gfri
                  </span>
                </div>

                <div className="space-y-1.5">
                  <span className="block font-mono-num text-[10px] uppercase tracking-wider text-[#8a9488]">
                    MAX L1 DATA (GFRI)
                  </span>
                  <NumberStepper
                    value={strategy.maxL1DataGfri}
                    min={100}
                    max={20000}
                    step={100}
                    fullWidth
                    ariaLabel="Max L1 Data Gas (gfri)"
                    onChange={(next) => onChangeStrategy({ maxL1DataGfri: next })}
                  />
                  <span className="block font-mono-num text-[10px] text-[#6d776b]">
                    Live: {gas.l1DataGfri.toFixed(1)} gfri · Minor impact (~0.0016 STRK per 1000 gfri)
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* STRK Safety Floor */}
          <div className="card-surface p-4 flex flex-col justify-between space-y-2">
            <div>
              <span className="block font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#c7d1c5]">
                STRK SAFETY FLOOR
              </span>
              <span className="block text-[11px] text-[#7a8478] mt-0.5">
                Stops opening new runs below this wallet balance.
              </span>
            </div>
            <div className="space-y-1.5">
              <NumberStepper
                value={strategy.strkFloor}
                min={0}
                max={500}
                step={1}
                fullWidth
                ariaLabel="STRK Safety Floor"
                onChange={(next) => onChangeStrategy({ strkFloor: next })}
              />
              <span className="block font-mono-num text-[10px] text-[#6d776b]">
                Keeps gas reserve for settling &amp; sweeps
              </span>
            </div>
          </div>
        </div>

        {/* RPC + Save Footer */}
        <div className="border-t border-[#182218] pt-4 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 flex-1 max-w-xl">
            <label
              htmlFor="mission-rpc-input"
              className="block font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#8a9488]"
            >
              STARKNET RPC ENDPOINT
            </label>
            <input
              id="mission-rpc-input"
              type="text"
              value={rpcDraft}
              onChange={(e) => {
                setRpcDraft(e.target.value);
                if (rpcError) setRpcError(null);
              }}
              onBlur={() => {
                commitRpcDraft();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitRpcDraft();
                }
              }}
              placeholder="https://starknet-mainnet.g.alchemy.com/..."
              className={INPUT_SHARP}
            />
            {rpcError && (
              <span className="block font-mono-num text-[10px] text-[#ff7070]">
                {rpcError}
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full lg:w-auto shrink-0">
            {isLiveMode && runnerRunning && (
              <span className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#80ff00] text-center sm:text-left">
                LIVE SYNCED
              </span>
            )}
            <button type="button" onClick={onGoToArena} className={`${BTN_HIGHLIGHT} w-full sm:w-auto`}>
              Go to Grind
            </button>
            <button
              type="button"
              onClick={() => {
                if (!commitRpcDraft()) return;
                onSaveSettings();
              }}
              className={`${BTN_PRIMARY} w-full sm:w-auto`}
            >
              Save &amp; Apply Settings
            </button>
          </div>
        </div>
      </section>

      {/* Risk Profile Guide & Comparison Modal */}
      {showProfileGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm"
          onClick={() => setShowProfileGuide(false)}
        >
          <div
            className="sharp-surface w-full max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#182218] pb-3.5">
              <div>
                <div className="font-mono-num text-[10px] font-bold uppercase tracking-[0.16em] text-[#80ff00]">
                  RISK PROFILE GUIDE
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-[#f4f7f3]">
                  Combat Rules &amp; Preset Comparison
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileGuide(false)}
                aria-label="Close guide"
                className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-[#223320] bg-black text-[#98a296] hover:border-[#80ff00] hover:text-[#f4f7f3] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="card-surface p-3 space-y-1">
                <div className="font-mono-num text-[11px] font-bold text-[#f4f7f3]">
                  Explore Safety
                </div>
                <p className="text-[11px] leading-relaxed text-[#98a296]">
                  Heals before exploring so your HP covers this percentile of possible ambush or trap hits without getting one-shot.
                </p>
              </div>
              <div className="card-surface p-3 space-y-1">
                <div className="font-mono-num text-[11px] font-bold text-[#f4f7f3]">
                  Common Fights
                </div>
                <p className="text-[11px] leading-relaxed text-[#98a296]">
                  Minimum win chance required to fight plain mobs or already-claimed beasts instead of fleeing.
                </p>
              </div>
              <div className="card-surface p-3 space-y-1">
                <div className="font-mono-num text-[11px] font-bold text-[#f4f7f3]">
                  Named Beasts (T3-T5)
                </div>
                <p className="text-[11px] leading-relaxed text-[#98a296]">
                  Minimum win chance required to engage claimable Tier 3-5 named beasts.
                </p>
              </div>
              <div className="card-surface p-3 space-y-1">
                <div className="font-mono-num text-[11px] font-bold text-[#f4f7f3]">
                  Rare Beasts (T1-T2)
                </div>
                <p className="text-[11px] leading-relaxed text-[#98a296]">
                  Minimum win chance required for rare claimable Tier 1-2 named beasts. Lower thresholds take bolder hunts.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-[2px] border border-[#182218] bg-black">
              <table className="w-full text-left font-mono-num text-[11px]">
                <thead>
                  <tr className="border-b border-[#182218] text-[10px] uppercase tracking-wider text-[#7a8478]">
                    <th className="px-3 py-2.5">Rule</th>
                    {PROFILE_ORDER.map((pid) => (
                      <th key={pid} className="px-3 py-2.5 text-[#f4f7f3]">
                        {RISK_PROFILE_PRESETS[pid].label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#141d14] text-[#c2ccc0]">
                  <tr>
                    <td className="px-3 py-2 text-[#8a9488]">Explore Safety</td>
                    {PROFILE_ORDER.map((pid) => (
                      <td key={pid} className="px-3 py-2 font-semibold">
                        {(RISK_PROFILE_PRESETS[pid].params.healthFloor * 100).toFixed(1)}% SAFE
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#8a9488]">Common Fights</td>
                    {PROFILE_ORDER.map((pid) => (
                      <td key={pid} className="px-3 py-2 font-semibold">
                        {Math.round((1 - RISK_PROFILE_PRESETS[pid].params.fightRisk) * 100)}% MIN WIN
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#8a9488]">Named (T3-T5)</td>
                    {PROFILE_ORDER.map((pid) => (
                      <td key={pid} className="px-3 py-2 font-semibold">
                        {Math.round((1 - RISK_PROFILE_PRESETS[pid].params.namedFightRisk) * 100)}% MIN WIN
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-[#8a9488]">Rare (T1-T2)</td>
                    {PROFILE_ORDER.map((pid) => (
                      <td key={pid} className="px-3 py-2 font-semibold text-[#80ff00]">
                        {Math.round((1 - RISK_PROFILE_PRESETS[pid].params.rareFightRisk) * 100)}% MIN WIN
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
