"use client";

import type {
  EditorFontFamily,
  EditorPaperStyle,
  EditorWidthMode,
  LayoutMode,
  SortMode,
  ThemeId,
} from "@/types/notes";
import type { AmbientSoundId } from "@/lib/ambient-audio";

export const DESKTOP_PREFS_STORAGE_KEY = "puggynote.desktopPrefs.v1";
export const PREFS_CHANGED_EVENT = "puggynote-prefs-changed";

const FONT_STORAGE_KEY = "personal-notes-editor-font";
const WIDTH_STORAGE_KEY = "personal-notes-editor-width";
const PAPER_STORAGE_KEY = "personal-notes-editor-paper";
const ZOOM_STORAGE_KEY = "personal-notes-editor-zoom";
const SORT_STORAGE_KEY = "notes-sort";

export type AiProviderId = "ollama" | "openai-local" | "gemini";

export interface DesktopUserPreferences {
  // Quick Access visibility toggles
  showFocusTimer: boolean;
  showPugMeadow: boolean;
  showOutlineBtn: boolean;
  showFlashcardsBtn: boolean;
  showSplitNoteBtn: boolean;
  showWordCountBar: boolean;

  // Smart Writing & Paste
  smartTypography: boolean;
  smartMarkdownPaste: boolean;

  // Local / Optional AI Study Assistant
  aiEnabled: boolean;
  aiProvider: AiProviderId;
  aiBaseUrl: string;
  aiModel: string;

  // Writing & Workspace defaults
  editorFont: EditorFontFamily;
  editorWidth: EditorWidthMode;
  editorPaper: EditorPaperStyle;
  editorZoom: number;
  sortMode: SortMode;
  theme?: ThemeId;
  layoutMode?: LayoutMode;
  sidebarCollapsed?: boolean;
  sidebarTagsExpanded?: boolean;
  sidebarTagSort?: "count" | "name";
  timerFocusMinutes?: number;
  timerBreakMinutes?: number;
  timerSoundEnabled?: boolean;
  timerAmbientSound?: AmbientSoundId;
  timerAmbientVolume?: number;

  // App updater preferences
  autoCheckUpdates?: boolean;
  skippedUpdateVersion?: string | null;
  lastUpdateCheckAt?: number;
}

export const DEFAULT_DESKTOP_PREFS: DesktopUserPreferences = {
  showFocusTimer: true,
  showPugMeadow: true,
  showOutlineBtn: true,
  showFlashcardsBtn: true,
  showSplitNoteBtn: true,
  showWordCountBar: true,
  smartTypography: true,
  smartMarkdownPaste: true,
  aiEnabled: true,
  aiProvider: "ollama",
  aiBaseUrl: "http://127.0.0.1:11434",
  aiModel: "",
  editorFont: "sans",
  editorWidth: "normal",
  editorPaper: "plain",
  editorZoom: 100,
  sortMode: "name",
  autoCheckUpdates: true,
  skippedUpdateVersion: null,
  lastUpdateCheckAt: 0,
  sidebarTagsExpanded: true,
  sidebarTagSort: "count",
};

function isValidAiProvider(val: unknown): val is AiProviderId {
  return val === "ollama" || val === "openai-local" || val === "gemini";
}

function isValidFont(val: unknown): val is EditorFontFamily {
  return val === "sans" || val === "serif" || val === "mono";
}

function isValidWidth(val: unknown): val is EditorWidthMode {
  return val === "page" || val === "normal" || val === "wide";
}

function isValidPaper(val: unknown): val is EditorPaperStyle {
  return val === "plain" || val === "ruled";
}

function isValidSort(val: unknown): val is SortMode {
  return val === "name" || val === "updated";
}

function isValidThemeId(val: unknown): val is ThemeId {
  return val === "light" || val === "sepia" || val === "slate" || val === "dark";
}

function isValidLayoutMode(val: unknown): val is LayoutMode {
  return val === "grid" || val === "list";
}

function isValidAmbientSound(val: unknown): val is AmbientSoundId {
  return val === "off" || val === "rain" || val === "hum";
}

function clampZoomPercent(val: unknown): number {
  const num = typeof val === "number" ? val : Number.parseFloat(String(val));
  if (!Number.isFinite(num)) return DEFAULT_DESKTOP_PREFS.editorZoom;
  // Legacy zoom storage may store scale factor (e.g. 1.1) instead of percent (110)
  const pct = num > 0 && num <= 3 ? Math.round(num * 100) : Math.round(num);
  return Math.min(220, Math.max(60, pct));
}

