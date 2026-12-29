"use client";

import React, { useMemo, useState } from "react";
import type { SortMode, ThemeId } from "@/types/notes";
import type { AmbientSoundId } from "@/lib/ambient-audio";
import type {
  PenPageOrientation,
  PenScrollDirection,
  SketchPaperBg,
} from "@/lib/sketch";
import {
  loadMobilePrefs,
  resetMobilePrefs,
  saveMobilePrefs,
  type MobileUserPrefs,
} from "@/lib/user-preferences";
import {
  ArrowLeftGlyph,
  BackupGlyph,
  CheckGlyph,
  DownloadGlyph,
  ExternalLinkGlyph,
  WifiSyncGlyph,
} from "@/components/icons/UiGlyphs";
import {
  MOBILE_APP_VERSION,
  MOBILE_RELEASES_URL,
  type MobileUpdateCheckResult,
  type MobileUpdateProgress,
} from "@/lib/mobile-updater";
import { openExternalUrl } from "@/lib/external-links";
import { spawnClickRipple } from "@/lib/motion";
import {
  COMPANION_CHANGED_EVENT,
  COMPANION_RANK_TIERS,
  computeCompanionEconomy,
  loadCompanionProfile,
  type CompanionProfileState,
} from "@/lib/companion";
import {
  CoinAmount,
  CompanionSceneBackdrop,
  CompanionSprite,
  type MeadowMood,
} from "@/components/CompanionArt";
import { CompanionForegroundLayer } from "@/components/CompanionSceneLayers";
import { CompanionWardrobePanel } from "@/components/CompanionWardrobePanel";

export type SettingsTab = "companion" | "quick" | "writing" | "look" | "timer";

interface SettingsViewProps {
  notesCount: number;
  foldersCount: number;
  weeklyFocusMinutes: number;
  completedTasksCount: number;
  theme: ThemeId;
  layoutMode: "grid" | "list";
  sortMode: SortMode;
  focusMinutes: number;
  breakMinutes: number;
  ambientSound: AmbientSoundId;
  soundEnabled: boolean;
  initialTab?: SettingsTab;
  onClaimedBonus?: (rewardXp: number, streakDays: number) => void;
  onChangeTheme: (theme: ThemeId) => void;
  onChangeLayout: (layout: "grid" | "list") => void;
  onChangeSort: (sort: SortMode) => void;
  onUpdateTimerDurations: (focus: number, brk: number) => void;
  onChangeAmbient: (sound: AmbientSoundId) => void;
  onToggleSound: () => void;
  onOpenSync: () => void;
  onOpenBackup: () => void;
  mobileUpdate?: MobileUpdateCheckResult;
  mobileUpdateProgress?: MobileUpdateProgress;
  onCheckForUpdates?: () => Promise<void>;
  onDownloadUpdate?: (url: string) => void;
  onBack: () => void;
}

const THEME_CARDS: Array<{
  id: ThemeId;
  label: string;
  desc: string;
  bg: string;
  card: string;
  ink: string;
  accent: string;
}> = [
  {
    id: "light",
    label: "Light",
    desc: "Clean white paper for bright rooms",
    bg: "#f5f4f1",
    card: "#ffffff",
    ink: "#1c1b1a",
    accent: "#833f4d",
  },
  {
    id: "sepia",
    label: "Warm Paper",
    desc: "Soft cream tone that eases eye strain",
    bg: "#efe8da",
    card: "#fcf9f3",
    ink: "#261f18",
    accent: "#7d3947",
  },
  {
    id: "slate",
    label: "Slate",
    desc: "Cool blue-gray for calm evening study",
    bg: "#131922",
    card: "#212b3b",
    ink: "#edf2f7",
    accent: "#e29aa8",
  },
  {
    id: "dark",
    label: "Dark",
    desc: "Deep charcoal for night writing",
    bg: "#161618",
    card: "#252529",
    ink: "#f2f0ed",
    accent: "#d48a98",
  },
];

