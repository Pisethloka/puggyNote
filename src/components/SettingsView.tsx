"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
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
  AllNotesGlyph,
  ArrowLeftGlyph,
  BackupGlyph,
  BellGlyph,
  CheckGlyph,
  ClockGlyph,
  DownloadGlyph,
  ExternalLinkGlyph,
  EyeGlyph,
  FloatWindowGlyph,
  FolderMoveGlyph,
  GridViewGlyph,
  HandPanGlyph,
  ListViewGlyph,
  MoonGlyph,
  PagesGlyph,
  PaletteGlyph,
  PalmLockGlyph,
  PawGlyph,
  PinGlyph,
  RainDropGlyph,
  ResetGlyph,
  ShapesGlyph,
  StylusPenGlyph,
  SunGlyph,
  TimerGlyph,
  TypeGlyph,
  VolumeOffGlyph,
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

export type SettingsTab = "companion" | "look" | "writing" | "timer";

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
  bg: string;
  card: string;
  ink: string;
  accent: string;
}> = [
  {
    id: "light",
    label: "Light",
    bg: "#f5f4f1",
    card: "#ffffff",
    ink: "#1c1b1a",
    accent: "#833f4d",
  },
  {
    id: "sepia",
    label: "Warm Paper",
    bg: "#efe8da",
    card: "#fcf9f3",
    ink: "#261f18",
    accent: "#7d3947",
  },
  {
    id: "slate",
    label: "Slate",
    bg: "#131922",
    card: "#212b3b",
    ink: "#edf2f7",
    accent: "#e29aa8",
  },
  {
    id: "dark",
    label: "Dark",
    bg: "#161618",
    card: "#252529",
    ink: "#f2f0ed",
    accent: "#d48a98",
  },
];