function readLegacyOverrides(): Partial<DesktopUserPreferences> {
  if (typeof window === "undefined") return {};
  const overrides: Partial<DesktopUserPreferences> = {};
  try {
    const f = window.localStorage.getItem(FONT_STORAGE_KEY);
    if (isValidFont(f)) overrides.editorFont = f;
    const w = window.localStorage.getItem(WIDTH_STORAGE_KEY);
    if (isValidWidth(w)) overrides.editorWidth = w;
    const p = window.localStorage.getItem(PAPER_STORAGE_KEY);
    if (isValidPaper(p)) overrides.editorPaper = p;
    const z = window.localStorage.getItem(ZOOM_STORAGE_KEY);
    if (z !== null) overrides.editorZoom = clampZoomPercent(z);
    const s = window.localStorage.getItem(SORT_STORAGE_KEY);
    if (isValidSort(s)) overrides.sortMode = s;
  } catch {
    // Ignore storage read errors
  }
  return overrides;
}

function normalizePrefsObject(
  parsed: Partial<Record<string, unknown>>,
  legacy: Partial<DesktopUserPreferences> = {}
): DesktopUserPreferences {
  return {
    showFocusTimer:
      typeof parsed.showFocusTimer === "boolean"
        ? parsed.showFocusTimer
        : DEFAULT_DESKTOP_PREFS.showFocusTimer,
    showPugMeadow:
      typeof parsed.showPugMeadow === "boolean"
        ? parsed.showPugMeadow
        : DEFAULT_DESKTOP_PREFS.showPugMeadow,
    showOutlineBtn:
      typeof parsed.showOutlineBtn === "boolean"
        ? parsed.showOutlineBtn
        : DEFAULT_DESKTOP_PREFS.showOutlineBtn,
    showFlashcardsBtn:
      typeof parsed.showFlashcardsBtn === "boolean"
        ? parsed.showFlashcardsBtn
        : DEFAULT_DESKTOP_PREFS.showFlashcardsBtn,
    showSplitNoteBtn:
      typeof parsed.showSplitNoteBtn === "boolean"
        ? parsed.showSplitNoteBtn
        : DEFAULT_DESKTOP_PREFS.showSplitNoteBtn,
    showWordCountBar:
      typeof parsed.showWordCountBar === "boolean"
        ? parsed.showWordCountBar
        : DEFAULT_DESKTOP_PREFS.showWordCountBar,
    smartTypography:
      typeof parsed.smartTypography === "boolean"
        ? parsed.smartTypography
        : DEFAULT_DESKTOP_PREFS.smartTypography,
    smartMarkdownPaste:
      typeof parsed.smartMarkdownPaste === "boolean"
        ? parsed.smartMarkdownPaste
        : DEFAULT_DESKTOP_PREFS.smartMarkdownPaste,
    aiEnabled:
      typeof parsed.aiEnabled === "boolean"
        ? parsed.aiEnabled
        : DEFAULT_DESKTOP_PREFS.aiEnabled,
    aiProvider: isValidAiProvider(parsed.aiProvider)
      ? parsed.aiProvider
      : DEFAULT_DESKTOP_PREFS.aiProvider,
    aiBaseUrl:
      typeof parsed.aiBaseUrl === "string" && parsed.aiBaseUrl.trim()
        ? parsed.aiBaseUrl.trim()
        : DEFAULT_DESKTOP_PREFS.aiBaseUrl,
    aiModel:
      typeof parsed.aiModel === "string"
        ? parsed.aiModel.trim()
        : DEFAULT_DESKTOP_PREFS.aiModel,
    editorFont:
      legacy.editorFont ??
      (isValidFont(parsed.editorFont)
        ? parsed.editorFont
        : DEFAULT_DESKTOP_PREFS.editorFont),
    editorWidth:
      legacy.editorWidth ??
      (isValidWidth(parsed.editorWidth)
        ? parsed.editorWidth
        : DEFAULT_DESKTOP_PREFS.editorWidth),
    editorPaper:
      legacy.editorPaper ??
      (isValidPaper(parsed.editorPaper)
        ? parsed.editorPaper
        : DEFAULT_DESKTOP_PREFS.editorPaper),
    editorZoom:
      legacy.editorZoom ??
      (parsed.editorZoom !== undefined
        ? clampZoomPercent(parsed.editorZoom)
        : DEFAULT_DESKTOP_PREFS.editorZoom),
    sortMode:
      legacy.sortMode ??
      (isValidSort(parsed.sortMode)
        ? parsed.sortMode
        : DEFAULT_DESKTOP_PREFS.sortMode),
    theme: isValidThemeId(parsed.theme) ? parsed.theme : undefined,
    layoutMode: isValidLayoutMode(parsed.layoutMode) ? parsed.layoutMode : undefined,
    sidebarCollapsed:
      typeof parsed.sidebarCollapsed === "boolean"
        ? parsed.sidebarCollapsed
        : undefined,
    timerFocusMinutes:
      typeof parsed.timerFocusMinutes === "number" && Number.isFinite(parsed.timerFocusMinutes)
        ? Math.min(120, Math.max(1, Math.round(parsed.timerFocusMinutes)))
        : undefined,
    timerBreakMinutes:
      typeof parsed.timerBreakMinutes === "number" && Number.isFinite(parsed.timerBreakMinutes)
        ? Math.min(120, Math.max(1, Math.round(parsed.timerBreakMinutes)))
        : undefined,
    timerSoundEnabled:
      typeof parsed.timerSoundEnabled === "boolean"
        ? parsed.timerSoundEnabled
        : undefined,
    timerAmbientSound: isValidAmbientSound(parsed.timerAmbientSound)
      ? parsed.timerAmbientSound
      : undefined,
    timerAmbientVolume:
      typeof parsed.timerAmbientVolume === "number" && Number.isFinite(parsed.timerAmbientVolume)
        ? Math.min(1, Math.max(0.1, Math.round(parsed.timerAmbientVolume * 20) / 20))
        : undefined,
    autoCheckUpdates:
      typeof parsed.autoCheckUpdates === "boolean"
        ? parsed.autoCheckUpdates
        : DEFAULT_DESKTOP_PREFS.autoCheckUpdates,
    skippedUpdateVersion:
      typeof parsed.skippedUpdateVersion === "string" &&
      parsed.skippedUpdateVersion.trim().length > 0
        ? parsed.skippedUpdateVersion.trim().slice(0, 64)
        : null,
    lastUpdateCheckAt:
      typeof parsed.lastUpdateCheckAt === "number" &&
      Number.isFinite(parsed.lastUpdateCheckAt) &&
      parsed.lastUpdateCheckAt >= 0
        ? Math.floor(parsed.lastUpdateCheckAt)
        : 0,
    sidebarTagsExpanded:
      typeof parsed.sidebarTagsExpanded === "boolean"
        ? parsed.sidebarTagsExpanded
        : DEFAULT_DESKTOP_PREFS.sidebarTagsExpanded,
    sidebarTagSort:
      parsed.sidebarTagSort === "name" || parsed.sidebarTagSort === "count"
        ? parsed.sidebarTagSort
        : DEFAULT_DESKTOP_PREFS.sidebarTagSort,
  };
}