const PAGE_COLOR_OPTIONS: Array<{ value: string | null; label: string; swatch: string }> = [
  { value: null, label: "Auto", swatch: "var(--bg-canvas)" },
  { value: "#ffffff", label: "White", swatch: "#ffffff" },
  { value: "#faf5e8", label: "Cream", swatch: "#faf5e8" },
  { value: "#edf5ef", label: "Sage", swatch: "#edf5ef" },
  { value: "#eef3f8", label: "Mist", swatch: "#eef3f8" },
  { value: "#1e232c", label: "Charcoal", swatch: "#1e232c" },
  { value: "#0f1012", label: "Black", swatch: "#0f1012" },
];

const PAPER_TEMPLATE_OPTIONS: Array<{ id: SketchPaperBg; label: string }> = [
  { id: "plain", label: "Blank" },
  { id: "ruled", label: "Lined" },
  { id: "ruled-narrow", label: "Narrow" },
  { id: "grid", label: "Grid" },
  { id: "grid-small", label: "Small Grid" },
  { id: "cornell", label: "Cornell" },
  { id: "music", label: "Music" },
];

function MiniTemplatePreview({
  bg,
  paperColor,
}: {
  bg: SketchPaperBg;
  paperColor: string | null;
}) {
  const fill = paperColor ?? "#faf6ef";
  const isDark =
    paperColor !== null &&
    (paperColor.toLowerCase() === "#1e232c" || paperColor.toLowerCase() === "#0f1012");
  const stroke = isDark ? "rgba(255,255,255,0.22)" : "rgba(90,78,66,0.24)";
  const accent = isDark ? "rgba(212,138,152,0.45)" : "rgba(180,82,92,0.34)";
  return (
    <svg viewBox="0 0 60 44" className="h-full w-full" aria-hidden="true">
      <rect width="60" height="44" rx="4" fill={fill} />
      {(bg === "ruled" || bg === "ruled-narrow") && (
        <>
          <line x1="11" y1="0" x2="11" y2="44" stroke={accent} strokeWidth="0.9" />
          {Array.from({ length: bg === "ruled-narrow" ? 9 : 6 }).map((_, i) => (
            <line
              key={i}
              x1="0"
              x2="60"
              y1={bg === "ruled-narrow" ? 5 + i * 4.4 : 7 + i * 6.2}
              y2={bg === "ruled-narrow" ? 5 + i * 4.4 : 7 + i * 6.2}
              stroke={stroke}
              strokeWidth="0.8"
            />
          ))}
        </>
      )}
      {(bg === "grid" || bg === "grid-small") && (
        <>
          {Array.from({ length: bg === "grid-small" ? 11 : 7 }).map((_, i) => (
            <line
              key={`v-${i}`}
              x1={bg === "grid-small" ? i * 5.5 : i * 9}
              x2={bg === "grid-small" ? i * 5.5 : i * 9}
              y1="0"
              y2="44"
              stroke={stroke}
              strokeWidth="0.6"
            />
          ))}
          {Array.from({ length: bg === "grid-small" ? 8 : 5 }).map((_, i) => (
            <line
              key={`h-${i}`}
              y1={bg === "grid-small" ? i * 5.5 : i * 9}
              y2={bg === "grid-small" ? i * 5.5 : i * 9}
              x1="0"
              x2="60"
              stroke={stroke}
              strokeWidth="0.6"
            />
          ))}
        </>
      )}
      {bg === "cornell" && (
        <>
          <line x1="0" x2="60" y1="8" y2="8" stroke={accent} strokeWidth="0.9" />
          <line x1="18" x2="18" y1="8" y2="35" stroke={accent} strokeWidth="0.9" />
          <line x1="0" x2="60" y1="35" y2="35" stroke={accent} strokeWidth="0.9" />
          {[14, 20, 26, 31].map((y) => (
            <line key={y} x1="18" x2="58" y1={y} y2={y} stroke={stroke} strokeWidth="0.7" />
          ))}
        </>
      )}
      {bg === "music" &&
        [10, 26].map((top) =>
          [0, 2.5, 5, 7.5, 10].map((dy) => (
            <line
              key={`${top}-${dy}`}
              x1="4"
              x2="56"
              y1={top + dy}
              y2={top + dy}
              stroke={stroke}
              strokeWidth="0.65"
            />
          ))
        )}
    </svg>
  );
}