const PAGE_COLOR_OPTIONS: Array<{
  value: string | null;
  label: string;
  swatch: string;
  isDark: boolean;
}> = [
  { value: null, label: "Auto", swatch: "var(--bg-canvas)", isDark: false },
  { value: "#ffffff", label: "White", swatch: "#ffffff", isDark: false },
  { value: "#faf5e8", label: "Cream", swatch: "#faf5e8", isDark: false },
  { value: "#edf5ef", label: "Sage", swatch: "#edf5ef", isDark: false },
  { value: "#eef3f8", label: "Mist", swatch: "#eef3f8", isDark: false },
  { value: "#1e232c", label: "Charcoal", swatch: "#1e232c", isDark: true },
  { value: "#0f1012", label: "Black", swatch: "#0f1012", isDark: true },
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

function ScrollFlowGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <rect x="4" y="2.2" width="10" height="13.6" rx="1.8" stroke="currentColor" strokeWidth="1.35" />
      <path d="M9 5.6V12.4M6.8 10.2L9 12.4L11.2 10.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BookSpreadGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path
        d="M2.2 4.2C2.2 3.7 2.6 3.3 3.1 3.3H6.8C7.9 3.3 8.8 4 9 4.9C9.2 4 10.1 3.3 11.2 3.3H14.9C15.4 3.3 15.8 3.7 15.8 4.2V13.4C15.8 13.9 15.4 14.3 14.9 14.3H11.2C10.1 14.3 9.2 15 9 15.8C8.8 15 7.9 14.3 6.8 14.3H3.1C2.6 14.3 2.2 13.9 2.2 13.4V4.2Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path d="M9 4.9V15.5" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

function SettingSwitchRow({
  icon,
  label,
  hint,
  ariaLabel,
  checked,
  onToggle,
}: {
  icon?: React.ReactNode;
  label: string;
  hint?: string;
  ariaLabel?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  const hintId = useId();
  return (
    <div
      className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {icon && (
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
            style={{
              backgroundColor: checked ? "var(--surface-selected)" : "var(--bg-elevated)",
              borderColor: checked ? "var(--accent)" : "var(--border-subtle)",
              color: checked ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold leading-snug text-[var(--text-primary)]">
            {label}
          </span>
          {hint && (
            <span
              id={hintId}
              className="block text-[12px] leading-snug text-[var(--text-secondary)]"
            >
              {hint}
            </span>
          )}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel ?? label}
        aria-describedby={hint ? hintId : undefined}
        onClick={onToggle}
        className="relative inline-flex min-h-[44px] min-w-[52px] shrink-0 cursor-pointer items-center justify-end"
      >
        <span
          aria-hidden="true"
          className="relative inline-flex h-7 w-12 items-center rounded-full border transition-colors"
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
        </span>
      </button>
    </div>
  );
}

const SETTINGS_TABS = [
  { id: "companion", label: "Buddy", Icon: PawGlyph },
  { id: "look", label: "Look & Home", Icon: PaletteGlyph },
  { id: "writing", label: "Pen & Page", Icon: StylusPenGlyph },
  { id: "timer", label: "Focus & App", Icon: TimerGlyph },
] as const;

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
  const [saveSeq, setSaveSeq] = useState<number>(0);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const noticeTimerRef = useRef<number | null>(null);
  const tabRefs = useRef<Record<SettingsTab, HTMLButtonElement | null>>({
    companion: null,
    look: null,
    writing: null,
    timer: null,
  });

  useEffect(() => {
    const sync = () => setCompanionProfile(loadCompanionProfile());
    window.addEventListener(COMPANION_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(COMPANION_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const flashSaved = () => {
    setSavedNotice(true);
    setSaveSeq((seq) => seq + 1);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setSavedNotice(false);
      noticeTimerRef.current = null;
    }, 1200);
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    const lastIndex = SETTINGS_TABS.length - 1;
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = currentIndex === lastIndex ? 0 : currentIndex + 1;
    } else if (e.key === "ArrowLeft") {
      nextIndex = currentIndex === 0 ? lastIndex : currentIndex - 1;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = lastIndex;
    }
    if (nextIndex === null) return;
    e.preventDefault();
    const target = SETTINGS_TABS[nextIndex];
    setActiveTab(target.id);
    tabRefs.current[target.id]?.focus();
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
        {
          id: "notes",
          label: "Notes",
          value: notesCount,
          goal: 20,
          done: notesCount >= 20,
          Icon: AllNotesGlyph,
        },
        {
          id: "focus",
          label: "Focus",
          value: weeklyFocusMinutes,
          goal: 120,
          done: weeklyFocusMinutes >= 120,
          Icon: ClockGlyph,
        },
        {
          id: "folders",
          label: "Folders",
          value: foldersCount,
          goal: 5,
          done: foldersCount >= 5,
          Icon: FolderMoveGlyph,
        },
        {
          id: "tasks",
          label: "Tasks",
          value: completedTasksCount,
          goal: 10,
          done: completedTasksCount >= 10,
          Icon: CheckGlyph,
        },
      ],
    };
  }, [completedTasksCount, economy, foldersCount, notesCount, weeklyFocusMinutes]);

  const heroMood: MeadowMood =
    theme === "sepia" ? "sunset" : theme === "slate" ? "twilight" : theme === "dark" ? "night" : "day";

  const toolbarShortcuts: Array<{
    key: keyof Pick<
      MobileUserPrefs,
      | "showFocusBtn"
      | "showFloatBtn"
      | "showStraightenBtn"
      | "showHandBtn"
      | "showQuickColors"
      | "showFavoritePensBar"
    >;
    label: string;
    Icon: React.ComponentType<{ size?: number; className?: string }>;
  }> = [
    { key: "showFocusBtn", label: "Focus", Icon: EyeGlyph },
    { key: "showFloatBtn", label: "Float", Icon: FloatWindowGlyph },
    { key: "showStraightenBtn", label: "Shapes", Icon: ShapesGlyph },
    { key: "showHandBtn", label: "Pan", Icon: HandPanGlyph },
    { key: "showQuickColors", label: "Colors", Icon: PaletteGlyph },
    { key: "showFavoritePensBar", label: "Fav Pens", Icon: PinGlyph },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 px-4 pt-4 pb-16 sm:px-6 sm:pt-6">
      {/* Quiet Page Header */}
      <div className="flex items-center justify-between gap-3">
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
          <h1 className="text-[22px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[25px]">
            Settings
          </h1>
        </div>

        <span
          aria-hidden="true"
          className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-opacity duration-200"
          style={{
            opacity: savedNotice ? 1 : 0,
            borderColor: "var(--accent)",
            backgroundColor: "var(--surface-selected)",
            color: "var(--accent)",
          }}
        >
          <CheckGlyph size={13} />
          <span>Saved</span>
        </span>
        <span className="sr-only" role="status" aria-live="polite">
          {savedNotice ? (saveSeq % 2 === 0 ? "Saved" : "Saved.") : ""}
        </span>
      </div>

      {/* Slimmer Study Level Banner */}
      <section
        aria-label="Study level progress"
        className="overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="grid grid-cols-1 gap-3.5 p-4 sm:grid-cols-[136px_1fr] sm:items-center">
          <div
            className="relative h-24 w-full overflow-hidden rounded-xl border sm:h-28 sm:w-[136px]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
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
                width={54}
                height={56}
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
              className="absolute top-1.5 left-1.5 z-20 rounded-md px-2 py-0.5 text-[10.5px] font-bold tracking-wide text-white"
              style={{
                backgroundColor: "rgba(0,0,0,0.68)",
              }}
            >
              Level {xpStats.level}
            </div>
          </div>

          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  {companionProfile.displayName ? companionProfile.displayName : "Study Level"}
                </p>
                <h2 className="text-[19px] font-bold text-[var(--text-primary)]">
                  {xpStats.rankName}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-semibold tabular-nums">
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
                  <CoinAmount amount={xpStats.pawCoins} size={14} animated />
                </span>
              </div>
            </div>

            <div
              role="progressbar"
              aria-valuenow={xpStats.progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progress to next study level"
              className="h-2.5 w-full overflow-hidden rounded-full border"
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

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {xpStats.badges.map(({ id, label, value, goal, done, Icon }) => (
                <div
                  key={id}
                  className="flex items-center gap-2 rounded-xl border px-2.5 py-1.5"
                  style={{
                    backgroundColor: done ? "var(--surface-selected)" : "var(--bg-canvas)",
                    borderColor: done ? "var(--accent)" : "var(--border-subtle)",
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="shrink-0"
                    style={{ color: done ? "var(--accent)" : "var(--text-secondary)" }}
                  >
                    <Icon size={13} />
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-[10.5px] font-medium text-[var(--text-secondary)]">
                      {label}
                    </span>
                    <span
                      className="block text-[13px] font-bold tabular-nums"
                      style={{
                        color: done ? "var(--accent)" : "var(--text-primary)",
                      }}
                    >
                      {value}
                      <span className="text-[10.5px] font-normal text-[var(--text-secondary)]">
                        /{goal}
                      </span>
                      {done && <span className="sr-only"> (goal reached)</span>}
                    </span>
                  </div>
                  {done && (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                      style={{
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-fg)",
                      }}
                    >
                      <CheckGlyph size={10} />
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4 Icon-Led Section Tabs */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {SETTINGS_TABS.map(({ id, label, Icon }, index) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[id] = el;
              }}
              id={`settings-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`settings-panel-${id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setActiveTab(id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className="ui-press flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-[13.5px] font-semibold transition-colors"
              style={{
                backgroundColor: active ? "var(--surface-selected)" : "var(--bg-elevated)",
                borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                color: active ? "var(--accent)" : "var(--text-primary)",
              }}
            >
              <Icon size={15} />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`settings-panel-${activeTab}`}
        aria-labelledby={`settings-tab-${activeTab}`}
      >
      {/* Tab 1: Buddy */}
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

      {/* Tab 2: Look & Home */}
      {activeTab === "look" && (
        <section aria-label="Theme and home layout" className="space-y-4">
          <div
            className="space-y-3.5 rounded-2xl border p-4 sm:p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <h2 className="text-[15.5px] font-bold text-[var(--text-primary)]">
              Theme
            </h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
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
                    className="flex cursor-pointer flex-col gap-2.5 rounded-2xl border p-3 text-left transition-colors"
                    style={{
                      backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                      borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                    }}
                  >
                    <div
                      className="flex h-16 w-full items-center gap-2 rounded-xl border border-black/10 p-2"
                      style={{ backgroundColor: card.bg }}
                    >
                      <div
                        className="flex h-full flex-1 flex-col justify-center gap-1.5 rounded-lg p-2 shadow-sm"
                        style={{ backgroundColor: card.card }}
                      >
                        <span
                          className="h-2 w-10 rounded"
                          style={{ backgroundColor: card.ink, opacity: 0.85 }}
                        />
                        <span
                          className="h-1.5 w-14 rounded"
                          style={{ backgroundColor: card.ink, opacity: 0.35 }}
                        />
                      </div>
                      <span
                        className="h-5 w-5 shrink-0 rounded-full"
                        style={{ backgroundColor: card.accent }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="truncate text-[13.5px] font-bold"
                        style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                      >
                        {card.label}
                      </span>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                          style={{
                            backgroundColor: "var(--accent)",
                            color: "var(--accent-fg)",
                          }}
                        >
                          <CheckGlyph size={11} />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="space-y-4 rounded-2xl border p-4 sm:p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <h2 className="text-[15.5px] font-bold text-[var(--text-primary)]">
              Home
            </h2>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="space-y-2">
                <span className="block text-[12.5px] font-semibold text-[var(--text-secondary)]">
                  View
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "grid", label: "Cards", Icon: GridViewGlyph },
                      { id: "list", label: "List", Icon: ListViewGlyph },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const active = layoutMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          onChangeLayout(id);
                          flashSaved();
                        }}
                        className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border text-[13.5px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-canvas)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        <Icon size={15} />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-[12.5px] font-semibold text-[var(--text-secondary)]">
                  Sort
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={sortMode === "name"}
                    onClick={() => {
                      onChangeSort("name");
                      flashSaved();
                    }}
                    className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-[13.5px] font-semibold"
                    style={{
                      backgroundColor:
                        sortMode === "name" ? "var(--surface-selected)" : "var(--bg-canvas)",
                      borderColor:
                        sortMode === "name" ? "var(--accent)" : "var(--border-subtle)",
                      color:
                        sortMode === "name" ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    <span className="text-[11px] font-bold opacity-80">A-Z</span>
                    <span>Name</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={sortMode === "updated"}
                    onClick={() => {
                      onChangeSort("updated");
                      flashSaved();
                    }}
                    className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-[13.5px] font-semibold"
                    style={{
                      backgroundColor:
                        sortMode === "updated" ? "var(--surface-selected)" : "var(--bg-canvas)",
                      borderColor:
                        sortMode === "updated" ? "var(--accent)" : "var(--border-subtle)",
                      color:
                        sortMode === "updated" ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    <ClockGlyph size={14} />
                    <span>Recent</span>
                  </button>
                </div>
              </div>
            </div>

            <SettingSwitchRow
              icon={<PawGlyph size={15} />}
              label="Home Pet & Timer"
              hint="Show buddy and timer widget"
              checked={prefs.showCompanionOnHome}
              onToggle={() =>
                updatePrefs({ showCompanionOnHome: !prefs.showCompanionOnHome })
              }
            />
          </div>
        </section>
      )}

      {/* Tab 3: Pen & Page */}
      {activeTab === "writing" && (
        <section aria-label="Pen toolbar, new note defaults, and stylus" className="space-y-4">
          {/* Toolbar Visual Icon-Chip Grid */}
          <div
            className="space-y-3 rounded-2xl border p-4 sm:p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <h2 className="text-[15.5px] font-bold text-[var(--text-primary)]">
              Toolbar
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {toolbarShortcuts.map(({ key, label, Icon }) => {
                const active = prefs[key];
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePrefs({ [key]: !active })}
                    className="ui-press relative flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-[13.5px] font-semibold transition-colors"
                    style={{
                      backgroundColor: active
                        ? "var(--surface-selected)"
                        : "var(--bg-canvas)",
                      borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                      color: active ? "var(--accent)" : "var(--text-secondary)",
                    }}
                  >
                    <Icon size={16} />
                    <span>{label}</span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }}
                      >
                        <CheckGlyph size={10} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* New Note Defaults */}
          <div
            className="space-y-4 rounded-2xl border p-4 sm:p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <h2 className="text-[15.5px] font-bold text-[var(--text-primary)]">
              New Note
            </h2>

            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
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
                      className="text-[12px] font-semibold"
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

            <div className="space-y-2">
              <span className="block text-[12.5px] font-semibold text-[var(--text-secondary)]">
                Color
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {PAGE_COLOR_OPTIONS.map((opt) => {
                  const active = prefs.defaultPaperColor === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      aria-label={`Page color ${opt.label}`}
                      aria-pressed={active}
                      title={opt.label}
                      onClick={() => updatePrefs({ defaultPaperColor: opt.value })}
                      className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full border-2 transition-transform active:scale-95"
                      style={{
                        borderColor: active ? "var(--accent)" : "transparent",
                        backgroundColor: active ? "var(--surface-selected)" : "transparent",
                      }}
                    >
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-full border"
                        style={{
                          backgroundColor: opt.swatch,
                          borderColor: "var(--border-control)",
                          color:
                            opt.value === null
                              ? "var(--text-primary)"
                              : opt.isDark
                                ? "#ffffff"
                                : "#1c1b1a",
                        }}
                      >
                        {active && <CheckGlyph size={14} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-2">
                <span className="block text-[12.5px] font-semibold text-[var(--text-secondary)]">
                  Shape
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "portrait", label: "Tall", w: "w-2.5", h: "h-3.5" },
                      { id: "landscape", label: "Wide", w: "w-3.5", h: "h-2.5" },
                    ] as Array<{ id: PenPageOrientation; label: string; w: string; h: string }>
                  ).map((opt) => {
                    const active = prefs.defaultOrientation === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updatePrefs({ defaultOrientation: opt.id })}
                        className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-[13px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-canvas)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className={`${opt.w} ${opt.h} rounded-[2px] border-[1.5px] border-current`}
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-secondary)]">
                  <TypeGlyph size={13} />
                  <span>Text</span>
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { size: 18, label: "S", aria: "Small text" },
                    { size: 22, label: "M", aria: "Normal text" },
                    { size: 28, label: "L", aria: "Large text" },
                  ].map((opt) => {
                    const active = Math.round(prefs.textFontSize) === opt.size;
                    return (
                      <button
                        key={opt.size}
                        type="button"
                        aria-label={opt.aria}
                        aria-pressed={active}
                        title={opt.aria}
                        onClick={() => updatePrefs({ textFontSize: opt.size })}
                        className="min-h-[44px] cursor-pointer rounded-xl border text-[13.5px] font-bold"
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

              <div className="space-y-2 sm:col-span-2 lg:col-span-1">
                <span className="block text-[12.5px] font-semibold text-[var(--text-secondary)]">
                  Layout
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "vertical", label: "Scroll", Icon: ScrollFlowGlyph },
                      { id: "horizontal", label: "Pages", Icon: PagesGlyph },
                      { id: "book", label: "Book", Icon: BookSpreadGlyph },
                    ] as Array<{
                      id: PenScrollDirection;
                      label: string;
                      Icon: React.ComponentType<{ size?: number }>;
                    }>
                  ).map(({ id, label, Icon }) => {
                    const active = prefs.defaultScrollDirection === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updatePrefs({ defaultScrollDirection: id })}
                        className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1 rounded-xl border px-1.5 text-[12px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-canvas)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        <Icon size={13} />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Pen & PDF Switches */}
          <div
            className="space-y-3 rounded-2xl border p-4 sm:p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <h2 className="text-[15.5px] font-bold text-[var(--text-primary)]">
              Pen &amp; PDF
            </h2>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <SettingSwitchRow
                icon={<PalmLockGlyph size={15} />}
                label="Pen Only"
                hint="Fingers scroll"
                checked={prefs.penOnly}
                onToggle={() => updatePrefs({ penOnly: !prefs.penOnly })}
              />
              <SettingSwitchRow
                icon={<StylusPenGlyph size={14} />}
                label="Pen Double-Tap"
                hint="Toggle pan"
                checked={prefs.penDoubleTapEnabled}
                onToggle={() =>
                  updatePrefs({ penDoubleTapEnabled: !prefs.penDoubleTapEnabled })
                }
              />
              <SettingSwitchRow
                icon={<ShapesGlyph size={15} />}
                label="Hold to Snap"
                hint="Straighten shapes"
                checked={prefs.holdToStraighten}
                onToggle={() =>
                  updatePrefs({ holdToStraighten: !prefs.holdToStraighten })
                }
              />
              <SettingSwitchRow
                icon={<MoonGlyph size={15} />}
                label="Night PDF"
                hint="Dim white slides"
                checked={prefs.defaultInvertPdfDark}
                onToggle={() =>
                  updatePrefs({ defaultInvertPdfDark: !prefs.defaultInvertPdfDark })
                }
              />
            </div>
          </div>
        </section>
      )}

      {/* Tab 4: Focus & App */}
      {activeTab === "timer" && (
        <section aria-label="Focus timer, data, and app updates" className="space-y-4">
          {/* Focus Card */}
          <div
            className="space-y-4 rounded-2xl border p-4 sm:p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <h2 className="text-[15.5px] font-bold text-[var(--text-primary)]">
              Focus
            </h2>

            <div className="grid grid-cols-3 gap-2.5">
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
                    className="flex min-h-[60px] cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-2.5"
                    style={{
                      backgroundColor: active
                        ? "var(--surface-selected)"
                        : "var(--bg-canvas)",
                      borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                    }}
                  >
                    <span
                      className="text-[14px] font-bold"
                      style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                    >
                      {preset.name}
                    </span>
                    <span className="mt-0.5 text-[11.5px] tabular-nums text-[var(--text-secondary)]">
                      {preset.focus}m / {preset.brk}m
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
              <div className="space-y-2">
                <span className="block text-[12.5px] font-semibold text-[var(--text-secondary)]">
                  Focus Sound
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "off", label: "Off", Icon: VolumeOffGlyph },
                      { id: "rain", label: "Rain", Icon: RainDropGlyph },
                      { id: "hum", label: "Warm", Icon: SunGlyph },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const active = ambientSound === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          onChangeAmbient(id);
                          flashSaved();
                        }}
                        className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-[13px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-canvas)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        <Icon size={14} />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <SettingSwitchRow
                icon={<BellGlyph size={15} />}
                label={`End Chime: ${soundEnabled ? "On" : "Off"}`}
                ariaLabel="End Chime"
                hint="Bell when timer ends"
                checked={soundEnabled}
                onToggle={() => {
                  onToggleSound();
                  flashSaved();
                }}
              />
            </div>
          </div>

          {/* Data & App Card */}
          <div
            className="space-y-4 rounded-2xl border p-4 sm:p-5"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <h2 className="text-[15.5px] font-bold text-[var(--text-primary)]">
              Data &amp; App
            </h2>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={onOpenSync}
                className="flex min-h-[60px] cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left hover:bg-[var(--surface-hover)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: "var(--surface-selected)",
                    color: "var(--accent)",
                  }}
                >
                  <WifiSyncGlyph size={18} />
                </span>
                <div>
                  <span className="block text-[14px] font-bold text-[var(--text-primary)]">
                    Sync
                  </span>
                  <span className="block text-[12px] text-[var(--text-secondary)]">
                    Across devices
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenBackup}
                className="flex min-h-[60px] cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left hover:bg-[var(--surface-hover)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: "var(--surface-selected)",
                    color: "var(--accent)",
                  }}
                >
                  <BackupGlyph size={18} />
                </span>
                <div>
                  <span className="block text-[14px] font-bold text-[var(--text-primary)]">
                    Backup
                  </span>
                  <span className="block text-[12px] text-[var(--text-secondary)]">
                    Save or restore
                  </span>
                </div>
              </button>
            </div>

            {/* Updates Block */}
            <div
              className="space-y-3 border-t pt-4"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[14.5px] font-bold text-[var(--text-primary)]">
                  Updates
                </h3>
                <span
                  className="rounded-lg border px-2.5 py-1 text-[12px] font-semibold tabular-nums text-[var(--text-secondary)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  v{mobileUpdate?.currentVersion ?? MOBILE_APP_VERSION}
                </span>
              </div>

              <SettingSwitchRow
                icon={<DownloadGlyph size={15} />}
                label="Auto-check"
                hint="Check for updates automatically"
                checked={prefs.autoCheckUpdates}
                onToggle={() => updatePrefs({ autoCheckUpdates: !prefs.autoCheckUpdates })}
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
                    <DownloadGlyph size={15} />
                    <span>
                      {mobileUpdate?.status === "checking" ? "Checking..." : "Check"}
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
                  <ExternalLinkGlyph size={14} />
                  <span>Releases</span>
                </button>
              </div>

              {mobileUpdate?.status === "up-to-date" && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] font-medium text-[var(--text-primary)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  <CheckGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>Up to date (v{mobileUpdate.currentVersion}).</span>
                </div>
              )}

              {mobileUpdate?.status === "available" &&
                mobileUpdate.availableVersion && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="space-y-2.5 rounded-xl border p-3.5"
                    style={{
                      borderColor: "var(--accent)",
                      backgroundColor: "var(--surface-selected)",
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[14px] font-bold text-[var(--text-primary)]">
                        v{mobileUpdate.availableVersion} available
                      </span>
                      {mobileUpdate.downloadUrl && (
                        <button
                          type="button"
                          disabled={
                            mobileUpdateProgress?.state === "downloading" ||
                            mobileUpdateProgress?.state === "verifying"
                          }
                          onClick={() => {
                            if (onDownloadUpdate) {
                              onDownloadUpdate(mobileUpdate.downloadUrl!);
                            } else {
                              void openExternalUrl(mobileUpdate.downloadUrl!);
                            }
                          }}
                          className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-75"
                          style={{
                            backgroundColor: "var(--accent)",
                            color: "var(--accent-fg)",
                          }}
                        >
                          <DownloadGlyph size={15} />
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
                          <li key={`${mobileUpdate.availableVersion}-${i}-${line}`}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

              {mobileUpdate?.status === "error" && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-[12.5px]"
                  style={{
                    borderColor: "var(--danger)",
                    backgroundColor: "var(--danger-hover-bg)",
                    color: "var(--text-primary)",
                  }}
                >
                  <span>{mobileUpdate.error || "Could not check for updates."}</span>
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

            {/* Reset Defaults Row */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                    color: "var(--danger)",
                  }}
                >
                  <ResetGlyph size={14} />
                </span>
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  {confirmReset
                    ? "Reset those prefs? Notes and themes stay safe."
                    : "Reset toolbar, paper, pen, and update prefs."}
                </span>
              </div>
              {confirmReset ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="min-h-[44px] cursor-pointer rounded-xl border px-3.5 text-[13px] font-semibold text-[var(--text-primary)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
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
                    className="min-h-[44px] cursor-pointer rounded-xl px-4 text-[13px] font-semibold"
                    style={{
                      backgroundColor: "var(--danger)",
                      color: "var(--accent-fg)",
                    }}
                  >
                    Confirm Reset
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border px-4 text-[13px] font-semibold hover:bg-[var(--surface-hover)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    color: "var(--danger)",
                  }}
                >
                  <ResetGlyph size={14} />
                  <span>Reset Defaults</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}
      </div>
    </div>
  );
}