let serverSyncTimer: number | null = null;

function sanitizePrefsForPersistence(
  prefs: DesktopUserPreferences
): DesktopUserPreferences {
  const { ...clean } = prefs as DesktopUserPreferences & { aiGeminiKey?: string };
  delete clean.aiGeminiKey;
  return clean;
}

function writePrefsToLocalStorage(next: DesktopUserPreferences): void {
  const clean = sanitizePrefsForPersistence(next);
  window.localStorage.setItem(DESKTOP_PREFS_STORAGE_KEY, JSON.stringify(clean));
  window.localStorage.setItem(FONT_STORAGE_KEY, clean.editorFont);
  window.localStorage.setItem(WIDTH_STORAGE_KEY, clean.editorWidth);
  window.localStorage.setItem(PAPER_STORAGE_KEY, clean.editorPaper);
  window.localStorage.setItem(
    ZOOM_STORAGE_KEY,
    String(Number((clean.editorZoom / 100).toFixed(2)))
  );
  window.localStorage.setItem(SORT_STORAGE_KEY, clean.sortMode);
}

function scheduleServerPrefsSync(next: DesktopUserPreferences): void {
  if (typeof window === "undefined") return;
  if (serverSyncTimer !== null) {
    window.clearTimeout(serverSyncTimer);
  }
  const payload = sanitizePrefsForPersistence(next);
  serverSyncTimer = window.setTimeout(() => {
    serverSyncTimer = null;
    void fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ desktopPrefs: payload }),
    }).catch(() => {
      // Best-effort persistence sync
    });
  }, 180);
}

