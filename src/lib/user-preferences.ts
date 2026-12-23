"use client";

import type {
  EditorFontFamily,
  EditorPaperStyle,
  EditorWidthMode,
  SortMode,
} from "@/types/notes";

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
  aiGeminiKey: string;

  // Writing & Workspace defaults
  editorFont: EditorFontFamily;
  editorWidth: EditorWidthMode;
  editorPaper: EditorPaperStyle;
  editorZoom: number;
  sortMode: SortMode;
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
  aiGeminiKey: "",
  editorFont: "sans",
  editorWidth: "normal",
  editorPaper: "plain",
  editorZoom: 100,
  sortMode: "name",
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

function clampZoomPercent(val: unknown): number {
  const num = typeof val === "number" ? val : Number.parseFloat(String(val));
  if (!Number.isFinite(num)) return DEFAULT_DESKTOP_PREFS.editorZoom;
  // Legacy zoom storage may store scale factor (e.g. 1.1) instead of percent (110)
  const pct = num > 0 && num <= 3 ? Math.round(num * 100) : Math.round(num);
  return Math.min(130, Math.max(85, pct));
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
    const parsed = JSON.parse(raw) as Partial<DesktopUserPreferences>;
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
      aiGeminiKey:
        typeof parsed.aiGeminiKey === "string"
          ? parsed.aiGeminiKey.trim()
          : DEFAULT_DESKTOP_PREFS.aiGeminiKey,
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
    };
  } catch {
    return {
      ...DEFAULT_DESKTOP_PREFS,
      ...legacy,
    };
  }
}

export function saveDesktopPrefs(
  patch: Partial<DesktopUserPreferences>
): DesktopUserPreferences {
  const current = loadDesktopPrefs();
  const next: DesktopUserPreferences = {
    ...current,
    ...patch,
    editorZoom:
      patch.editorZoom !== undefined
        ? clampZoomPercent(patch.editorZoom)
        : current.editorZoom,
  };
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
    window.dispatchEvent(new CustomEvent(PREFS_CHANGED_EVENT, { detail: next }));
  } catch {
    // Ignore storage write errors
  }
  return next;
}

export function resetDesktopPrefs(): DesktopUserPreferences {
  const next = { ...DEFAULT_DESKTOP_PREFS };
  if (typeof window === "undefined") return next;
  try {
    window.localStorage.setItem(DESKTOP_PREFS_STORAGE_KEY, JSON.stringify(next));
    window.localStorage.setItem(FONT_STORAGE_KEY, next.editorFont);
    window.localStorage.setItem(WIDTH_STORAGE_KEY, next.editorWidth);
    window.localStorage.setItem(PAPER_STORAGE_KEY, next.editorPaper);
    window.localStorage.setItem(ZOOM_STORAGE_KEY, "1");
    window.localStorage.setItem(SORT_STORAGE_KEY, next.sortMode);
    window.dispatchEvent(new CustomEvent(PREFS_CHANGED_EVENT, { detail: next }));
  } catch {
    // Ignore storage write errors
  }
  return next;
}
