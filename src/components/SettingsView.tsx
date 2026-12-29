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
  ArrowLeftGlyph,
  BackupGlyph,
  CheckGlyph,
  DownloadGlyph,
  ExternalLinkGlyph,
  ResetGlyph,
  SunGlyph,
  SyncGlyph,
} from "@/components/icons/UiGlyphs";

type SettingsTabId = "quick" | "writing" | "ai" | "look" | "timer";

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
  onOpenBackup: () => void;
  onUpdateDurations: (focusMins: number, breakMins: number) => void;
  onToggleSound: () => void;
  onChangeAmbientSound: (mode: AmbientSoundId) => void;
  onChangeAmbientVolume: (vol: number) => void;
  updaterStatus?: DesktopUpdaterStatus | null;
  onCheckForUpdates?: () => Promise<void>;
  onInstallUpdate?: () => Promise<void>;
}

const TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: "quick", label: "Quick Access" },
  { id: "writing", label: "Writing & Page" },
  { id: "ai", label: "AI Study" },
  { id: "look", label: "Look & Feel" },
  { id: "timer", label: "Timer & Backup" },
];

const THEME_SWATCHES: Array<{
  id: ThemeId;
  label: string;
  desc: string;
  bg: string;
  accent: string;
}> = [
  { id: "light", label: "Light", desc: "Crisp white paper", bg: "#ffffff", accent: "#833f4d" },
  { id: "sepia", label: "Warm Paper", desc: "Soft cream tone", bg: "#f7f3ea", accent: "#7d3947" },
  { id: "slate", label: "Slate", desc: "Cool night desk", bg: "#131922", accent: "#e29aa8" },
  { id: "dark", label: "Dark", desc: "Low glare charcoal", bg: "#161618", accent: "#d48a98" },
];

const TIMER_PRESETS: Array<{ id: string; title: string; focus: number; brk: number; hint: string }> = [
  { id: "quick", title: "Quick", focus: 15, brk: 3, hint: "15m focus, 3m break" },
  { id: "classic", title: "Classic", focus: 25, brk: 5, hint: "25m focus, 5m break" },
  { id: "deep", title: "Deep", focus: 50, brk: 10, hint: "50m focus, 10m break" },
];

const FONT_OPTIONS: Array<{ id: EditorFontFamily; label: string; sample: string }> = [
  { id: "sans", label: "Sans", sample: "Clean everyday reading" },
  { id: "serif", label: "Serif", sample: "Book-style essays" },
  { id: "mono", label: "Mono", sample: "Code and structured notes" },
];

const WIDTH_OPTIONS: Array<{ id: EditorWidthMode; label: string; hint: string }> = [
  { id: "page", label: "Page", hint: "Comfortable book width" },
  { id: "normal", label: "Normal", hint: "Balanced desk width" },
  { id: "wide", label: "Wide", hint: "Room for big tables" },
];

const PAPER_OPTIONS: Array<{ id: EditorPaperStyle; label: string; hint: string }> = [
  { id: "plain", label: "Plain", hint: "Open blank sheet" },
  { id: "ruled", label: "Ruled", hint: "Soft notebook lines" },
];

const ZOOM_STEPS = [85, 95, 100, 110, 120, 130];

interface RankInfo {
  level: number;
  title: string;
  xp: number;
  currentMin: number;
  nextAt: number | null;
  progressPct: number;
}

function computeDeskRank(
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
    currentMin: current.min,
    nextAt: next ? next.min : null,
    progressPct,
  };
}