export function loadDesktopPrefs(): DesktopUserPreferences {
  if (typeof window === "undefined") return { ...DEFAULT_DESKTOP_PREFS };
  const legacy = readLegacyOverrides();
  try {
    const raw = window.localStorage.getItem(DESKTOP_PREFS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_DESKTOP_PREFS,
        ...legacy,
      };
    }
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    return normalizePrefsObject(parsed, legacy);
  } catch {
    return {
      ...DEFAULT_DESKTOP_PREFS,
      ...legacy,
    };
  }
}

export async function hydrateDesktopPrefsFromServer(): Promise<DesktopUserPreferences | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch("/api/settings", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      desktopPrefs?: Partial<Record<string, unknown>> | null;
    };
    if (
      !data.desktopPrefs ||
      typeof data.desktopPrefs !== "object" ||
      Array.isArray(data.desktopPrefs)
    ) {
      return null;
    }
    const normalized = normalizePrefsObject(data.desktopPrefs);
    writePrefsToLocalStorage(normalized);
    window.dispatchEvent(new CustomEvent(PREFS_CHANGED_EVENT, { detail: normalized }));
    return normalized;
  } catch {
    return null;
  }
}

export async function migrateLegacyLocalStorageGeminiKey(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(DESKTOP_PREFS_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const legacyKey =
      typeof parsed.aiGeminiKey === "string" ? parsed.aiGeminiKey.trim() : "";
    if (!("aiGeminiKey" in parsed)) return false;

    let migrated = false;
    if (legacyKey) {
      const res = await fetch("/api/ai/secret", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ geminiKey: legacyKey }),
      });
      if (!res.ok) return false;
      migrated = true;
    }

    delete parsed.aiGeminiKey;
    window.localStorage.setItem(DESKTOP_PREFS_STORAGE_KEY, JSON.stringify(parsed));
    return migrated;
  } catch {
    return false;
  }
}

export function saveDesktopPrefs(
  patch: Partial<DesktopUserPreferences>
): DesktopUserPreferences {
  const current = loadDesktopPrefs();
  const next = sanitizePrefsForPersistence({
    ...current,
    ...patch,
    editorZoom:
      patch.editorZoom !== undefined
        ? clampZoomPercent(patch.editorZoom)
        : current.editorZoom,
  });
  if (typeof window === "undefined") return next;
  try {
    window.localStorage.setItem(DESKTOP_PREFS_STORAGE_KEY, JSON.stringify(next));
    if (patch.editorFont !== undefined) {
      window.localStorage.setItem(FONT_STORAGE_KEY, next.editorFont);
    }
    if (patch.editorWidth !== undefined) {
      window.localStorage.setItem(WIDTH_STORAGE_KEY, next.editorWidth);
    }
    if (patch.editorPaper !== undefined) {
      window.localStorage.setItem(PAPER_STORAGE_KEY, next.editorPaper);
    }
    if (patch.editorZoom !== undefined) {
      window.localStorage.setItem(
        ZOOM_STORAGE_KEY,
        String(Number((next.editorZoom / 100).toFixed(2)))
      );
    }
    if (patch.sortMode !== undefined) {
      window.localStorage.setItem(SORT_STORAGE_KEY, next.sortMode);
    }
    scheduleServerPrefsSync(next);
    window.dispatchEvent(new CustomEvent(PREFS_CHANGED_EVENT, { detail: next }));
  } catch {
    // Ignore storage write errors
  }
  return next;
}

export function resetDesktopPrefs(): DesktopUserPreferences {
  const next = sanitizePrefsForPersistence({ ...DEFAULT_DESKTOP_PREFS });
  if (typeof window === "undefined") return next;
  try {
    writePrefsToLocalStorage(next);
    scheduleServerPrefsSync(next);
    window.dispatchEvent(new CustomEvent(PREFS_CHANGED_EVENT, { detail: next }));
  } catch {
    // Ignore storage write errors
  }
  return next;
}