function SettingSwitchRow({
  label,
  hint,
  checked,
  onToggle,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className="flex min-h-[60px] items-center justify-between gap-4 rounded-xl border px-4 py-3"
      style={{
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold text-[var(--text-primary)]">
          {label}
        </span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-[var(--text-secondary)]">
          {hint}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className="relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors"
        style={{
          backgroundColor: checked ? "var(--accent)" : "var(--bg-chrome)",
          borderColor: checked ? "var(--accent)" : "var(--border-control)",
        }}
      >
        <span
          className="h-5 w-5 rounded-full transition-transform"
          style={{
            backgroundColor: checked ? "var(--accent-fg)" : "var(--text-secondary)",
            transform: checked ? "translateX(22px)" : "translateX(3px)",
          }}
        />
      </button>
    </div>
  );
}

export function SettingsView({
  notesCount,
  foldersCount,
  weeklyFocusMinutes,
  completedTasksCount,
  theme,
  layoutMode,
  sortMode,
  focusMinutes,
  breakMinutes,
  ambientSound,
  soundEnabled,
  initialTab = "companion",
  onClaimedBonus,
  onChangeTheme,
  onChangeLayout,
  onChangeSort,
  onUpdateTimerDurations,
  onChangeAmbient,
  onToggleSound,
  onOpenSync,
  onOpenBackup,
  mobileUpdate,
  mobileUpdateProgress,
  onCheckForUpdates,
  onDownloadUpdate,
  onBack,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [prefs, setPrefs] = useState<MobileUserPrefs>(() => loadMobilePrefs());
  const [companionProfile, setCompanionProfile] = useState<CompanionProfileState>(() =>
    loadCompanionProfile()
  );
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  React.useEffect(() => {
    const sync = () => setCompanionProfile(loadCompanionProfile());
    window.addEventListener(COMPANION_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(COMPANION_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const flashSaved = () => {
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1100);
  };

  const updatePrefs = (patch: Partial<MobileUserPrefs>) => {
    const next = saveMobilePrefs(patch);
    setPrefs(next);
    flashSaved();
  };

  const economy = useMemo(
    () =>
      computeCompanionEconomy(
        { notesCount, foldersCount, weeklyFocusMinutes, completedTasksCount },
        companionProfile
      ),
    [companionProfile, completedTasksCount, foldersCount, notesCount, weeklyFocusMinutes]
  );

  const xpStats = useMemo(() => {
    const nextTier = COMPANION_RANK_TIERS[economy.level] ?? null;
    return {
      xp: economy.totalXp,
      pawCoins: economy.pawCoins,
      level: economy.level,
      rankName: economy.rankTitle,
      nextTier,
      progressPct: Math.max(4, economy.progressPct),
      badges: [
        { id: "notes", label: "Notes", value: notesCount, goal: 20, done: notesCount >= 20 },
        { id: "focus", label: "Focus Min", value: weeklyFocusMinutes, goal: 120, done: weeklyFocusMinutes >= 120 },
        { id: "folders", label: "Folders", value: foldersCount, goal: 5, done: foldersCount >= 5 },
        { id: "tasks", label: "Tasks Done", value: completedTasksCount, goal: 10, done: completedTasksCount >= 10 },
      ],
    };
  }, [completedTasksCount, economy, foldersCount, notesCount, weeklyFocusMinutes]);

  const heroMood: MeadowMood =
    theme === "sepia" ? "sunset" : theme === "slate" ? "twilight" : theme === "dark" ? "night" : "day";

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 pt-4 pb-16 sm:px-6 sm:pt-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={(e) => {
              spawnClickRipple(e);
              onBack();
            }}
            aria-label="Back to notes"
            className="ui-press ui-ripple-host flex h-11 items-center gap-1.5 rounded-xl border px-3 text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <ArrowLeftGlyph size={15} />
            <span>Back</span>
          </button>
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[26px]">
              Settings
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Every change saves automatically.
            </p>
          </div>
        </div>

        <span
          aria-live="polite"
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-opacity"
          style={{
            borderColor: savedNotice ? "var(--accent)" : "var(--border-subtle)",
            backgroundColor: savedNotice ? "var(--surface-selected)" : "var(--bg-elevated)",
            color: savedNotice ? "var(--accent)" : "var(--text-secondary)",
          }}
        >
          <CheckGlyph size={13} />
          <span>{savedNotice ? "Saved" : "Auto-save on"}</span>
        </span>
      </div>

      {/* Gamified Study Desk Card (100% real counts) */}
      <section
        aria-label="Study desk progress"
        className="overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-[148px_1fr] sm:items-center sm:p-6">
          <div className="relative h-28 w-full overflow-hidden rounded-xl border sm:h-32 sm:w-[148px]" style={{ borderColor: "var(--border-subtle)" }}>
            <CompanionSceneBackdrop
              background={companionProfile.equippedBackground}
              meadowMood={heroMood}
              meadowWeather="clear"
              isNightSky={heroMood === "night" || heroMood === "twilight"}
              reducedMotion={false}
              suspended={false}
              isRunning={false}
              phase="init"
              bloomCount={2}
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center">
              <CompanionSprite
                animal={companionProfile.equippedAnimal}
                hat={companionProfile.equippedHat}
                pose="sit"
                idleTick={0}
                width={58}
                height={60}
              />
            </div>
            <CompanionForegroundLayer
              background={companionProfile.equippedBackground}
              isNightSky={heroMood === "night" || heroMood === "twilight"}
              meadowWeather="clear"
              reducedMotion={true}
              suspended={true}
              isRunning={false}
              phase="init"
              compact={true}
            />
            <div
              className="absolute inset-x-0 bottom-0 z-20 px-2.5 py-1 text-[11px] font-bold tracking-wide text-white"
              style={{
                background: "linear-gradient(to top, rgba(0,0,0,0.72), transparent)",
              }}
            >
              Level {xpStats.level}
            </div>
          </div>

          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  {companionProfile.displayName ? companionProfile.displayName : "Desk Rank"}
                </p>
                <h2 className="text-[20px] font-bold text-[var(--text-primary)]">
                  {xpStats.rankName}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold tabular-nums">
                <span className="text-[var(--accent)]">
                  {xpStats.xp} XP
                  {xpStats.nextTier ? (
                    <span className="font-normal text-[var(--text-secondary)]">
                      {" "}
                      / {xpStats.nextTier.minXp}
                    </span>
                  ) : (
                    <span className="font-normal text-[var(--text-secondary)]"> (Top)</span>
                  )}
                </span>
                <span
                  className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-bold"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                    color: "var(--text-primary)",
                  }}
                >
                  <CoinAmount amount={xpStats.pawCoins} size={15} animated />
                </span>
              </div>
            </div>

            <div
              role="progressbar"
              aria-valuenow={xpStats.progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progress to next desk rank"
              className="h-3 w-full overflow-hidden rounded-full border"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${xpStats.progressPct}%`,
                  backgroundColor: "var(--accent)",
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {xpStats.badges.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl border px-3 py-2"
                  style={{
                    backgroundColor: b.done ? "var(--surface-selected)" : "var(--bg-canvas)",
                    borderColor: b.done ? "var(--accent)" : "var(--border-subtle)",
                  }}
                >
                  <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    {b.label}
                  </span>
                  <span
                    className="mt-0.5 block text-[14px] font-bold tabular-nums"
                    style={{
                      color: b.done ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    {b.value}
                    <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                      {" "}
                      / {b.goal}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Spacious Category Tabs */}
      <nav
        aria-label="Settings sections"
        className="flex gap-2 overflow-x-auto pb-1"
      >
        {(
          [
            { id: "companion", label: "Companion" },
            { id: "quick", label: "Quick Access" },
            { id: "writing", label: "Writing & Page" },
            { id: "look", label: "Look & Feel" },
            { id: "timer", label: "Timer & Sync" },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => setActiveTab(tab.id)}
              className="ui-press min-h-[44px] shrink-0 cursor-pointer rounded-xl border px-4 text-[13.5px] font-semibold transition-colors"
              style={{
                backgroundColor: active ? "var(--surface-selected)" : "var(--bg-elevated)",
                borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                color: active ? "var(--accent)" : "var(--text-primary)",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Tab Content */}
      {activeTab === "companion" && (
        <CompanionWardrobePanel
          profile={companionProfile}
          pawCoins={xpStats.pawCoins}
          theme={theme}
          onProfileChange={(next) => {
            setCompanionProfile(next);
            flashSaved();
          }}
          onClaimedBonus={onClaimedBonus}
        />
      )}

      {activeTab === "quick" && (
        <section aria-label="Quick Access customization" className="space-y-4">
          <div>
            <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
              Pen Toolbar Shortcuts
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Hide buttons you rarely use to keep your writing bar calm.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SettingSwitchRow
              label="Focus Button (Eye)"
              hint="Hides distractions and gives your page more room."
              checked={prefs.showFocusBtn}
              onToggle={() => updatePrefs({ showFocusBtn: !prefs.showFocusBtn })}
            />
            <SettingSwitchRow
              label="Floating Window Button"
              hint="Opens a reference note, photo, or PDF on top of your page."
              checked={prefs.showFloatBtn}
              onToggle={() => updatePrefs({ showFloatBtn: !prefs.showFloatBtn })}
            />
            <SettingSwitchRow
              label="Straighten Shapes Button"
              hint="Quick toggle to snap messy lines, circles, and boxes."
              checked={prefs.showStraightenBtn}
              onToggle={() =>
                updatePrefs({ showStraightenBtn: !prefs.showStraightenBtn })
              }
            />
            <SettingSwitchRow
              label="Hand Scroll Button"
              hint="Move around the page without drawing any ink."
              checked={prefs.showHandBtn}
              onToggle={() => updatePrefs({ showHandBtn: !prefs.showHandBtn })}
            />
            <SettingSwitchRow
              label="Quick Color Circles"
              hint="Shows your 5 favorite ink colors right on the bar."
              checked={prefs.showQuickColors}
              onToggle={() => updatePrefs({ showQuickColors: !prefs.showQuickColors })}
            />
            <SettingSwitchRow
              label="Pinned Favorite Pens Bar"
              hint="Keeps your saved pens floating along the side edge."
              checked={prefs.showFavoritePensBar}
              onToggle={() =>
                updatePrefs({ showFavoritePensBar: !prefs.showFavoritePensBar })
              }
            />
          </div>

          <div
            className="space-y-4 rounded-2xl border p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div>
              <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
                Home Screen
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Choose how your notes library opens every time.
              </p>
            </div>
            <SettingSwitchRow
              label="Show Study Timer & Pug on Home"
              hint="Turn off for a simpler list of your folders and notes."
              checked={prefs.showCompanionOnHome}
              onToggle={() =>
                updatePrefs({ showCompanionOnHome: !prefs.showCompanionOnHome })
              }
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                  Default View
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "grid", label: "Cards" },
                      { id: "list", label: "List" },
                    ] as const
                  ).map((opt) => {
                    const active = layoutMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          onChangeLayout(opt.id);
                          flashSaved();
                        }}
                        className="min-h-[44px] cursor-pointer rounded-xl border text-[13.5px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-canvas)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-2">
                <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                  Sort Order
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "name", label: "Name" },
                      { id: "updated", label: "Newest" },
                    ] as const
                  ).map((opt) => {
                    const active = sortMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          onChangeSort(opt.id);
                          flashSaved();
                        }}
                        className="min-h-[44px] cursor-pointer rounded-xl border text-[13.5px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-canvas)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {activeTab === "writing" && (
        <section aria-label="Writing and default page settings" className="space-y-5">
          <div
            className="space-y-4 rounded-2xl border p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div>
              <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
                Default Paper for New Notes
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)]">
                New notes start with these choices, and Note Style remembers them.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {PAPER_TEMPLATE_OPTIONS.map((tpl) => {
                const active = prefs.defaultPaperBg === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePrefs({ defaultPaperBg: tpl.id })}
                    className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-2 transition-colors"
                    style={{
                      backgroundColor: active
                        ? "var(--surface-selected)"
                        : "var(--bg-canvas)",
                      borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                    }}
                  >
                    <div className="aspect-[60/44] w-full overflow-hidden rounded-lg border border-black/10">
                      <MiniTemplatePreview
                        bg={tpl.id}
                        paperColor={prefs.defaultPaperColor}
                      />
                    </div>
                    <span
                      className="text-[12.5px] font-semibold"
                      style={{
                        color: active ? "var(--accent)" : "var(--text-primary)",
                      }}
                    >
                      {tpl.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 pt-1">
              <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                Default Page Color
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                {PAGE_COLOR_OPTIONS.map((opt) => {
                  const active = prefs.defaultPaperColor === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updatePrefs({ defaultPaperColor: opt.value })}
                      className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-full border px-3 text-[12.5px] font-semibold"
                      style={{
                        backgroundColor: active
                          ? "var(--surface-selected)"
                          : "var(--bg-canvas)",
                        borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                        color: active ? "var(--accent)" : "var(--text-primary)",
                      }}
                    >
                      <span
                        className="h-4.5 w-4.5 rounded-full border border-black/25"
                        style={{ backgroundColor: opt.swatch }}
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-3">
              <div className="space-y-2">
                <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                  Page Shape
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "portrait", label: "Tall" },
                      { id: "landscape", label: "Wide" },
                    ] as Array<{ id: PenPageOrientation; label: string }>
                  ).map((opt) => {
                    const active = prefs.defaultOrientation === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updatePrefs({ defaultOrientation: opt.id })}
                        className="min-h-[44px] cursor-pointer rounded-xl border text-[13px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-canvas)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                  Default Text Size
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { size: 18, label: "Small" },
                    { size: 22, label: "Normal" },
                    { size: 28, label: "Large" },
                  ].map((opt) => {
                    const active = Math.round(prefs.textFontSize) === opt.size;
                    return (
                      <button
                        key={opt.size}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updatePrefs({ textFontSize: opt.size })}
                        className="min-h-[44px] cursor-pointer rounded-xl border text-[12.5px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-canvas)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                  Reading Flow
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "vertical", label: "Scroll" },
                      { id: "horizontal", label: "Pages" },
                      { id: "book", label: "Book" },
                    ] as Array<{ id: PenScrollDirection; label: string }>
                  ).map((opt) => {
                    const active = prefs.defaultScrollDirection === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updatePrefs({ defaultScrollDirection: opt.id })}
                        className="min-h-[44px] cursor-pointer rounded-xl border text-[12.5px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-canvas)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SettingSwitchRow
              label="Dark Mode PDF Slides"
              hint="Softly darkens white lecture slides so they feel easy at night."
              checked={prefs.defaultInvertPdfDark}
              onToggle={() =>
                updatePrefs({ defaultInvertPdfDark: !prefs.defaultInvertPdfDark })
              }
            />
            <SettingSwitchRow
              label="Hold Pen to Straighten"
              hint="Pause the pen tip for a moment to snap rough lines and shapes."
              checked={prefs.holdToStraighten}
              onToggle={() =>
                updatePrefs({ holdToStraighten: !prefs.holdToStraighten })
              }
            />
            <SettingSwitchRow
              label="Palm Rejection Lock"
              hint="Only the pen draws. Fingers smoothly scroll and zoom."
              checked={prefs.penOnly}
              onToggle={() => updatePrefs({ penOnly: !prefs.penOnly })}
            />
            <SettingSwitchRow
              label="Double-Tap with Pen to Scroll"
              hint="Double-tap gently with the pen tip to switch between writing and moving."
              checked={prefs.penDoubleTapEnabled}
              onToggle={() =>
                updatePrefs({ penDoubleTapEnabled: !prefs.penDoubleTapEnabled })
              }
            />
          </div>
        </section>
      )}

      {activeTab === "look" && (
        <section aria-label="Theme selection" className="space-y-4">
          <div>
            <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
              App Theme
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Pick the look that feels easiest on your eyes.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {THEME_CARDS.map((card) => {
              const active = theme === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    onChangeTheme(card.id);
                    flashSaved();
                  }}
                  className="flex cursor-pointer flex-col gap-3 rounded-2xl border p-4 text-left transition-colors"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                    boxShadow: active
                      ? "0 0 0 1.5px var(--accent)"
                      : undefined,
                  }}
                >
                  <div
                    className="flex h-20 w-full items-center gap-3 rounded-xl border border-black/10 p-3"
                    style={{ backgroundColor: card.bg }}
                  >
                    <div
                      className="flex h-full flex-1 flex-col justify-center gap-1.5 rounded-lg p-2.5 shadow-sm"
                      style={{ backgroundColor: card.card }}
                    >
                      <span
                        className="h-2.5 w-20 rounded"
                        style={{ backgroundColor: card.ink, opacity: 0.85 }}
                      />
                      <span
                        className="h-2 w-28 rounded"
                        style={{ backgroundColor: card.ink, opacity: 0.35 }}
                      />
                    </div>
                    <span
                      className="h-8 w-8 shrink-0 rounded-full"
                      style={{ backgroundColor: card.accent }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="block text-[15px] font-bold text-[var(--text-primary)]">
                        {card.label}
                      </span>
                      <span className="block text-[12.5px] text-[var(--text-secondary)]">
                        {card.desc}
                      </span>
                    </div>
                    {active && (
                      <span
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }}
                      >
                        <CheckGlyph size={14} />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {activeTab === "timer" && (
        <section aria-label="Timer, sync, and reset options" className="space-y-5">
          <div
            className="space-y-4 rounded-2xl border p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div>
              <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
                Timer Presets
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Choose your usual focus and break length.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { name: "Quick", focus: 15, brk: 3 },
                { name: "Classic", focus: 25, brk: 5 },
                { name: "Deep", focus: 50, brk: 10 },
              ].map((preset) => {
                const active =
                  focusMinutes === preset.focus && breakMinutes === preset.brk;
                return (
                  <button
                    key={preset.name}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      onUpdateTimerDurations(preset.focus, preset.brk);
                      flashSaved();
                    }}
                    className="flex min-h-[68px] cursor-pointer flex-col items-center justify-center rounded-xl border p-3"
                    style={{
                      backgroundColor: active
                        ? "var(--surface-selected)"
                        : "var(--bg-canvas)",
                      borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                    }}
                  >
                    <span
                      className="text-[15px] font-bold"
                      style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                    >
                      {preset.name}
                    </span>
                    <span className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                      {preset.focus} min focus, {preset.brk} min break
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                  Desk Sound
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "off", label: "Off" },
                      { id: "rain", label: "Rain" },
                      { id: "hum", label: "Warm" },
                    ] as const
                  ).map((opt) => {
                    const active = ambientSound === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          onChangeAmbient(opt.id);
                          flashSaved();
                        }}
                        className="min-h-[44px] cursor-pointer rounded-xl border text-[13px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-canvas)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <SettingSwitchRow
                label="End Sound Chime"
                hint="Play a gentle bell when a session finishes."
                checked={soundEnabled}
                onToggle={() => {
                  onToggleSound();
                  flashSaved();
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={onOpenSync}
              className="flex min-h-[68px] cursor-pointer items-center gap-3 rounded-2xl border p-4 text-left hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                style={{
                  backgroundColor: "var(--surface-selected)",
                  color: "var(--accent)",
                }}
              >
                <WifiSyncGlyph size={20} />
              </span>
              <div>
                <span className="block text-[14.5px] font-bold text-[var(--text-primary)]">
                  Sync Devices
                </span>
                <span className="block text-[12.5px] text-[var(--text-secondary)]">
                  Wi-Fi or WebDAV auto-sync between phone, tablet, and PC
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenBackup}
              className="flex min-h-[68px] cursor-pointer items-center gap-3 rounded-2xl border p-4 text-left hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                style={{
                  backgroundColor: "var(--surface-selected)",
                  color: "var(--accent)",
                }}
              >
                <BackupGlyph size={20} />
              </span>
              <div>
                <span className="block text-[14.5px] font-bold text-[var(--text-primary)]">
                  Backup &amp; Restore
                </span>
                <span className="block text-[12.5px] text-[var(--text-secondary)]">
                  Save a full copy of your notes or bring back a backup
                </span>
              </div>
            </button>
          </div>

          <div
            className="space-y-4 rounded-2xl border p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[15.5px] font-bold text-[var(--text-primary)]">
                  App Updates
                </h3>
                <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
                  Checks GitHub Releases once a day for new Android APKs.
                </p>
              </div>
              <span
                className="rounded-xl border px-3 py-1 text-[12px] font-semibold tabular-nums text-[var(--text-secondary)]"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-canvas)",
                }}
              >
                v{mobileUpdate?.currentVersion ?? MOBILE_APP_VERSION}
              </span>
            </div>

            <SettingSwitchRow
              label="Auto-check for updates"
              hint="Quietly checks when you open the app. Works safely offline."
              checked={prefs.autoCheckUpdates}
              onToggle={() => {
                const next = saveMobilePrefs({
                  autoCheckUpdates: !prefs.autoCheckUpdates,
                });
                setPrefs(next);
                flashSaved();
              }}
            />

            <div className="flex flex-wrap items-center gap-2.5">
              {onCheckForUpdates && (
                <button
                  type="button"
                  disabled={mobileUpdate?.status === "checking"}
                  onClick={(e) => {
                    spawnClickRipple(e);
                    void onCheckForUpdates();
                  }}
                  className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-4 text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <DownloadGlyph size={16} />
                  <span>
                    {mobileUpdate?.status === "checking"
                      ? "Checking..."
                      : "Check for Updates"}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = mobileUpdate?.releaseUrl || MOBILE_RELEASES_URL;
                  void openExternalUrl(target);
                }}
                className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-4 text-[13.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <ExternalLinkGlyph size={15} />
                <span>Release Page</span>
              </button>
            </div>

            {mobileUpdate?.status === "up-to-date" && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 rounded-xl border px-3.5 py-3 text-[13px] font-medium text-[var(--text-primary)]"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-canvas)",
                }}
              >
                <CheckGlyph size={16} className="shrink-0 text-[var(--accent)]" />
                <span>
                  You are on the latest version (v{mobileUpdate.currentVersion}).
                </span>
              </div>
            )}

            {mobileUpdate?.status === "available" &&
              mobileUpdate.availableVersion && (
                <div
                  role="status"
                  aria-live="polite"
                  className="space-y-3 rounded-xl border p-4"
                  style={{
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--surface-selected)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[14.5px] font-bold text-[var(--text-primary)]">
                      Version v{mobileUpdate.availableVersion} is ready
                    </span>
                    {mobileUpdate.downloadUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onDownloadUpdate) {
                            onDownloadUpdate(mobileUpdate.downloadUrl!);
                          } else {
                            void openExternalUrl(mobileUpdate.downloadUrl!);
                          }
                        }}
                        className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }}
                      >
                        <DownloadGlyph size={16} />
                        <span>
                          {mobileUpdateProgress?.state === "downloading"
                            ? `Downloading ${mobileUpdateProgress.progressPercent}%`
                            : mobileUpdateProgress?.state === "verifying"
                              ? "Verifying..."
                              : "Update now"}
                        </span>
                      </button>
                    )}
                  </div>
                  {mobileUpdate.notes.length > 0 && (
                    <ul className="list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                      {mobileUpdate.notes.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

            {mobileUpdate?.status === "error" && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-3 text-[12.5px]"
                style={{
                  borderColor: "var(--danger)",
                  backgroundColor: "var(--danger-hover-bg)",
                  color: "var(--text-primary)",
                }}
              >
                <span>
                  {mobileUpdate.error || "Could not check for updates right now."}
                </span>
                {onCheckForUpdates && (
                  <button
                    type="button"
                    onClick={() => void onCheckForUpdates()}
                    className="min-h-[44px] cursor-pointer rounded-xl border px-3.5 text-[13px] font-semibold text-[var(--text-primary)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div>
              <span className="block text-[14px] font-bold text-[var(--text-primary)]">
                Reset Settings
              </span>
              <span className="block text-[12.5px] text-[var(--text-secondary)]">
                Restore default toolbar buttons and paper choices. Your notes stay safe.
              </span>
            </div>
            {confirmReset ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[42px] cursor-pointer rounded-xl border px-3.5 text-[13px] font-semibold text-[var(--text-primary)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = resetMobilePrefs();
                    setPrefs(next);
                    setConfirmReset(false);
                    flashSaved();
                  }}
                  className="min-h-[42px] cursor-pointer rounded-xl px-4 text-[13px] font-semibold text-white"
                  style={{ backgroundColor: "var(--danger)" }}
                >
                  Confirm Reset
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[42px] cursor-pointer rounded-xl border px-4 text-[13px] font-semibold hover:bg-[var(--surface-hover)]"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--danger)",
                }}
              >
                Reset Defaults
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
