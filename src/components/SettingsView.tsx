"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  EditorFontFamily,
  EditorPaperStyle,
  EditorWidthMode,
  FocusStatsSummary,
  LayoutMode,
  SortMode,
  ThemeId,
} from "@/types/notes";
import type { AmbientSoundId } from "@/lib/useFocusTimer";
import {
  PREFS_CHANGED_EVENT,
  loadDesktopPrefs,
  resetDesktopPrefs,
  saveDesktopPrefs,
  type AiProviderId,
  type DesktopUserPreferences,
} from "@/lib/user-preferences";
import {
  GEMINI_FREE_MODELS,
  defaultBaseUrlForProvider,
  deleteGeminiKey,
  fetchGeminiKeyStatus,
  fetchInstalledAiModels,
  normalizeGeminiModel,
  runRawAiPrompt,
  saveGeminiKey,
  type GeminiSecretStatus,
} from "@/lib/ai-assistant";
import {
  APP_RELEASES_URL,
  formatBytes,
  parseReleaseNotesLines,
  type DesktopUpdaterStatus,
} from "@/lib/app-updater";
import { openExternalUrl } from "@/lib/external-links";
import { spawnClickRipple } from "@/lib/motion";
import {
  AllNotesGlyph,
  ArrowLeftGlyph,
  BackupGlyph,
  BellGlyph,
  CheckGlyph,
  ChevronDownGlyph,
  ChipGlyph,
  ClockGlyph,
  DownloadGlyph,
  ExternalLinkGlyph,
  FlashcardsGlyph,
  FolderMoveGlyph,
  GridViewGlyph,
  ListViewGlyph,
  LockGlyph,
  OutlineGlyph,
  PaletteGlyph,
  PawGlyph,
  PencilGlyph,
  RainDropGlyph,
  ResetGlyph,
  SplitPaneGlyph,
  SunGlyph,
  SyncGlyph,
  TimerGlyph,
  TypeGlyph,
  VolumeOffGlyph,
  WifiSyncGlyph,
} from "@/components/icons/UiGlyphs";

type SettingsTabId = "appearance" | "editor" | "ai" | "focus";

interface SettingsViewProps {
  notesCount: number;
  foldersCount: number;
  completedTasksCount: number;
  focusStats: FocusStatsSummary;
  theme: ThemeId;
  layoutMode: LayoutMode;
  sortMode: SortMode;
  autoSyncExports: boolean;
  focusMinutes: number;
  breakMinutes: number;
  soundEnabled: boolean;
  ambientSound: AmbientSoundId;
  ambientVolume: number;
  onBack: () => void;
  onApplyTheme: (theme: ThemeId) => void;
  onChangeLayoutMode: (mode: LayoutMode) => void;
  onChangeSortMode: (mode: SortMode) => void;
  onToggleAutoSync: (next: boolean) => Promise<void>;
  onOpenSync: () => void;
  onOpenBackup: () => void;
  onUpdateDurations: (focusMins: number, breakMins: number) => void;
  onToggleSound: () => void;
  onChangeAmbientSound: (mode: AmbientSoundId) => void;
  onChangeAmbientVolume: (vol: number) => void;
  updaterStatus?: DesktopUpdaterStatus | null;
  onCheckForUpdates?: () => Promise<void>;
  onInstallUpdate?: () => Promise<void>;
}

const TABS: Array<{
  id: SettingsTabId;
  label: string;
  renderIcon: () => React.ReactNode;
}> = [
  { id: "appearance", label: "Appearance", renderIcon: () => <PaletteGlyph size={15} /> },
  { id: "editor", label: "Editor", renderIcon: () => <PencilGlyph size={15} /> },
  { id: "ai", label: "AI", renderIcon: () => <ChipGlyph size={15} /> },
  { id: "focus", label: "Focus & Data", renderIcon: () => <TimerGlyph size={15} /> },
];

const THEME_SWATCHES: Array<{
  id: ThemeId;
  label: string;
  bg: string;
  accent: string;
}> = [
  { id: "light", label: "Light", bg: "#ffffff", accent: "#833f4d" },
  { id: "sepia", label: "Warm Paper", bg: "#f7f3ea", accent: "#7d3947" },
  { id: "slate", label: "Slate", bg: "#131922", accent: "#e29aa8" },
  { id: "dark", label: "Dark", bg: "#161618", accent: "#d48a98" },
];

const TIMER_PRESETS: Array<{ id: string; title: string; focus: number; brk: number }> = [
  { id: "quick", title: "Quick", focus: 15, brk: 3 },
  { id: "classic", title: "Classic", focus: 25, brk: 5 },
  { id: "deep", title: "Deep", focus: 50, brk: 10 },
];

const FONT_OPTIONS: Array<{ id: EditorFontFamily; label: string; family: string }> = [
  { id: "sans", label: "Sans", family: "var(--font-plex-sans), system-ui, sans-serif" },
  { id: "serif", label: "Serif", family: "Georgia, 'Times New Roman', serif" },
  { id: "mono", label: "Mono", family: "var(--font-plex-mono), ui-monospace, monospace" },
];

const WIDTH_OPTIONS: Array<{ id: EditorWidthMode; label: string; barPct: string }> = [
  { id: "page", label: "Page", barPct: "44%" },
  { id: "normal", label: "Normal", barPct: "68%" },
  { id: "wide", label: "Wide", barPct: "94%" },
];

const PAPER_OPTIONS: Array<{ id: EditorPaperStyle; label: string }> = [
  { id: "plain", label: "Blank" },
  { id: "ruled", label: "Ruled" },
];

const ZOOM_STEPS = [85, 95, 100, 110, 120, 130];

interface RankInfo {
  level: number;
  title: string;
  xp: number;
  nextAt: number | null;
  progressPct: number;
}

function computeStudyLevel(
  notesCount: number,
  foldersCount: number,
  weekMinutes: number,
  completedTasksCount: number
): RankInfo {
  const xp = notesCount * 20 + foldersCount * 15 + weekMinutes * 2 + completedTasksCount * 25;
  const tiers = [
    { level: 1, title: "Fresh Desk", min: 0 },
    { level: 2, title: "Steady Writer", min: 120 },
    { level: 3, title: "Focused Scholar", min: 320 },
    { level: 4, title: "Organized Mind", min: 650 },
    { level: 5, title: "Master Archivist", min: 1100 },
  ];
  let idx = 0;
  for (let i = tiers.length - 1; i >= 0; i -= 1) {
    if (xp >= tiers[i].min) {
      idx = i;
      break;
    }
  }
  const current = tiers[idx];
  const next = tiers[idx + 1] ?? null;
  const progressPct = next
    ? Math.min(100, Math.round(((xp - current.min) / (next.min - current.min)) * 100))
    : 100;
  return {
    level: current.level,
    title: current.title,
    xp,
    nextAt: next ? next.min : null,
    progressPct,
  };
}