function ToggleRow({
  label,
  description,
  checked,
  onToggle,
}: {
  label: string;
  description: string;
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
      className="ui-press ui-ripple-host flex w-full cursor-pointer items-center justify-between gap-4 rounded-lg border px-4 py-3.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
      style={{
        borderColor: checked ? "var(--accent)" : "var(--border-subtle)",
        backgroundColor: "var(--bg-canvas)",
      }}
    >
      <div className="min-w-0">
        <p className="text-[14px] font-semibold text-[var(--text-primary)]">{label}</p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
          {description}
        </p>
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
  onOpenBackup,
  onUpdateDurations,
  onToggleSound,
  onChangeAmbientSound,
  onChangeAmbientVolume,
  updaterStatus = null,
  onCheckForUpdates,
  onInstallUpdate,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>("quick");
  const [prefs, setPrefs] = useState<DesktopUserPreferences>(() => loadDesktopPrefs());
  const [savedNotice, setSavedNotice] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [aiModels, setAiModels] = useState<string[]>([]);
  const [aiModelsLoading, setAiModelsLoading] = useState(false);
  const [aiTestBusy, setAiTestBusy] = useState(false);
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
  const geminiCancelRef = useRef(false);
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

  const handleSaveGeminiKey = async (rawValue?: string): Promise<boolean> => {
    const candidate = (rawValue ?? geminiKeyDraft).trim();
    if (!candidate) {
      setAiStatusMsg({
        kind: "error",
        text: "Paste a Gemini API key before saving.",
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
            ? "Gemini API key saved with Windows DPAPI encryption."
            : "Gemini API key saved encrypted on this device.",
      });
      return true;
    } catch (err) {
      setAiStatusMsg({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not save Gemini API key.",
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
        text: "Saved Gemini API key removed from this device.",
      });
    } catch (err) {
      setAiStatusMsg({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not remove Gemini API key.",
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
          text: "Server responded, but no models were found. Pull or load a model first.",
        });
      } else {
        if (!prefs.aiModel || !list.includes(prefs.aiModel)) {
          updatePrefs({ aiModel: list[0] });
        }
        setAiStatusMsg({
          kind: "ok",
          text: `Found ${list.length} installed model${list.length === 1 ? "" : "s"}.`,
        });
      }
    } catch (err) {
      setAiStatusMsg({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not reach your local AI server. Start Ollama or LM Studio and click Detect Models.",
      });
    } finally {
      setAiModelsLoading(false);
    }
  };

  const handleTestAiConnection = async () => {
    setAiTestBusy(true);
    setAiStatusMsg(null);
    try {
      if (prefs.aiProvider === "gemini" && geminiKeyDraft.trim()) {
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
        text:
          err instanceof Error
            ? err.message
            : "Connection test failed. Check your server URL and model name.",
      });
    } finally {
      setAiTestBusy(false);
    }
  };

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

  const rank = useMemo(
    () =>
      computeDeskRank(
        notesCount,
        foldersCount,
        focusStats.weekMinutes,
        completedTasksCount
      ),
    [completedTasksCount, focusStats.weekMinutes, foldersCount, notesCount]
  );

  const milestones = useMemo(
    () => [
      { id: "notes", label: "Notes", value: notesCount, goal: 20 },
      { id: "focus", label: "Focus Min", value: focusStats.weekMinutes, goal: 120 },
      { id: "folders", label: "Folders", value: foldersCount, goal: 5 },
      { id: "tasks", label: "Tasks Done", value: completedTasksCount, goal: 10 },
    ],
    [completedTasksCount, focusStats.weekMinutes, foldersCount, notesCount]
  );

  const sliderFillPct = Math.round(((ambientVolume - 0.1) / 0.9) * 100);

  return (
    <div className="view-enter mx-auto w-full max-w-4xl flex-1 px-4 py-5 sm:px-8 sm:py-7">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={(e) => {
              spawnClickRipple(e);
              onBack();
            }}
            className="ui-press ui-ripple-host flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-md border px-3 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <ArrowLeftGlyph size={15} />
            <span>Back</span>
          </button>
          <div>
            <h1 className="theme-heading text-[22px] font-bold tracking-tight text-[var(--text-primary)]">
              Settings
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Every change saves automatically.
            </p>
          </div>
        </div>

        <span
          aria-live="polite"
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold"
          style={{
            borderColor: savedNotice ? "var(--accent)" : "var(--border-subtle)",
            backgroundColor: savedNotice ? "var(--surface-selected)" : "var(--bg-chrome)",
            color: savedNotice ? "var(--accent)" : "var(--text-secondary)",
          }}
        >
          <CheckGlyph size={13} />
          <span>{savedNotice ? "Saved" : "Auto-save on"}</span>
        </span>
      </div>

      {/* Gamified Desk Rank card using real workspace numbers */}
      <section
        aria-label="Desk rank progress"
        className="mb-6 overflow-hidden rounded-xl border p-4 sm:p-5"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <div className="grid gap-4 md:grid-cols-[200px_1fr] md:items-center">
          <div
            className="relative h-28 overflow-hidden rounded-lg border md:h-32"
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
              className="absolute bottom-2 left-2 rounded px-2 py-0.5 text-[11px] font-bold"
              style={{
                backgroundColor: "rgba(22, 22, 24, 0.78)",
                color: "#ffffff",
              }}
            >
              Level {rank.level}
            </span>
          </div>

          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  Desk Rank
                </p>
                <h2 className="text-[20px] font-bold tracking-tight text-[var(--text-primary)]">
                  {rank.title}
                </h2>
              </div>
              <p className="text-[13px] font-semibold tabular-nums">
                <span style={{ color: "var(--accent)" }}>{rank.xp} XP</span>{" "}
                <span className="font-medium text-[var(--text-secondary)]">
                  {rank.nextAt !== null ? `of ${rank.nextAt}` : "(Top rank)"}
                </span>
              </p>
            </div>

            <div
              aria-hidden="true"
              className="h-2.5 w-full overflow-hidden rounded-full"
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

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {milestones.map((m) => {
                const done = m.value >= m.goal;
                return (
                  <div
                    key={m.id}
                    className="rounded-lg border px-3 py-2"
                    style={{
                      borderColor: done ? "var(--accent)" : "var(--border-subtle)",
                      backgroundColor: done ? "var(--surface-selected)" : "var(--bg-canvas)",
                    }}
                  >
                    <p className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                      {m.label}
                    </p>
                    <p className="mt-0.5 text-[14px] font-bold tabular-nums text-[var(--text-primary)]">
                      <span style={{ color: done ? "var(--accent)" : undefined }}>{m.value}</span>{" "}
                      <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                        / {m.goal}
                      </span>
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Spacious Tab Bar */}
      <div
        role="tablist"
        aria-label="Settings categories"
        className="mb-5 flex gap-2 overflow-x-auto pb-1"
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
              className="ui-press ui-ripple-host min-h-[42px] shrink-0 cursor-pointer rounded-lg border px-4 text-[13.5px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
              style={{
                borderColor: active ? "var(--accent)" : "var(--border-control)",
                backgroundColor: active ? "var(--surface-selected)" : "var(--bg-elevated)",
                color: active ? "var(--accent)" : "var(--text-primary)",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div
        id={`settings-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`settings-tab-${activeTab}`}
        className="space-y-6 rounded-xl border p-5 sm:p-6"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        {activeTab === "quick" && (
          <div className="space-y-5">
            <div>
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                Sidebar Shortcuts
              </h3>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Keep your sidebar calm by hiding panels you do not use every day.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <ToggleRow
                label="Focus Timer"
                description="Shows the countdown study timer in the sidebar."
                checked={prefs.showFocusTimer}
                onToggle={() => updatePrefs({ showFocusTimer: !prefs.showFocusTimer })}
              />
              <ToggleRow
                label="Pug Meadow"
                description="Shows your pixel pug companion below the timer."
                checked={prefs.showPugMeadow}
                onToggle={() => updatePrefs({ showPugMeadow: !prefs.showPugMeadow })}
              />
            </div>

            <div
              className="border-t pt-5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                Editor Toolbar Shortcuts
              </h3>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Choose which quick buttons appear inside your note editor.
              </p>
              <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                <ToggleRow
                  label="Document Outline"
                  description="Shows the quick heading list button in the toolbar."
                  checked={prefs.showOutlineBtn}
                  onToggle={() => updatePrefs({ showOutlineBtn: !prefs.showOutlineBtn })}
                />
                <ToggleRow
                  label="Split Note Button"
                  description="Opens a second note side by side for reference."
                  checked={prefs.showSplitNoteBtn}
                  onToggle={() => updatePrefs({ showSplitNoteBtn: !prefs.showSplitNoteBtn })}
                />
                <ToggleRow
                  label="Study Flashcards"
                  description="Shows the flashcards button when a note has Q/A cards."
                  checked={prefs.showFlashcardsBtn}
                  onToggle={() => updatePrefs({ showFlashcardsBtn: !prefs.showFlashcardsBtn })}
                />
                <ToggleRow
                  label="Word Count Bar"
                  description="Shows words, characters, reading time, and zoom at the bottom."
                  checked={prefs.showWordCountBar}
                  onToggle={() => updatePrefs({ showWordCountBar: !prefs.showWordCountBar })}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "writing" && (
          <div className="space-y-6">
            <div>
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                Default Font
              </h3>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Your preferred reading font applies whenever you open a note.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {FONT_OPTIONS.map((opt) => {
                  const active = prefs.editorFont === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updatePrefs({ editorFont: opt.id })}
                      className="ui-press cursor-pointer rounded-lg border px-4 py-3 text-left transition-colors hover:bg-[var(--surface-hover)]"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                      }}
                    >
                      <p
                        className="text-[15px] font-semibold"
                        style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                      >
                        {opt.label}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                        {opt.sample}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className="border-t pt-5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                Page Width & Paper Style
              </h3>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                    Page Width
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {WIDTH_OPTIONS.map((opt) => {
                      const active = prefs.editorWidth === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updatePrefs({ editorWidth: opt.id })}
                          className="ui-press cursor-pointer rounded-lg border px-2 py-2.5 text-center text-[13px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                          title={opt.hint}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                    Paper Style
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {PAPER_OPTIONS.map((opt) => {
                      const active = prefs.editorPaper === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updatePrefs({ editorPaper: opt.id })}
                          className="ui-press cursor-pointer rounded-lg border px-2 py-2.5 text-center text-[13px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                          title={opt.hint}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div
              className="border-t pt-5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                Default Zoom & Sort Order
              </h3>
              <div className="mt-3 grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                    Text Zoom
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {ZOOM_STEPS.map((z) => {
                      const active = prefs.editorZoom === z;
                      return (
                        <button
                          key={z}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updatePrefs({ editorZoom: z })}
                          className="ui-press cursor-pointer rounded-lg border px-3 py-2 text-[12.5px] font-semibold tabular-nums transition-colors hover:bg-[var(--surface-hover)]"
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

                <div className="space-y-2">
                  <p className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                    Note Sort Order
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: "name", label: "Name (A to Z)" },
                        { id: "updated", label: "Recently Updated" },
                      ] as Array<{ id: SortMode; label: string }>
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
                          className="ui-press cursor-pointer rounded-lg border px-3 py-2.5 text-[13px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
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

            <div
              className="space-y-3 border-t pt-5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                Smart Writing
              </h3>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Offline helpers that speed up typing and pasting without leaving the keyboard.
              </p>
              <div className="space-y-2.5 pt-1">
                <ToggleRow
                  label="Smart Typing Symbols"
                  description="Convert ->, <-, =>, !=, <=, and >= into clean arrows and math symbols as you type."
                  checked={prefs.smartTypography}
                  onToggle={() => updatePrefs({ smartTypography: !prefs.smartTypography })}
                />
                <ToggleRow
                  label="Smart Markdown Paste"
                  description="Automatically convert pasted Markdown headings, nested lists, tables, and code blocks into formatted note blocks."
                  checked={prefs.smartMarkdownPaste}
                  onToggle={() => updatePrefs({ smartMarkdownPaste: !prefs.smartMarkdownPaste })}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "ai" && (
          <div className="space-y-6">
            <div>
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                AI Study Assistant
              </h3>
              <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                Use models already installed on your laptop via Ollama or LM Studio, or optionally add a free Gemini API key.
              </p>
            </div>

            <ToggleRow
              label="Enable AI Study Assistant"
              description="Shows /ai slash commands and an AI button in the bottom selection bar when highlighting text."
              checked={prefs.aiEnabled}
              onToggle={() => updatePrefs({ aiEnabled: !prefs.aiEnabled })}
            />

            <div
              className={`space-y-4 rounded-lg border p-4 transition-opacity ${
                prefs.aiEnabled ? "" : "opacity-55 pointer-events-none"
              }`}
              aria-disabled={!prefs.aiEnabled}
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-canvas)",
              }}
            >
              <div>
                <p className="mb-2 text-[12.5px] font-semibold text-[var(--text-secondary)]">
                  Provider
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(
                    [
                      { id: "ollama", label: "Local Ollama", desc: "100% offline on port 11434" },
                      { id: "openai-local", label: "LM Studio / Local API", desc: "OpenAI-compatible on port 1234" },
                      { id: "gemini", label: "Gemini API", desc: "Optional free cloud key" },
                    ] as Array<{ id: AiProviderId; label: string; desc: string }>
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
                            opt.id === "gemini"
                              ? GEMINI_FREE_MODELS[0]
                              : opt.id !== prefs.aiProvider
                                ? ""
                                : prefs.aiModel;
                          if (opt.id === "gemini") {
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
                        className="ui-press cursor-pointer rounded-lg border px-3 py-3 text-left transition-colors hover:bg-[var(--surface-hover)]"
                        style={{
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "var(--bg-elevated)",
                        }}
                      >
                        <p
                          className="text-[13.5px] font-semibold"
                          style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                        >
                          {opt.label}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {prefs.aiProvider !== "gemini" ? (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="ai-base-url-input"
                      className="mb-1 block text-[12.5px] font-semibold text-[var(--text-secondary)]"
                    >
                      Local Server URL
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        id="ai-base-url-input"
                        type="url"
                        value={prefs.aiBaseUrl}
                        onChange={(e) => updatePrefs({ aiBaseUrl: e.target.value })}
                        placeholder={defaultBaseUrlForProvider(prefs.aiProvider)}
                        className="min-h-[40px] min-w-[220px] flex-1 rounded-lg border px-3 text-[13px] text-[var(--text-primary)]"
                        style={{
                          borderColor: "var(--border-control)",
                          backgroundColor: "var(--bg-elevated)",
                        }}
                      />
                      <button
                        type="button"
                        disabled={aiModelsLoading}
                        onClick={() => void handleDetectAiModels()}
                        className="ui-press min-h-[40px] cursor-pointer rounded-lg border px-4 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-60"
                        style={{
                          borderColor: "var(--accent)",
                          backgroundColor: "var(--surface-selected)",
                          color: "var(--accent)",
                        }}
                      >
                        {aiModelsLoading ? "Checking..." : "Detect Models"}
                      </button>
                    </div>
                  </div>

                  {aiModels.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
                        Installed Models
                      </p>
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
                                borderColor: selected
                                  ? "var(--accent)"
                                  : "var(--border-subtle)",
                                backgroundColor: selected
                                  ? "var(--surface-selected)"
                                  : "var(--bg-elevated)",
                                color: selected
                                  ? "var(--accent)"
                                  : "var(--text-primary)",
                              }}
                            >
                              {modelName}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="ai-model-name-input"
                      className="mb-1 block text-[12.5px] font-semibold text-[var(--text-secondary)]"
                    >
                      Active Model Name
                    </label>
                    <input
                      id="ai-model-name-input"
                      type="text"
                      value={prefs.aiModel}
                      onChange={(e) => updatePrefs({ aiModel: e.target.value })}
                      placeholder={
                        prefs.aiProvider === "openai-local"
                          ? "e.g. llama-3.2-3b-instruct"
                          : "e.g. llama3.2, qwen2.5, mistral"
                      }
                      className="min-h-[40px] w-full rounded-lg border px-3 font-mono text-[13px] text-[var(--text-primary)]"
                      style={{
                        borderColor: "var(--border-control)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="ai-gemini-key-input"
                      className="mb-1 block text-[12.5px] font-semibold text-[var(--text-secondary)]"
                    >
                      Gemini API Key
                    </label>
                    {geminiSecret?.hasGeminiKey && !editingGeminiKey ? (
                      <div
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
                        style={{
                          borderColor: "var(--border-control)",
                          backgroundColor: "var(--bg-elevated)",
                        }}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-mono text-[13px] font-semibold text-[var(--text-primary)]">
                            {geminiSecret.maskedKey || "Saved"}
                          </p>
                          <p className="text-[11.5px] text-[var(--text-secondary)]">
                            {geminiSecret.storage === "windows-dpapi"
                              ? "Saved securely with Windows DPAPI (excluded from backups)"
                              : "Saved encrypted on this device (excluded from backups)"}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            disabled={geminiSecretBusy}
                            onClick={() => {
                              setEditingGeminiKey(true);
                              setGeminiKeyDraft("");
                              setAiStatusMsg(null);
                            }}
                            className="ui-press min-h-[34px] cursor-pointer rounded-md border px-3 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-60"
                            style={{ borderColor: "var(--border-control)" }}
                          >
                            Replace Key
                          </button>
                          <button
                            type="button"
                            disabled={geminiSecretBusy}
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
                    ) : (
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
                          placeholder="Paste your Gemini API key"
                          className="min-h-[40px] min-w-[220px] flex-1 rounded-lg border px-3 text-[13px] text-[var(--text-primary)]"
                          style={{
                            borderColor: "var(--border-control)",
                            backgroundColor: "var(--bg-elevated)",
                          }}
                        />
                        <button
                          type="submit"
                          disabled={geminiSecretBusy || !geminiKeyDraft.trim()}
                          className="ui-press min-h-[40px] cursor-pointer rounded-lg border px-4 text-[13px] font-semibold hover:bg-[var(--surface-hover)] disabled:opacity-50"
                          style={{
                            borderColor: "var(--accent)",
                            backgroundColor: "var(--surface-selected)",
                            color: "var(--accent)",
                          }}
                        >
                          {geminiSecretBusy ? "Saving..." : "Save Key"}
                        </button>
                        {geminiSecret?.hasGeminiKey && (
                          <button
                            type="button"
                            onMouseDown={() => {
                              geminiCancelRef.current = true;
                            }}
                            onClick={() => {
                              geminiCancelRef.current = false;
                              setGeminiKeyDraft("");
                              setEditingGeminiKey(false);
                            }}
                            className="ui-press min-h-[40px] cursor-pointer rounded-lg border px-3 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                            style={{ borderColor: "var(--border-subtle)" }}
                          >
                            Cancel
                          </button>
                        )}
                      </form>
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
                              borderColor: selected
                                ? "var(--accent)"
                                : "var(--border-subtle)",
                              backgroundColor: selected
                                ? "var(--surface-selected)"
                                : "var(--bg-elevated)",
                              color: selected
                                ? "var(--accent)"
                                : "var(--text-primary)",
                            }}
                          >
                            {m}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="ai-gemini-model-input"
                      className="mb-1 block text-[12.5px] font-semibold text-[var(--text-secondary)]"
                    >
                      Custom Gemini Model Name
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
                      className="min-h-[40px] w-full rounded-lg border px-3 font-mono text-[13px] text-[var(--text-primary)]"
                      style={{
                        borderColor: "var(--border-control)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={aiTestBusy}
                  onClick={() => void handleTestAiConnection()}
                  className="ui-press min-h-[40px] cursor-pointer rounded-lg px-4 text-[13px] font-semibold disabled:opacity-60"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-fg)",
                  }}
                >
                  {aiTestBusy ? "Testing..." : "Test Connection"}
                </button>
                <span className="text-[12px] text-[var(--text-secondary)]">
                  {prefs.aiProvider === "gemini"
                    ? "Key is encrypted on this device and excluded from backups."
                    : "Local servers are restricted to 127.0.0.1, localhost, or [::1]."}
                </span>
              </div>

              {aiStatusMsg && (
                <div
                  role="status"
                  className="rounded-md border px-3 py-2 text-[12.5px] font-medium"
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
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "look" && (
          <div className="space-y-6">
            <div>
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                Color Theme
              </h3>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Pick the paper look that feels easiest on your eyes.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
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
                      className="ui-press ui-ripple-host flex cursor-pointer items-center gap-3.5 rounded-lg border px-4 py-3.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border"
                        style={{ backgroundColor: t.bg, borderColor: "var(--border-control)" }}
                      >
                        <span
                          className="h-4 w-4 rounded-full"
                          style={{ backgroundColor: t.accent }}
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                          {t.label}
                        </p>
                        <p className="text-[12px] text-[var(--text-secondary)]">{t.desc}</p>
                      </div>
                      {active && (
                        <span style={{ color: "var(--accent)" }}>
                          <CheckGlyph size={15} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className="border-t pt-5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                Workspace Layout
              </h3>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Switch between roomy cards or a compact list view.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
                {(
                  [
                    { id: "grid", label: "Grid Cards" },
                    { id: "list", label: "Compact List" },
                  ] as Array<{ id: LayoutMode; label: string }>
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
                      className="ui-press cursor-pointer rounded-lg border px-4 py-3 text-[13.5px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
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
        )}

        {activeTab === "timer" && (
          <div className="space-y-6">
            <div>
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                Timer Presets
              </h3>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Pick a study length that fits your day. Changes apply right away.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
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
                      className="ui-press cursor-pointer rounded-lg border px-4 py-3 text-left transition-colors hover:bg-[var(--surface-hover)]"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor: active ? "var(--surface-selected)" : "var(--bg-canvas)",
                      }}
                    >
                      <p
                        className="text-[15px] font-bold"
                        style={{ color: active ? "var(--accent)" : "var(--text-primary)" }}
                      >
                        {p.title}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[var(--text-secondary)] tabular-nums">
                        {p.hint}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div
                  className="rounded-lg border p-3.5"
                  style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
                >
                  <p className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                    Focus Length (minutes)
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-label="Decrease focus minutes"
                      onClick={() => {
                        onUpdateDurations(Math.max(1, focusMinutes - 1), breakMinutes);
                        flashSaved();
                      }}
                      className="ui-press flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border text-[16px] font-bold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-control)" }}
                    >
                      -
                    </button>
                    <span className="text-[20px] font-bold tabular-nums text-[var(--text-primary)]">
                      {focusMinutes} min
                    </span>
                    <button
                      type="button"
                      aria-label="Increase focus minutes"
                      onClick={() => {
                        onUpdateDurations(Math.min(120, focusMinutes + 1), breakMinutes);
                        flashSaved();
                      }}
                      className="ui-press flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border text-[16px] font-bold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-control)" }}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div
                  className="rounded-lg border p-3.5"
                  style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
                >
                  <p className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                    Break Length (minutes)
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-label="Decrease break minutes"
                      onClick={() => {
                        onUpdateDurations(focusMinutes, Math.max(1, breakMinutes - 1));
                        flashSaved();
                      }}
                      className="ui-press flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border text-[16px] font-bold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-control)" }}
                    >
                      -
                    </button>
                    <span className="text-[20px] font-bold tabular-nums text-[var(--text-primary)]">
                      {breakMinutes} min
                    </span>
                    <button
                      type="button"
                      aria-label="Increase break minutes"
                      onClick={() => {
                        onUpdateDurations(focusMinutes, Math.min(120, breakMinutes + 1));
                        flashSaved();
                      }}
                      className="ui-press flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border text-[16px] font-bold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-control)" }}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div
              className="space-y-3 border-t pt-5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <ToggleRow
                label="Session Chime"
                description="Play a gentle bell sound when a focus or break session ends."
                checked={soundEnabled}
                onToggle={() => {
                  onToggleSound();
                  flashSaved();
                }}
              />

              <div
                className="rounded-lg border p-4"
                style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
              >
                <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                  Background Sound
                </p>
                <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                  Plays gently during active Focus sessions.
                </p>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "off", label: "Off" },
                      { id: "rain", label: "Rain" },
                      { id: "hum", label: "Warm" },
                    ] as Array<{ id: AmbientSoundId; label: string }>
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
                        {opt.id === "hum" && <SunGlyph size={14} />}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                {ambientSound !== "off" && (
                  <label className="mt-3 flex items-center gap-3 text-[12.5px] font-medium text-[var(--text-secondary)]">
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

            <div
              className="space-y-3 border-t pt-5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                Files & Backup
              </h3>
              <ToggleRow
                label="Auto-Sync Notes to exports/"
                description="Keeps plain Markdown copies updated in your exports folder whenever you edit or move a note."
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

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    spawnClickRipple(e);
                    onOpenBackup();
                  }}
                  className="ui-press ui-ripple-host flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  style={{
                    borderColor: "var(--border-control)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  <BackupGlyph size={15} />
                  <span>Open Backup &amp; Restore</span>
                </button>

                {confirmResetOpen ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                      Reset Quick Access, Writing &amp; AI provider defaults? (Gemini key stays saved.)
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmResetOpen(false)}
                      className="ui-press min-h-[38px] cursor-pointer rounded-lg border px-3 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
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
                      className="ui-press min-h-[38px] cursor-pointer rounded-lg px-3 text-[12.5px] font-semibold text-white"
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
                    className="ui-press ui-ripple-host flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
                  >
                    <ResetGlyph size={14} />
                    <span>Reset Preferences</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1 text-[12px] text-[var(--text-secondary)]">
                <SyncGlyph size={13} />
                <span>All notes stay stored locally on your computer.</span>
              </div>
            </div>

            <div
              className="space-y-3 border-t pt-5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
                  App Updates
                </h3>
                <span
                  className="rounded-md border px-2.5 py-1 text-[12px] font-semibold tabular-nums text-[var(--text-secondary)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  Installed: v{updaterStatus?.currentVersion ?? "2.1.2"}
                </span>
              </div>

              <ToggleRow
                label="Check for updates automatically"
                description="Checks GitHub Releases once a day when puggyNote opens. Fails silently when offline."
                checked={prefs.autoCheckUpdates !== false}
                onToggle={() => {
                  updatePrefs({
                    autoCheckUpdates: prefs.autoCheckUpdates === false,
                  });
                }}
              />

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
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
                    className="ui-press ui-ripple-host flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                    style={{
                      borderColor: "var(--border-control)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
                  >
                    <DownloadGlyph size={15} />
                    <span>
                      {updaterStatus?.state === "checking"
                        ? "Checking..."
                        : "Check for Updates"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    spawnClickRipple(e);
                    void openExternalUrl(APP_RELEASES_URL);
                  }}
                  className="ui-press ui-ripple-host flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 text-[13.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  <ExternalLinkGlyph size={14} />
                  <span>Releases Page</span>
                </button>
              </div>

              {updaterStatus && !updaterStatus.supported && (
                <p
                  className="rounded-lg border px-3.5 py-2.5 text-[12.5px] text-[var(--text-secondary)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  One-click updates run inside the Windows desktop app. You can download new versions from the Releases Page.
                </p>
              )}

              {updaterStatus?.supported && updaterStatus.state === "up-to-date" && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-[13px] font-medium text-[var(--text-primary)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  <CheckGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>
                    puggyNote is up to date (v{updaterStatus.currentVersion}).
                  </span>
                </div>
              )}

              {updaterStatus?.supported && updaterStatus.state === "available" && (
                <div
                  role="status"
                  aria-live="polite"
                  className="space-y-2.5 rounded-lg border p-4"
                  style={{
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--surface-selected)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[14px] font-bold text-[var(--text-primary)]">
                      Version v{updaterStatus.availableVersion} is ready
                    </p>
                    {onInstallUpdate && (
                      <button
                        type="button"
                        onClick={(e) => {
                          spawnClickRipple(e);
                          void onInstallUpdate();
                        }}
                        className="ui-press ui-ripple-host flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg px-4 text-[13.5px] font-semibold"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }}
                      >
                        <DownloadGlyph size={15} />
                        <span>Update &amp; Restart</span>
                      </button>
                    )}
                  </div>
                  {parseReleaseNotesLines(updaterStatus.notes).length > 0 && (
                    <ul className="list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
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
                    className="space-y-2 rounded-lg border p-4"
                    style={{
                      borderColor: "var(--accent)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                      <span>
                        {updaterStatus.state === "installing"
                          ? "Installing update and restarting..."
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
                        className="h-full rounded-full transition-[width] duration-200"
                        style={{
                          width: `${updaterStatus.progressPercent ?? 0}%`,
                          backgroundColor: "var(--accent)",
                        }}
                      />
                    </div>
                    <p className="text-[12px] tabular-nums text-[var(--text-secondary)]">
                      {updaterStatus.totalBytes
                        ? `${formatBytes(updaterStatus.downloadedBytes)} / ${formatBytes(updaterStatus.totalBytes)}`
                        : `${formatBytes(updaterStatus.downloadedBytes)} downloaded`}
                    </p>
                  </div>
                )}

              {updaterStatus?.supported && updaterStatus.state === "error" && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border px-3.5 py-3 text-[12.5px]"
                  style={{
                    borderColor: "var(--danger)",
                    backgroundColor: "var(--danger-hover-bg)",
                    color: "var(--text-primary)",
                  }}
                >
                  <span>{updaterStatus.error || "Could not check for updates."}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {onCheckForUpdates && (
                      <button
                        type="button"
                        onClick={() => void onCheckForUpdates()}
                        className="ui-press min-h-[36px] cursor-pointer rounded-md border px-3 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{
                          borderColor: "var(--border-control)",
                          backgroundColor: "var(--bg-canvas)",
                        }}
                      >
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void openExternalUrl(APP_RELEASES_URL)}
                      className="ui-press min-h-[36px] cursor-pointer rounded-md border px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{
                        borderColor: "var(--border-control)",
                        backgroundColor: "var(--bg-canvas)",
                      }}
                    >
                      Download Manually
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