function SwitchRow({
  icon,
  label,
  hint,
  badge,
  checked,
  onToggle,
}: {
  icon?: React.ReactNode;
  label: string;
  hint?: string;
  badge?: React.ReactNode;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={(e) => {
        spawnClickRipple(e);
        onToggle();
      }}
      className="ui-press ui-ripple-host flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
      style={{
        borderColor: checked ? "var(--accent)" : "var(--border-subtle)",
        backgroundColor: "var(--bg-canvas)",
      }}
    >
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border"
            style={{
              borderColor: checked ? "var(--accent)" : "var(--border-subtle)",
              backgroundColor: checked ? "var(--surface-selected)" : "var(--bg-elevated)",
              color: checked ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              {label}
            </span>
            {badge}
          </div>
          {hint && (
            <span className="block text-[12px] text-[var(--text-secondary)]">
              {hint}
            </span>
          )}
        </div>
      </div>
      <span
        aria-hidden="true"
        className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200"
        style={{
          backgroundColor: checked ? "var(--accent)" : "var(--bg-chrome)",
          borderColor: checked ? "var(--accent)" : "var(--border-control)",
        }}
      >
        <span
          className="h-4 w-4 rounded-full transition-transform duration-200"
          style={{
            backgroundColor: checked ? "var(--accent-fg)" : "var(--text-secondary)",
            transform: checked ? "translateX(22px)" : "translateX(3px)",
          }}
        />
      </span>
    </button>
  );
}

function IconToggleChip({
  icon,
  label,
  checked,
  onToggle,
}: {
  icon: React.ReactNode;
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={(e) => {
        spawnClickRipple(e);
        onToggle();
      }}
      className="ui-press ui-ripple-host flex min-h-[46px] cursor-pointer items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-[var(--surface-hover)]"
      style={{
        borderColor: checked ? "var(--accent)" : "var(--border-subtle)",
        backgroundColor: checked ? "var(--surface-selected)" : "var(--bg-canvas)",
        color: checked ? "var(--accent)" : "var(--text-primary)",
      }}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="shrink-0" aria-hidden="true">
          {icon}
        </span>
        <span className="truncate text-[13px] font-semibold">{label}</span>
      </span>
      <span
        aria-hidden="true"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
        style={{
          borderColor: checked ? "var(--accent)" : "var(--border-control)",
          backgroundColor: checked ? "var(--accent)" : "transparent",
          color: "var(--accent-fg)",
        }}
      >
        {checked && <CheckGlyph size={11} />}
      </span>
    </button>
  );
}

function SectionHeading({
  icon,
  title,
}: {
  icon: React.ReactNode;
  title: string;
}) {
  return (
    <h3 className="flex items-center gap-2 text-[14.5px] font-bold text-[var(--text-primary)]">
      <span aria-hidden="true" className="text-[var(--text-secondary)]">
        {icon}
      </span>
      <span>{title}</span>
    </h3>
  );
}

export function SettingsView({
  notesCount,
  foldersCount,
  completedTasksCount,
  focusStats,
  theme,
  layoutMode,
  sortMode,
  autoSyncExports,
  focusMinutes,
  breakMinutes,
  soundEnabled,
  ambientSound,
  ambientVolume,
  onBack,
  onApplyTheme,
  onChangeLayoutMode,
  onChangeSortMode,
  onToggleAutoSync,
  onOpenSync,
  onOpenBackup,
  onUpdateDurations,
  onToggleSound,
  onChangeAmbientSound,
  onChangeAmbientVolume,
  updaterStatus = null,
  onCheckForUpdates,
  onInstallUpdate,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>("appearance");
  const [prefs, setPrefs] = useState<DesktopUserPreferences>(() => loadDesktopPrefs());
  const [savedNotice, setSavedNotice] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [aiModels, setAiModels] = useState<string[]>([]);
  const [aiModelsLoading, setAiModelsLoading] = useState(false);
  const [aiTestBusy, setAiTestBusy] = useState(false);
  const [aiAdvancedOpen, setAiAdvancedOpen] = useState(false);
  const [aiStatusMsg, setAiStatusMsg] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [geminiSecret, setGeminiSecret] = useState<GeminiSecretStatus | null>(null);
  const [geminiKeyDraft, setGeminiKeyDraft] = useState("");
  const [editingGeminiKey, setEditingGeminiKey] = useState(false);
  const [geminiSecretBusy, setGeminiSecretBusy] = useState(false);
  const [geminiModelDraft, setGeminiModelDraft] = useState(() =>
    loadDesktopPrefs().aiModel
  );
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const syncPrefs = () => {
      const loaded = loadDesktopPrefs();
      setPrefs(loaded);
      setGeminiModelDraft(loaded.aiModel);
    };
    window.addEventListener(PREFS_CHANGED_EVENT, syncPrefs);
    return () => window.removeEventListener(PREFS_CHANGED_EVENT, syncPrefs);
  }, []);

  useEffect(() => {
    if (activeTab !== "ai") return;
    let active = true;
    void fetchGeminiKeyStatus()
      .then((status) => {
        if (active) setGeminiSecret(status);
      })
      .catch(() => {
        if (active) {
          setGeminiSecret({
            hasGeminiKey: false,
            maskedKey: null,
            storage: "encrypted-file",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const flashSaved = () => {
    setSavedNotice(true);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setSavedNotice(false);
    }, 1500);
  };

  const updatePrefs = (patch: Partial<DesktopUserPreferences>) => {
    const next = saveDesktopPrefs(patch);
    setPrefs(next);
    flashSaved();
  };

  const handleResetAll = () => {
    const next = resetDesktopPrefs();
    setPrefs(next);
    onChangeSortMode(next.sortMode);
    flashSaved();
  };

  const handleSaveGeminiKey = async (rawValue?: string): Promise<boolean> => {
    const candidate = (rawValue ?? geminiKeyDraft).trim();
    if (!candidate) {
      setAiStatusMsg({
        kind: "error",
        text: "Paste a Gemini API key first.",
      });
      return false;
    }
    setGeminiSecretBusy(true);
    setAiStatusMsg(null);
    try {
      const next = await saveGeminiKey(candidate);
      setGeminiSecret(next);
      setGeminiKeyDraft("");
      setEditingGeminiKey(false);
      flashSaved();
      setAiStatusMsg({
        kind: "ok",
        text:
          next.storage === "windows-dpapi"
            ? "Saved privately with Windows DPAPI (not in backups)."
            : "Saved privately on this PC (not in backups).",
      });
      return true;
    } catch (err) {
      setAiStatusMsg({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not save API key.",
      });
      return false;
    } finally {
      setGeminiSecretBusy(false);
    }
  };

  const handleDeleteGeminiKey = async () => {
    setGeminiSecretBusy(true);
    setAiStatusMsg(null);
    try {
      const next = await deleteGeminiKey();
      setGeminiSecret(next);
      setGeminiKeyDraft("");
      setEditingGeminiKey(false);
      flashSaved();
      setAiStatusMsg({
        kind: "ok",
        text: "API key removed.",
      });
    } catch (err) {
      setAiStatusMsg({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not remove API key.",
      });
    } finally {
      setGeminiSecretBusy(false);
    }
  };

  const handleDetectAiModels = async () => {
    setAiModelsLoading(true);
    setAiStatusMsg(null);
    try {
      const list = await fetchInstalledAiModels(prefs);
      setAiModels(list);
      if (list.length === 0) {
        setAiStatusMsg({
          kind: "error",
          text: "No models found yet. Load a model first.",
        });
      } else {
        if (!prefs.aiModel || !list.includes(prefs.aiModel)) {
          updatePrefs({ aiModel: list[0] });
        }
        setAiStatusMsg({
          kind: "ok",
          text: `Found ${list.length} model${list.length === 1 ? "" : "s"}.`,
        });
      }
    } catch (err) {
      setAiStatusMsg({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not reach local AI. Start Ollama or LM Studio and try again.",
      });
    } finally {
      setAiModelsLoading(false);
    }
  };

  const handleTestAiConnection = async () => {
    setAiTestBusy(true);
    setAiStatusMsg(null);
    try {
      const keyInputVisible =
        geminiSecret !== null && (!geminiSecret.hasGeminiKey || editingGeminiKey);
      if (prefs.aiProvider === "gemini" && keyInputVisible && geminiKeyDraft.trim()) {
        const saved = await handleSaveGeminiKey(geminiKeyDraft);
        if (!saved) return;
      }
      const reply = await runRawAiPrompt({
        prefs,
        systemPrompt: "Reply with exactly: OK",
        userPrompt: "Connection check. Reply OK.",
      });
      setAiStatusMsg({
        kind: "ok",
        text: `Connected (${
          prefs.aiProvider === "gemini"
            ? normalizeGeminiModel(prefs.aiModel)
            : prefs.aiModel
        }): ${reply.slice(0, 60)}`,
      });
    } catch (err) {
      setAiStatusMsg({
        kind: "error",
        text: err instanceof Error ? err.message : "Connection test failed.",
      });
    } finally {
      setAiTestBusy(false);
    }
  };

  const rank = useMemo(
    () =>
      computeStudyLevel(
        notesCount,
        foldersCount,
        focusStats.weekMinutes,
        completedTasksCount
      ),
    [completedTasksCount, focusStats.weekMinutes, foldersCount, notesCount]
  );

  const milestones = useMemo(
    () => [
      { id: "notes", label: "Notes", value: notesCount, goal: 20, icon: <AllNotesGlyph size={13} /> },
      { id: "focus", label: "Focus", value: focusStats.weekMinutes, goal: 120, suffix: "m", icon: <TimerGlyph size={13} /> },
      { id: "folders", label: "Folders", value: foldersCount, goal: 5, icon: <FolderMoveGlyph size={13} /> },
      { id: "tasks", label: "Tasks", value: completedTasksCount, goal: 10, icon: <CheckGlyph size={13} /> },
    ],
    [completedTasksCount, focusStats.weekMinutes, foldersCount, notesCount]
  );

  const sliderFillPct = Math.round(((ambientVolume - 0.1) / 0.9) * 100);
  const aiActionBusy = geminiSecretBusy || aiTestBusy;

  return (
    <div className="view-enter mx-auto w-full max-w-4xl flex-1 px-4 py-4 sm:px-7 sm:py-6">
      {/* Quiet Header */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={(e) => {
              spawnClickRipple(e);
              onBack();
            }}
            className="ui-press ui-ripple-host flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <ArrowLeftGlyph size={15} />
            <span>Back</span>
          </button>
          <h1 className="theme-heading text-[21px] font-bold tracking-tight text-[var(--text-primary)]">
            Settings
          </h1>
        </div>

        <span
          aria-live="polite"
          className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-semibold transition-opacity duration-200 ${
            savedNotice ? "opacity-100" : "opacity-0"
          }`}
          style={{
            borderColor: "var(--accent)",
            backgroundColor: "var(--surface-selected)",
            color: "var(--accent)",
          }}
        >
          <CheckGlyph size={12} />
          <span>{savedNotice ? "Saved" : ""}</span>
        </span>
      </div>

      {/* Slimmer Study Level Card */}
      <section
        aria-label="Study level progress"
        className="mb-4 overflow-hidden rounded-xl border p-3.5 sm:p-4"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <div className="grid gap-3.5 md:grid-cols-[164px_1fr] md:items-center">
          <div
            className="relative h-20 overflow-hidden rounded-lg border md:h-24"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "#2f5d48",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/pug-meadow.jpg"
              alt="Pixel meadow banner"
              className="h-full w-full scale-[1.03] object-cover object-bottom"
              style={{ imageRendering: "pixelated" }}
            />
            <span
              className="absolute bottom-1.5 left-1.5 rounded px-2 py-0.5 text-[11px] font-bold"
              style={{
                backgroundColor: "rgba(22, 22, 24, 0.78)",
                color: "#ffffff",
              }}
            >
              Lv {rank.level}
            </span>
          </div>

          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h2 className="text-[18px] font-bold tracking-tight text-[var(--text-primary)]">
                  {rank.title}
                </h2>
                <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                  Study Level
                </span>
              </div>
              <p className="text-[12.5px] font-semibold tabular-nums">
                <span style={{ color: "var(--accent)" }}>{rank.xp} XP</span>{" "}
                <span className="font-medium text-[var(--text-secondary)]">
                  {rank.nextAt !== null ? `/ ${rank.nextAt}` : "(Max)"}
                </span>
              </p>
            </div>

            <div
              aria-hidden="true"
              className="h-2 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: "var(--bg-chrome)" }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${rank.progressPct}%`,
                  backgroundColor: "var(--accent)",
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {milestones.map((m) => {
                const done = m.value >= m.goal;
                return (
                  <div
                    key={m.id}
                    className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5"
                    style={{
                      borderColor: done ? "var(--accent)" : "var(--border-subtle)",
                      backgroundColor: done ? "var(--surface-selected)" : "var(--bg-canvas)",
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{ color: done ? "var(--accent)" : "var(--text-secondary)" }}
                    >
                      {m.icon}
                    </span>
                    <div className="min-w-0 leading-tight">
                      <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                        {m.label}
                      </p>
                      <p className="text-[12.5px] font-bold tabular-nums text-[var(--text-primary)]">
                        <span style={{ color: done ? "var(--accent)" : undefined }}>
                          {m.value}
                          {m.suffix ?? ""}
                        </span>
                        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                          {" "}/ {m.goal}
                          {m.suffix ?? ""}
                        </span>
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 4 Icon-Led Tabs */}
      <div
        role="tablist"
        aria-label="Settings categories"
        className="mb-4 flex gap-2 overflow-x-auto pb-1"
      >
        {TABS.map((tab, tabIdx) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`settings-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`settings-panel-${tab.id}`}
              tabIndex={active ? 0 : -1}
              onClick={(e) => {
                spawnClickRipple(e);
                setActiveTab(tab.id);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  const delta = e.key === "ArrowRight" ? 1 : -1;
                  const next = TABS[(tabIdx + delta + TABS.length) % TABS.length];
                  setActiveTab(next.id);
                  document.getElementById(`settings-tab-${next.id}`)?.focus();
                } else if (e.key === "Home") {
                  e.preventDefault();
                  setActiveTab(TABS[0].id);
                  document.getElementById(`settings-tab-${TABS[0].id}`)?.focus();
                } else if (e.key === "End") {
                  e.preventDefault();
                  const last = TABS[TABS.length - 1];
                  setActiveTab(last.id);
                  document.getElementById(`settings-tab-${last.id}`)?.focus();
                }
              }}
              className="ui-press ui-ripple-host flex min-h-[42px] shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
              style={{
                borderColor: active ? "var(--accent)" : "var(--border-control)",
                backgroundColor: active ? "var(--surface-selected)" : "var(--bg-elevated)",
                color: active ? "var(--accent)" : "var(--text-primary)",
              }}
            >
              <span aria-hidden="true">{tab.renderIcon()}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div
        id={`settings-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`settings-tab-${activeTab}`}
        className="space-y-5 rounded-xl border p-5"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        {activeTab === "appearance" && (
          <div className="space-y-6">
            <div className="space-y-3">
              <SectionHeading icon={<PaletteGlyph size={15} />} title="Theme" />
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {THEME_SWATCHES.map((t) => {
                  const active = theme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={active}
                      onClick={(e) => {
                        spawnClickRipple(e);
                        onApplyTheme(t.id);
                        flashSaved();
                      }}
                      className="ui-press ui-ripple-host flex min-h-[56px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border"
                        style={{ backgroundColor: t.bg, borderColor: "var(--border-control)" }}
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full"
                          style={{ backgroundColor: t.accent }}
                        />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                        {t.label}
                      </span>
                      {active && (
                        <span className="shrink-0" style={{ color: "var(--accent)" }}>
                          <CheckGlyph size={14} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4 border-t pt-5" style={{ borderColor: "var(--border-subtle)" }}>
              <SectionHeading icon={<GridViewGlyph size={15} />} title="Workspace" />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-[12px] font-semibold text-[var(--text-secondary)]">View</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: "grid", label: "Cards", icon: <GridViewGlyph size={15} /> },
                        { id: "list", label: "List", icon: <ListViewGlyph size={15} /> },
                      ] as Array<{ id: LayoutMode; label: string; icon: React.ReactNode }>
                    ).map((opt) => {
                      const active = layoutMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            onChangeLayoutMode(opt.id);
                            flashSaved();
                          }}
                          className="ui-press flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg border text-[13px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          <span aria-hidden="true">{opt.icon}</span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[12px] font-semibold text-[var(--text-secondary)]">Sort</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: "name", label: "Name", icon: <span className="font-mono text-[11px] font-bold">A-Z</span> },
                        { id: "updated", label: "Recent", icon: <ClockGlyph size={14} /> },
                      ] as Array<{ id: SortMode; label: string; icon: React.ReactNode }>
                    ).map((opt) => {
                      const active = sortMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            onChangeSortMode(opt.id);
                            updatePrefs({ sortMode: opt.id });
                          }}
                          className="ui-press flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg border text-[13px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          <span aria-hidden="true">{opt.icon}</span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  Sidebar Panels
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:max-w-md">
                  <IconToggleChip
                    icon={<TimerGlyph size={15} />}
                    label="Focus Timer"
                    checked={prefs.showFocusTimer}
                    onToggle={() => updatePrefs({ showFocusTimer: !prefs.showFocusTimer })}
                  />
                  <IconToggleChip
                    icon={<PawGlyph size={15} />}
                    label="Pet Companion"
                    checked={prefs.showPugMeadow}
                    onToggle={() => updatePrefs({ showPugMeadow: !prefs.showPugMeadow })}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "editor" && (
          <div className="space-y-6">
            <div className="space-y-3">
              <SectionHeading icon={<OutlineGlyph size={15} />} title="Toolbar Buttons" />
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <IconToggleChip
                  icon={<OutlineGlyph size={15} />}
                  label="Outline"
                  checked={prefs.showOutlineBtn}
                  onToggle={() => updatePrefs({ showOutlineBtn: !prefs.showOutlineBtn })}
                />
                <IconToggleChip
                  icon={<SplitPaneGlyph size={15} />}
                  label="Side-by-Side"
                  checked={prefs.showSplitNoteBtn}
                  onToggle={() => updatePrefs({ showSplitNoteBtn: !prefs.showSplitNoteBtn })}
                />
                <IconToggleChip
                  icon={<FlashcardsGlyph size={15} />}
                  label="Flashcards"
                  checked={prefs.showFlashcardsBtn}
                  onToggle={() => updatePrefs({ showFlashcardsBtn: !prefs.showFlashcardsBtn })}
                />
                <IconToggleChip
                  icon={<TypeGlyph size={15} />}
                  label="Stats Bar"
                  checked={prefs.showWordCountBar}
                  onToggle={() => updatePrefs({ showWordCountBar: !prefs.showWordCountBar })}
                />
              </div>
            </div>

            <div className="space-y-4 border-t pt-5" style={{ borderColor: "var(--border-subtle)" }}>
              <SectionHeading icon={<TypeGlyph size={15} />} title="Page Style" />

              <div className="grid grid-cols-3 gap-2.5">
                {FONT_OPTIONS.map((opt) => {
                  const active = prefs.editorFont === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updatePrefs({ editorFont: opt.id })}
                      className="ui-press flex min-h-[62px] cursor-pointer flex-col items-center justify-center rounded-lg border px-3 py-2 transition-colors hover:bg-[var(--surface-hover)]"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="text-[20px] font-bold leading-none"
                        style={{
                          fontFamily: opt.family,
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        Aa
                      </span>
                      <span
                        className="mt-1 text-[12px] font-semibold"
                        style={{ color: active ? "var(--accent)" : "var(--text-secondary)" }}
                      >
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-[12px] font-semibold text-[var(--text-secondary)]">Width</p>
                  <div className="grid grid-cols-3 gap-2">
                    {WIDTH_OPTIONS.map((opt) => {
                      const active = prefs.editorWidth === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updatePrefs({ editorWidth: opt.id })}
                          className="ui-press flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-2 transition-colors hover:bg-[var(--surface-hover)]"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="flex h-2.5 w-8 flex-col items-center justify-center gap-[2px]"
                          >
                            <span
                              className="h-[1.5px] rounded-full bg-current"
                              style={{ width: opt.barPct }}
                            />
                            <span
                              className="h-[1.5px] rounded-full bg-current opacity-65"
                              style={{ width: opt.barPct }}
                            />
                          </span>
                          <span className="text-[12px] font-semibold">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[12px] font-semibold text-[var(--text-secondary)]">Paper</p>
                  <div className="grid grid-cols-2 gap-2">
                    {PAPER_OPTIONS.map((opt) => {
                      const active = prefs.editorPaper === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updatePrefs({ editorPaper: opt.id })}
                          className="ui-press flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 transition-colors hover:bg-[var(--surface-hover)]"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          <svg width="16" height="18" viewBox="0 0 16 18" fill="none" aria-hidden="true">
                            <rect x="1.5" y="1.5" width="13" height="15" rx="1.8" stroke="currentColor" strokeWidth="1.35" />
                            {opt.id === "ruled" && (
                              <path d="M4 6h8M4 9.2h8M4 12.4h5.5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" opacity="0.7" />
                            )}
                          </svg>
                          <span className="text-[13px] font-semibold">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[12px] font-semibold text-[var(--text-secondary)]">Zoom</p>
                <div className="flex flex-wrap gap-2">
                  {ZOOM_STEPS.map((z) => {
                    const active = prefs.editorZoom === z;
                    return (
                      <button
                        key={z}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updatePrefs({ editorZoom: z })}
                        className="ui-press min-h-[38px] cursor-pointer rounded-lg border px-3 text-[12.5px] font-semibold tabular-nums transition-colors hover:bg-[var(--surface-hover)]"
                        style={{
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        {z}%
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t pt-5" style={{ borderColor: "var(--border-subtle)" }}>
              <SectionHeading icon={<PencilGlyph size={15} />} title="Typing" />
              <div className="grid gap-2.5 sm:grid-cols-2">
                <SwitchRow
                  label="Auto Symbols"
                  badge={
                    <span
                      aria-hidden="true"
                      className="rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]"
                      style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-elevated)" }}
                    >
                      -&gt; &#8594;
                    </span>
                  }
                  checked={prefs.smartTypography}
                  onToggle={() => updatePrefs({ smartTypography: !prefs.smartTypography })}
                />
                <SwitchRow
                  label="Clean Paste"
                  hint="Format pasted text"
                  checked={prefs.smartMarkdownPaste}
                  onToggle={() => updatePrefs({ smartMarkdownPaste: !prefs.smartMarkdownPaste })}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "ai" && (
          <div className="space-y-5">
            <SwitchRow
              icon={<ChipGlyph size={15} />}
              label="Enable AI"
              hint="/ai commands and text menu"
              checked={prefs.aiEnabled}
              onToggle={() => updatePrefs({ aiEnabled: !prefs.aiEnabled })}
            />

            <fieldset
              disabled={!prefs.aiEnabled}
              className="min-w-0 space-y-4 rounded-xl border p-4 transition-opacity disabled:opacity-50"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-canvas)",
              }}
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    { id: "ollama", label: "Ollama", badge: "Offline" },
                    { id: "openai-local", label: "LM Studio", badge: "Offline" },
                    { id: "gemini", label: "Gemini", badge: "Cloud" },
                  ] as Array<{ id: AiProviderId; label: string; badge: string }>
                ).map((opt) => {
                  const active = prefs.aiProvider === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setAiStatusMsg(null);
                        setAiModels(opt.id === "gemini" ? GEMINI_FREE_MODELS : []);
                        const nextModel =
                          opt.id !== prefs.aiProvider
                            ? opt.id === "gemini"
                              ? GEMINI_FREE_MODELS[0]
                              : ""
                            : prefs.aiModel;
                        if (opt.id === "gemini" && opt.id !== prefs.aiProvider) {
                          setGeminiModelDraft(nextModel);
                        }
                        updatePrefs({
                          aiProvider: opt.id,
                          aiBaseUrl:
                            opt.id === "gemini"
                              ? prefs.aiBaseUrl
                              : defaultBaseUrlForProvider(opt.id),
                          aiModel: nextModel,
                        });
                      }}
                      className="ui-press flex min-h-[50px] cursor-pointer items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor: active
                          ? "var(--surface-selected)"
                          : "var(--bg-elevated)",
                      }}
                    >
                      <span
                        className="text-[13.5px] font-semibold"
                        style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                      >
                        {opt.label}
                      </span>
                      <span
                        className="rounded px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-secondary)]"
                        style={{ backgroundColor: "var(--bg-chrome)" }}
                      >
                        {opt.badge}
                      </span>
                    </button>
                  );
                })}
              </div>

              {prefs.aiProvider !== "gemini" ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[200px] flex-1">
                      <label
                        htmlFor="ai-model-name-input"
                        className="mb-1 block text-[12px] font-semibold text-[var(--text-secondary)]"
                      >
                        Model
                      </label>
                      <input
                        id="ai-model-name-input"
                        type="text"
                        value={prefs.aiModel}
                        onChange={(e) => updatePrefs({ aiModel: e.target.value })}
                        placeholder={
                          prefs.aiProvider === "openai-local"
                            ? "llama-3.2-3b-instruct"
                            : "llama3.2"
                        }
                        className="min-h-[40px] w-full rounded-lg border px-3 font-mono text-[13px] text-[var(--text-primary)]"
                        style={{
                          borderColor: "var(--border-control)",
                          backgroundColor: "var(--bg-elevated)",
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={aiModelsLoading}
                      onClick={() => void handleDetectAiModels()}
                      className="ui-press min-h-[40px] cursor-pointer rounded-lg border px-4 text-[13px] font-semibold hover:bg-[var(--surface-hover)] disabled:opacity-60"
                      style={{
                        borderColor: "var(--accent)",
                        backgroundColor: "var(--surface-selected)",
                        color: "var(--accent)",
                      }}
                    >
                      {aiModelsLoading ? "Checking..." : "Detect Models"}
                    </button>
                  </div>

                  {aiModels.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {aiModels.map((modelName) => {
                        const selected = prefs.aiModel === modelName;
                        return (
                          <button
                            key={modelName}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => updatePrefs({ aiModel: modelName })}
                            className="ui-press cursor-pointer rounded-md border px-2.5 py-1.5 font-mono text-[12px] font-medium transition-colors hover:bg-[var(--surface-hover)]"
                            style={{
                              borderColor: selected ? "var(--accent)" : "var(--border-subtle)",
                              backgroundColor: selected ? "var(--surface-selected)" : "var(--bg-elevated)",
                              color: selected ? "var(--accent)" : "var(--text-primary)",
                            }}
                          >
                            {modelName}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    {geminiSecret === null ? (
                      <>
                        <p className="mb-1 text-[12px] font-semibold text-[var(--text-secondary)]">
                          API Key
                        </p>
                        <div
                          className="flex min-h-[42px] items-center rounded-lg border px-3 text-[12.5px] text-[var(--text-secondary)]"
                          style={{
                            borderColor: "var(--border-subtle)",
                            backgroundColor: "var(--bg-elevated)",
                          }}
                        >
                          Checking saved key...
                        </div>
                      </>
                    ) : geminiSecret.hasGeminiKey && !editingGeminiKey ? (
                      <>
                        <p className="mb-1 text-[12px] font-semibold text-[var(--text-secondary)]">
                          API Key
                        </p>
                        <div
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
                          style={{
                            borderColor: "var(--border-control)",
                            backgroundColor: "var(--bg-elevated)",
                          }}
                        >
                          <div className="min-w-0">
                            <p className="font-mono text-[13px] font-semibold text-[var(--text-primary)]">
                              {geminiSecret.maskedKey || "Saved"}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)]">
                              <LockGlyph size={12} />
                              <span>
                                {geminiSecret.storage === "windows-dpapi"
                                  ? "Saved with Windows DPAPI (not in backups)"
                                  : "Saved privately on this PC (not in backups)"}
                              </span>
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              disabled={aiActionBusy}
                              onClick={() => {
                                setEditingGeminiKey(true);
                                setGeminiKeyDraft("");
                                setAiStatusMsg(null);
                              }}
                              className="ui-press min-h-[34px] cursor-pointer rounded-md border px-3 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-60"
                              style={{ borderColor: "var(--border-control)" }}
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              disabled={aiActionBusy}
                              onClick={() => void handleDeleteGeminiKey()}
                              className="ui-press min-h-[34px] cursor-pointer rounded-md border px-3 text-[12px] font-semibold hover:bg-[var(--danger-hover-bg)] disabled:opacity-60"
                              style={{
                                borderColor: "var(--border-subtle)",
                                color: "var(--danger)",
                              }}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <label
                          htmlFor="ai-gemini-key-input"
                          className="mb-1 block text-[12px] font-semibold text-[var(--text-secondary)]"
                        >
                          API Key
                        </label>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveGeminiKey();
                          }}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <input
                            id="ai-gemini-key-input"
                            type="password"
                            autoComplete="off"
                            spellCheck={false}
                            value={geminiKeyDraft}
                            onChange={(e) => setGeminiKeyDraft(e.target.value)}
                            placeholder="Paste Gemini API key"
                            className="min-h-[40px] min-w-[200px] flex-1 rounded-lg border px-3 text-[13px] text-[var(--text-primary)]"
                            style={{
                              borderColor: "var(--border-control)",
                              backgroundColor: "var(--bg-elevated)",
                            }}
                          />
                          <button
                            type="submit"
                            disabled={aiActionBusy || !geminiKeyDraft.trim()}
                            className="ui-press min-h-[40px] cursor-pointer rounded-lg border px-4 text-[13px] font-semibold hover:bg-[var(--surface-hover)] disabled:opacity-50"
                            style={{
                              borderColor: "var(--accent)",
                              backgroundColor: "var(--surface-selected)",
                              color: "var(--accent)",
                            }}
                          >
                            {geminiSecretBusy ? "Saving..." : "Save"}
                          </button>
                          {geminiSecret.hasGeminiKey && (
                            <button
                              type="button"
                              disabled={aiActionBusy}
                              onClick={() => {
                                setGeminiKeyDraft("");
                                setEditingGeminiKey(false);
                              }}
                              className="ui-press min-h-[40px] cursor-pointer rounded-lg border px-3 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
                              style={{ borderColor: "var(--border-subtle)" }}
                            >
                              Cancel
                            </button>
                          )}
                        </form>
                      </>
                    )}
                  </div>

                  <div>
                    <p className="mb-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
                      Model
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {GEMINI_FREE_MODELS.map((m) => {
                        const selected = normalizeGeminiModel(prefs.aiModel) === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              setGeminiModelDraft(m);
                              updatePrefs({ aiModel: m });
                            }}
                            className="ui-press cursor-pointer rounded-md border px-3 py-1.5 font-mono text-[12px] font-medium"
                            style={{
                              borderColor: selected ? "var(--accent)" : "var(--border-subtle)",
                              backgroundColor: selected ? "var(--surface-selected)" : "var(--bg-elevated)",
                              color: selected ? "var(--accent)" : "var(--text-primary)",
                            }}
                          >
                            {m}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Collapsible Advanced Drawer */}
              <div className="border-t pt-3" style={{ borderColor: "var(--border-subtle)" }}>
                <button
                  type="button"
                  aria-expanded={aiAdvancedOpen}
                  aria-controls="ai-advanced-panel"
                  onClick={() => setAiAdvancedOpen((prev) => !prev)}
                  className="flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <ChevronDownGlyph
                    size={13}
                    className={`transition-transform duration-150 ${aiAdvancedOpen ? "rotate-180" : ""}`}
                  />
                  <span>Advanced</span>
                </button>
                {aiAdvancedOpen && (
                  <div id="ai-advanced-panel" className="mt-3 space-y-2">
                    {prefs.aiProvider !== "gemini" ? (
                      <>
                        <label
                          htmlFor="ai-base-url-input"
                          className="block text-[12px] font-semibold text-[var(--text-secondary)]"
                        >
                          Server URL
                        </label>
                        <input
                          id="ai-base-url-input"
                          type="url"
                          value={prefs.aiBaseUrl}
                          onChange={(e) => updatePrefs({ aiBaseUrl: e.target.value })}
                          placeholder={defaultBaseUrlForProvider(prefs.aiProvider)}
                          className="min-h-[38px] w-full rounded-lg border px-3 font-mono text-[12.5px] text-[var(--text-primary)]"
                          style={{
                            borderColor: "var(--border-control)",
                            backgroundColor: "var(--bg-elevated)",
                          }}
                        />
                        <p className="text-[11.5px] text-[var(--text-secondary)]">
                          Local only (localhost / 127.0.0.1).
                        </p>
                      </>
                    ) : (
                      <>
                        <label
                          htmlFor="ai-gemini-model-input"
                          className="block text-[12px] font-semibold text-[var(--text-secondary)]"
                        >
                          Custom Model Name
                        </label>
                        <input
                          id="ai-gemini-model-input"
                          type="text"
                          value={geminiModelDraft}
                          onChange={(e) => setGeminiModelDraft(e.target.value)}
                          onBlur={() => {
                            const normalized = normalizeGeminiModel(geminiModelDraft);
                            setGeminiModelDraft(normalized);
                            updatePrefs({ aiModel: normalized });
                          }}
                          placeholder="gemini-3.5-flash-lite"
                          className="min-h-[38px] w-full rounded-lg border px-3 font-mono text-[12.5px] text-[var(--text-primary)]"
                          style={{
                            borderColor: "var(--border-control)",
                            backgroundColor: "var(--bg-elevated)",
                          }}
                        />
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={aiActionBusy}
                  onClick={() => void handleTestAiConnection()}
                  className="ui-press min-h-[40px] cursor-pointer rounded-lg px-4 text-[13px] font-semibold disabled:opacity-60"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-fg)",
                  }}
                >
                  {aiTestBusy ? "Testing..." : "Test"}
                </button>
                {aiStatusMsg && (
                  <span
                    role="status"
                    className="rounded-md border px-2.5 py-1 text-[12px] font-medium"
                    style={{
                      borderColor:
                        aiStatusMsg.kind === "ok" ? "var(--accent)" : "var(--danger)",
                      color:
                        aiStatusMsg.kind === "ok" ? "var(--text-primary)" : "var(--danger)",
                      backgroundColor:
                        aiStatusMsg.kind === "ok"
                          ? "var(--surface-selected)"
                          : "var(--danger-hover-bg)",
                    }}
                  >
                    {aiStatusMsg.text}
                  </span>
                )}
              </div>
            </fieldset>
          </div>
        )}

        {activeTab === "focus" && (
          <div className="space-y-6">
            {/* Focus Card */}
            <div className="space-y-4">
              <SectionHeading icon={<TimerGlyph size={15} />} title="Focus Timer" />
              <div className="grid gap-2.5 sm:grid-cols-3">
                {TIMER_PRESETS.map((p) => {
                  const active = focusMinutes === p.focus && breakMinutes === p.brk;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        onUpdateDurations(p.focus, p.brk);
                        flashSaved();
                      }}
                      className="ui-press flex min-h-[58px] cursor-pointer flex-col items-center justify-center rounded-lg border px-3 py-2 transition-colors hover:bg-[var(--surface-hover)]"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                      }}
                    >
                      <span
                        className="text-[14px] font-bold"
                        style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                      >
                        {p.title}
                      </span>
                      <span className="text-[11.5px] font-medium tabular-nums text-[var(--text-secondary)]">
                        {p.focus}m / {p.brk}m
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div
                  className="flex items-center justify-between rounded-lg border px-3.5 py-2.5"
                  style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
                >
                  <span className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                    Focus
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease focus minutes"
                      onClick={() => {
                        onUpdateDurations(Math.max(1, focusMinutes - 1), breakMinutes);
                        flashSaved();
                      }}
                      className="ui-press flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border text-[15px] font-bold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-control)" }}
                    >
                      -
                    </button>
                    <span className="w-12 text-center text-[14.5px] font-bold tabular-nums text-[var(--text-primary)]">
                      {focusMinutes}m
                    </span>
                    <button
                      type="button"
                      aria-label="Increase focus minutes"
                      onClick={() => {
                        onUpdateDurations(Math.min(120, focusMinutes + 1), breakMinutes);
                        flashSaved();
                      }}
                      className="ui-press flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border text-[15px] font-bold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-control)" }}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div
                  className="flex items-center justify-between rounded-lg border px-3.5 py-2.5"
                  style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
                >
                  <span className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                    Break
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease break minutes"
                      onClick={() => {
                        onUpdateDurations(focusMinutes, Math.max(1, breakMinutes - 1));
                        flashSaved();
                      }}
                      className="ui-press flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border text-[15px] font-bold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-control)" }}
                    >
                      -
                    </button>
                    <span className="w-12 text-center text-[14.5px] font-bold tabular-nums text-[var(--text-primary)]">
                      {breakMinutes}m
                    </span>
                    <button
                      type="button"
                      aria-label="Increase break minutes"
                      onClick={() => {
                        onUpdateDurations(focusMinutes, Math.min(120, breakMinutes + 1));
                        flashSaved();
                      }}
                      className="ui-press flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border text-[15px] font-bold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-control)" }}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div
                className="space-y-3 rounded-lg border p-3.5"
                style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                    Focus Sound
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={soundEnabled}
                    onClick={() => {
                      onToggleSound();
                      flashSaved();
                    }}
                    className="ui-press flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-semibold transition-colors"
                    style={{
                      borderColor: soundEnabled ? "var(--accent)" : "var(--border-subtle)",
                      backgroundColor: soundEnabled ? "var(--surface-selected)" : "var(--bg-elevated)",
                      color: soundEnabled ? "var(--accent)" : "var(--text-secondary)",
                    }}
                  >
                    <BellGlyph size={13} />
                    <span>End Chime: {soundEnabled ? "On" : "Off"}</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "off", label: "Off", icon: <VolumeOffGlyph size={14} /> },
                      { id: "rain", label: "Rain", icon: <RainDropGlyph size={14} /> },
                      { id: "hum", label: "Warm", icon: <SunGlyph size={14} /> },
                    ] as Array<{ id: AmbientSoundId; label: string; icon: React.ReactNode }>
                  ).map((opt) => {
                    const active = ambientSound === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          onChangeAmbientSound(opt.id);
                          flashSaved();
                        }}
                        className="ui-press flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-[13px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
                        style={{
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          backgroundColor: active ? "var(--surface-selected)" : "var(--bg-elevated)",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        <span aria-hidden="true">{opt.icon}</span>
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {ambientSound !== "off" && (
                  <label className="flex items-center gap-3 text-[12px] font-medium text-[var(--text-secondary)]">
                    <span>Volume</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={ambientVolume}
                      onChange={(e) => onChangeAmbientVolume(Number.parseFloat(e.target.value))}
                      className="timer-range flex-1"
                      style={{
                        background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${sliderFillPct}%, var(--border-subtle) ${sliderFillPct}%, var(--border-subtle) 100%)`,
                      }}
                    />
                    <span className="w-10 text-right font-semibold tabular-nums text-[var(--text-primary)]">
                      {Math.round(ambientVolume * 100)}%
                    </span>
                  </label>
                )}
              </div>
            </div>

            {/* Data & App Card */}
            <div className="space-y-3 border-t pt-5" style={{ borderColor: "var(--border-subtle)" }}>
              <SectionHeading icon={<BackupGlyph size={15} />} title="Data & App" />

              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={(e) => {
                    spawnClickRipple(e);
                    onOpenSync();
                  }}
                  className="ui-press ui-ripple-host flex min-h-[50px] cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                    style={{ backgroundColor: "var(--surface-selected)", color: "var(--accent)" }}
                  >
                    <WifiSyncGlyph size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Sync Devices
                    </span>
                    <span className="block text-[11.5px] text-[var(--text-secondary)]">
                      Wi-Fi &amp; cloud sync
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    spawnClickRipple(e);
                    onOpenBackup();
                  }}
                  className="ui-press ui-ripple-host flex min-h-[50px] cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                    style={{ backgroundColor: "var(--surface-selected)", color: "var(--accent)" }}
                  >
                    <BackupGlyph size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Backup &amp; Restore
                    </span>
                    <span className="block text-[11.5px] text-[var(--text-secondary)]">
                      Save or restore
                    </span>
                  </span>
                </button>

                <SwitchRow
                  icon={<SyncGlyph size={15} />}
                  label="Auto-Export"
                  hint="Markdown copies"
                  checked={autoSyncExports}
                  onToggle={() => {
                    if (syncBusy) return;
                    setSyncBusy(true);
                    void onToggleAutoSync(!autoSyncExports)
                      .then(() => flashSaved())
                      .catch(() => {
                        // Error handled by workspace banner
                      })
                      .finally(() => setSyncBusy(false));
                  }}
                />
              </div>

              <div
                className="space-y-3 rounded-lg border p-3.5"
                style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <DownloadGlyph size={15} className="text-[var(--text-secondary)]" />
                    <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Updates
                    </span>
                    <span
                      className="rounded border px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]"
                      style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-elevated)" }}
                    >
                      v{updaterStatus?.currentVersion ?? "2.1.6"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {updaterStatus?.supported !== false && onCheckForUpdates && (
                      <button
                        type="button"
                        disabled={
                          updaterStatus?.state === "checking" ||
                          updaterStatus?.state === "downloading" ||
                          updaterStatus?.state === "installing"
                        }
                        onClick={(e) => {
                          spawnClickRipple(e);
                          void onCheckForUpdates();
                        }}
                        className="ui-press ui-ripple-host flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border px-3 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-60"
                        style={{
                          borderColor: "var(--border-control)",
                          backgroundColor: "var(--bg-elevated)",
                        }}
                      >
                        <DownloadGlyph size={13} />
                        <span>
                          {updaterStatus?.state === "checking" ? "Checking..." : "Check"}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        spawnClickRipple(e);
                        void openExternalUrl(APP_RELEASES_URL);
                      }}
                      className="ui-press ui-ripple-host flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-md border px-3 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      <ExternalLinkGlyph size={13} />
                      <span>Releases</span>
                    </button>
                  </div>
                </div>

                <SwitchRow
                  label="Auto-check"
                  hint="Check for updates automatically"
                  checked={prefs.autoCheckUpdates !== false}
                  onToggle={() => {
                    updatePrefs({
                      autoCheckUpdates: prefs.autoCheckUpdates === false,
                    });
                  }}
                />

                {updaterStatus?.supported && updaterStatus.state === "up-to-date" && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-2 rounded-md border px-3 py-2 text-[12.5px] font-medium text-[var(--text-primary)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-elevated)",
                    }}
                  >
                    <CheckGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                    <span>Up to date (v{updaterStatus.currentVersion}).</span>
                  </div>
                )}

                {updaterStatus?.supported && updaterStatus.state === "available" && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="space-y-2 rounded-md border p-3"
                    style={{
                      borderColor: "var(--accent)",
                      backgroundColor: "var(--surface-selected)",
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[13px] font-bold text-[var(--text-primary)]">
                        v{updaterStatus.availableVersion} ready
                      </p>
                      {onInstallUpdate && (
                        <button
                          type="button"
                          onClick={(e) => {
                            spawnClickRipple(e);
                            void onInstallUpdate();
                          }}
                          className="ui-press ui-ripple-host flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold"
                          style={{
                            backgroundColor: "var(--accent)",
                            color: "var(--accent-fg)",
                          }}
                        >
                          <DownloadGlyph size={13} />
                          <span>Update &amp; Restart</span>
                        </button>
                      )}
                    </div>
                    {parseReleaseNotesLines(updaterStatus.notes).length > 0 && (
                      <ul className="list-disc space-y-0.5 pl-5 text-[12px] text-[var(--text-secondary)]">
                        {parseReleaseNotesLines(updaterStatus.notes).map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {updaterStatus?.supported &&
                  (updaterStatus.state === "downloading" ||
                    updaterStatus.state === "installing") && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="space-y-2 rounded-md border p-3"
                      style={{
                        borderColor: "var(--accent)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      <div className="flex items-center justify-between text-[12.5px] font-semibold text-[var(--text-primary)]">
                        <span>
                          {updaterStatus.state === "installing"
                            ? "Installing..."
                            : `Downloading v${updaterStatus.availableVersion}...`}
                        </span>
                        <span className="tabular-nums text-[var(--text-secondary)]">
                          {updaterStatus.progressPercent ?? 0}%
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label="Update download progress"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={updaterStatus.progressPercent ?? 0}
                        className="h-2 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: "var(--bg-chrome)" }}
                      >
                        <div
                          className="h-full w-full rounded-full transition-transform duration-150 ease-out"
                          style={{
                            transform: `scaleX(${(updaterStatus.progressPercent ?? 0) / 100})`,
                            transformOrigin: "left center",
                            backgroundColor: "var(--accent)",
                          }}
                        />
                      </div>
                      <p className="text-[11.5px] tabular-nums text-[var(--text-secondary)]">
                        {updaterStatus.totalBytes
                          ? `${formatBytes(updaterStatus.downloadedBytes)} / ${formatBytes(updaterStatus.totalBytes)}`
                          : `${formatBytes(updaterStatus.downloadedBytes)} downloaded`}
                      </p>
                    </div>
                  )}

                {updaterStatus?.supported && updaterStatus.state === "error" && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-[12px]"
                    style={{
                      borderColor: "var(--danger)",
                      backgroundColor: "var(--danger-hover-bg)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <span>{updaterStatus.error || "Update check failed."}</span>
                    <div className="flex items-center gap-2">
                      {onCheckForUpdates && (
                        <button
                          type="button"
                          onClick={() => void onCheckForUpdates()}
                          className="ui-press min-h-[32px] cursor-pointer rounded-md border px-2.5 text-[12px] font-semibold text-[var(--text-primary)]"
                          style={{ borderColor: "var(--border-control)", backgroundColor: "var(--bg-elevated)" }}
                        >
                          Retry
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void openExternalUrl(APP_RELEASES_URL)}
                        className="ui-press min-h-[32px] cursor-pointer rounded-md border px-2.5 text-[12px] font-medium text-[var(--text-primary)]"
                        style={{ borderColor: "var(--border-control)", backgroundColor: "var(--bg-elevated)" }}
                      >
                        Download
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                  <LockGlyph size={12} />
                  <span>Notes stay stored on this PC.</span>
                </span>

                {confirmResetOpen ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] text-[var(--text-secondary)]">
                      Reset preferences? Notes &amp; API key stay saved.
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmResetOpen(false)}
                      className="ui-press min-h-[36px] cursor-pointer rounded-md border px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-control)" }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmResetOpen(false);
                        handleResetAll();
                      }}
                      className="ui-press min-h-[36px] cursor-pointer rounded-md px-3 text-[12px] font-semibold text-white"
                      style={{ backgroundColor: "var(--danger)" }}
                    >
                      Confirm Reset
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnClickRipple(e);
                      setConfirmResetOpen(true);
                    }}
                    className="ui-press ui-ripple-host flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border px-3 text-[12px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--danger)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
                  >
                    <ResetGlyph size={13} />
                    <span>Reset Defaults</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
