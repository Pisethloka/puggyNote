"use client";

import type {
  PenBrushStyle,
  PenPageOrientation,
  PenScrollDirection,
  SketchColorValue,
  SketchLineStyle,
  SketchPaperBg,
  SketchStickyColor,
} from "@/lib/sketch";

export type TextAlignPref = "left" | "center" | "right";
export type NoteStyleScopePref = "page" | "all";
export type LastToolPref = "pen" | "hl" | "text";
export type EraserModePref = "area" | "stroke";

export interface MobileUserPrefs {
  // Note style defaults (inherited by every new note and pre-selected in Note Style)
  defaultPaperBg: SketchPaperBg;
  defaultPaperColor: string | null;
  defaultOrientation: PenPageOrientation;
  defaultInvertPdfDark: boolean;
  defaultScrollDirection: PenScrollDirection;
  defaultNoteStyleScope: NoteStyleScopePref;

  // Tool and writing defaults (remembered across notes and restarts)
  lastTool: LastToolPref;
  penBrush: PenBrushStyle;
  penLineStyle: SketchLineStyle;
  penColor: SketchColorValue;
  hlColor: SketchColorValue;
  penSize: number;
  hlSize: number;
  eraserMode: EraserModePref;
  eraserSize: number;
  shapeAssistEnabled: boolean;
  defaultStickyColor: SketchStickyColor;
  textFontSize: number;
  textColor: SketchColorValue;
  textBold: boolean;
  textItalic: boolean;
  textUnderline: boolean;
  textAlign: TextAlignPref;

  // Quick Access toolbar and Home screen toggles
  showFocusBtn: boolean;
  showFloatBtn: boolean;
  showStraightenBtn: boolean;
  showHandBtn: boolean;
  showQuickColors: boolean;
  showFavoritePensBar: boolean;
  showCompanionOnHome: boolean;

  // Stylus behavior (synced with PenNoteEditor legacy keys)
  holdToStraighten: boolean;
  penOnly: boolean;
  penDoubleTapEnabled: boolean;

  // App updater preferences
  autoCheckUpdates: boolean;
  skippedUpdateVersion: string | null;
  lastUpdateCheckAt: number;
}

export const MOBILE_PREFS_STORAGE_KEY = "puggynote.mobilePrefs.v1";
export const PINNED_FAV_BAR_SYNC_KEY = "puggynote.pinFavoriteBar.v1";
export const HOLD_STRAIGHTEN_SYNC_KEY = "puggynote.holdStraighten.v1";
export const PEN_ONLY_SYNC_KEY = "puggynote.penOnly";
export const PEN_DOUBLE_TAP_SYNC_KEY = "puggynote.penDoubleTapPan";
export const COMPANION_COLLAPSED_SYNC_KEY = "puggy-companion-collapsed";
export const SORT_MODE_STORAGE_KEY = "notes-sort";
export const PREFS_CHANGED_EVENT = "puggynote-prefs-changed";

export const DEFAULT_MOBILE_PREFS: MobileUserPrefs = {
  defaultPaperBg: "ruled",
  defaultPaperColor: null,
  defaultOrientation: "portrait",
  defaultInvertPdfDark: false,
  defaultScrollDirection: "vertical",
  defaultNoteStyleScope: "page",

  lastTool: "pen",
  penBrush: "ballpoint",
  penLineStyle: "solid",
  penColor: "ink",
  hlColor: "#facc15",
  penSize: 2.4,
  hlSize: 18,
  eraserMode: "area",
  eraserSize: 22,
  shapeAssistEnabled: false,
  defaultStickyColor: "butter",
  textFontSize: 22,
  textColor: "ink",
  textBold: false,
  textItalic: false,
  textUnderline: false,
  textAlign: "left",

  showFocusBtn: true,
  showFloatBtn: true,
  showStraightenBtn: true,
  showHandBtn: true,
  showQuickColors: true,
  showFavoritePensBar: false,
  showCompanionOnHome: true,

  holdToStraighten: true,
  penOnly: false,
  penDoubleTapEnabled: true,

  autoCheckUpdates: true,
  skippedUpdateVersion: null,
  lastUpdateCheckAt: 0,
};

function sanitizeColor(raw: unknown, fallback: SketchColorValue): SketchColorValue {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase() as `#${string}`;
  if (
    trimmed === "ink" ||
    trimmed === "burgundy" ||
    trimmed === "blue" ||
    trimmed === "green" ||
    trimmed === "amber" ||
    trimmed === "plum"
  ) {
    return trimmed;
  }
  return fallback;
}

function sanitizeNumber(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, raw));
}

export function loadMobilePrefs(): MobileUserPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_MOBILE_PREFS };
  let parsed: Partial<MobileUserPrefs> = {};
  try {
    const raw = window.localStorage.getItem(MOBILE_PREFS_STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && typeof data === "object") {
        parsed = data as Partial<MobileUserPrefs>;
      }
    }
  } catch {
    parsed = {};
  }

  // Respect legacy keys if mobilePrefs doesn't have an explicit override yet
  let favBarFallback = DEFAULT_MOBILE_PREFS.showFavoritePensBar;
  try {
    const rawFav = window.localStorage.getItem(PINNED_FAV_BAR_SYNC_KEY);
    if (rawFav === "1") favBarFallback = true;
    else if (rawFav === "0") favBarFallback = false;
  } catch {
    // Ignore
  }

  let companionFallback = DEFAULT_MOBILE_PREFS.showCompanionOnHome;
  try {
    const rawComp = window.localStorage.getItem(COMPANION_COLLAPSED_SYNC_KEY);
    if (rawComp === "1") companionFallback = false;
    else if (rawComp === "0") companionFallback = true;
  } catch {
    // Ignore
  }

  let holdStraightenFallback = DEFAULT_MOBILE_PREFS.holdToStraighten;
  let penOnlyFallback = DEFAULT_MOBILE_PREFS.penOnly;
  let doubleTapFallback = DEFAULT_MOBILE_PREFS.penDoubleTapEnabled;
  try {
    const rawHold = window.localStorage.getItem(HOLD_STRAIGHTEN_SYNC_KEY);
    if (rawHold === "0") holdStraightenFallback = false;
    else if (rawHold === "1") holdStraightenFallback = true;
    const rawPenOnly = window.localStorage.getItem(PEN_ONLY_SYNC_KEY);
    if (rawPenOnly === "1") penOnlyFallback = true;
    else if (rawPenOnly === "0") penOnlyFallback = false;
    const rawDt = window.localStorage.getItem(PEN_DOUBLE_TAP_SYNC_KEY);
    if (rawDt === "0") doubleTapFallback = false;
    else if (rawDt === "1") doubleTapFallback = true;
  } catch {
    // Ignore
  }

  const validBgs: SketchPaperBg[] = [
    "plain",
    "ruled",
    "ruled-narrow",
    "grid",
    "grid-small",
    "cornell",
    "music",
  ];
  const validStickies: SketchStickyColor[] = [
    "butter",
    "blush",
    "mint",
    "sky",
    "lavender",
  ];
  const validBrushes: PenBrushStyle[] = [
    "ballpoint",
    "fountain",
    "pencil",
    "brush",
  ];
  const validLineStyles: SketchLineStyle[] = ["solid", "dashed", "dotted"];

  return {
    defaultPaperBg: validBgs.includes(parsed.defaultPaperBg as SketchPaperBg)
      ? (parsed.defaultPaperBg as SketchPaperBg)
      : DEFAULT_MOBILE_PREFS.defaultPaperBg,
    defaultPaperColor:
      parsed.defaultPaperColor === null
        ? null
        : typeof parsed.defaultPaperColor === "string" &&
            /^#[0-9a-f]{6}$/i.test(parsed.defaultPaperColor)
          ? parsed.defaultPaperColor.toLowerCase()
          : DEFAULT_MOBILE_PREFS.defaultPaperColor,
    defaultOrientation:
      parsed.defaultOrientation === "landscape" ? "landscape" : "portrait",
    defaultInvertPdfDark: Boolean(parsed.defaultInvertPdfDark),
    defaultScrollDirection:
      parsed.defaultScrollDirection === "horizontal" ||
      parsed.defaultScrollDirection === "book"
        ? parsed.defaultScrollDirection
        : "vertical",
    defaultNoteStyleScope:
      parsed.defaultNoteStyleScope === "all" ? "all" : "page",

    lastTool:
      parsed.lastTool === "hl" || parsed.lastTool === "text"
        ? parsed.lastTool
        : "pen",
    penBrush: validBrushes.includes(parsed.penBrush as PenBrushStyle)
      ? (parsed.penBrush as PenBrushStyle)
      : DEFAULT_MOBILE_PREFS.penBrush,
    penLineStyle: validLineStyles.includes(parsed.penLineStyle as SketchLineStyle)
      ? (parsed.penLineStyle as SketchLineStyle)
      : DEFAULT_MOBILE_PREFS.penLineStyle,
    penColor: sanitizeColor(parsed.penColor, DEFAULT_MOBILE_PREFS.penColor),
    hlColor: sanitizeColor(parsed.hlColor, DEFAULT_MOBILE_PREFS.hlColor),
    penSize: sanitizeNumber(parsed.penSize, 0.8, 18, DEFAULT_MOBILE_PREFS.penSize),
    hlSize: sanitizeNumber(parsed.hlSize, 8, 42, DEFAULT_MOBILE_PREFS.hlSize),
    eraserMode: parsed.eraserMode === "stroke" ? "stroke" : "area",
    eraserSize: sanitizeNumber(parsed.eraserSize, 8, 60, DEFAULT_MOBILE_PREFS.eraserSize),
    shapeAssistEnabled: Boolean(parsed.shapeAssistEnabled),
    defaultStickyColor: validStickies.includes(parsed.defaultStickyColor as SketchStickyColor)
      ? (parsed.defaultStickyColor as SketchStickyColor)
      : DEFAULT_MOBILE_PREFS.defaultStickyColor,
    textFontSize: sanitizeNumber(parsed.textFontSize, 14, 48, DEFAULT_MOBILE_PREFS.textFontSize),
    textColor: sanitizeColor(parsed.textColor, DEFAULT_MOBILE_PREFS.textColor),
    textBold: Boolean(parsed.textBold),
    textItalic: Boolean(parsed.textItalic),
    textUnderline: Boolean(parsed.textUnderline),
    textAlign:
      parsed.textAlign === "center" || parsed.textAlign === "right"
        ? parsed.textAlign
        : "left",

    showFocusBtn:
      typeof parsed.showFocusBtn === "boolean"
        ? parsed.showFocusBtn
        : DEFAULT_MOBILE_PREFS.showFocusBtn,
    showFloatBtn:
      typeof parsed.showFloatBtn === "boolean"
        ? parsed.showFloatBtn
        : DEFAULT_MOBILE_PREFS.showFloatBtn,
    showStraightenBtn:
      typeof parsed.showStraightenBtn === "boolean"
        ? parsed.showStraightenBtn
        : DEFAULT_MOBILE_PREFS.showStraightenBtn,
    showHandBtn:
      typeof parsed.showHandBtn === "boolean"
        ? parsed.showHandBtn
        : DEFAULT_MOBILE_PREFS.showHandBtn,
    showQuickColors:
      typeof parsed.showQuickColors === "boolean"
        ? parsed.showQuickColors
        : DEFAULT_MOBILE_PREFS.showQuickColors,
    showFavoritePensBar:
      typeof parsed.showFavoritePensBar === "boolean"
        ? parsed.showFavoritePensBar
        : favBarFallback,
    showCompanionOnHome:
      typeof parsed.showCompanionOnHome === "boolean"
        ? parsed.showCompanionOnHome
        : companionFallback,

    holdToStraighten:
      typeof parsed.holdToStraighten === "boolean"
        ? parsed.holdToStraighten
        : holdStraightenFallback,
    penOnly:
      typeof parsed.penOnly === "boolean" ? parsed.penOnly : penOnlyFallback,
    penDoubleTapEnabled:
      typeof parsed.penDoubleTapEnabled === "boolean"
        ? parsed.penDoubleTapEnabled
        : doubleTapFallback,

    autoCheckUpdates:
      typeof parsed.autoCheckUpdates === "boolean"
        ? parsed.autoCheckUpdates
        : DEFAULT_MOBILE_PREFS.autoCheckUpdates,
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
  };
}

export function saveMobilePrefs(patch: Partial<MobileUserPrefs>): MobileUserPrefs {
  const next: MobileUserPrefs = { ...loadMobilePrefs(), ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MOBILE_PREFS_STORAGE_KEY, JSON.stringify(next));
      if (patch.showFavoritePensBar !== undefined) {
        window.localStorage.setItem(
          PINNED_FAV_BAR_SYNC_KEY,
          next.showFavoritePensBar ? "1" : "0"
        );
      }
      if (patch.showCompanionOnHome !== undefined) {
        window.localStorage.setItem(
          COMPANION_COLLAPSED_SYNC_KEY,
          next.showCompanionOnHome ? "0" : "1"
        );
        window.dispatchEvent(new Event("puggy-companion-collapse-change"));
      }
      if (patch.holdToStraighten !== undefined) {
        window.localStorage.setItem(
          HOLD_STRAIGHTEN_SYNC_KEY,
          next.holdToStraighten ? "1" : "0"
        );
      }
      if (patch.penOnly !== undefined) {
        window.localStorage.setItem(PEN_ONLY_SYNC_KEY, next.penOnly ? "1" : "0");
      }
      if (patch.penDoubleTapEnabled !== undefined) {
        window.localStorage.setItem(
          PEN_DOUBLE_TAP_SYNC_KEY,
          next.penDoubleTapEnabled ? "1" : "0"
        );
      }
    } catch {
      // Ignore storage quota issues
    }
    window.dispatchEvent(new Event(PREFS_CHANGED_EVENT));
  }
  return next;
}

export function resetMobilePrefs(): MobileUserPrefs {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        MOBILE_PREFS_STORAGE_KEY,
        JSON.stringify(DEFAULT_MOBILE_PREFS)
      );
      window.localStorage.setItem(PINNED_FAV_BAR_SYNC_KEY, "0");
      window.localStorage.setItem(COMPANION_COLLAPSED_SYNC_KEY, "0");
      window.localStorage.setItem(HOLD_STRAIGHTEN_SYNC_KEY, "1");
      window.localStorage.setItem(PEN_ONLY_SYNC_KEY, "0");
      window.localStorage.setItem(PEN_DOUBLE_TAP_SYNC_KEY, "1");
    } catch {
      // Ignore
    }
    window.dispatchEvent(new Event(PREFS_CHANGED_EVENT));
  }
  return { ...DEFAULT_MOBILE_PREFS };
}

export function getSimpleColorName(value: string): string {
  const lower = value.trim().toLowerCase();
  const namedMap: Record<string, string> = {
    ink: "Ink",
    burgundy: "Red",
    blue: "Blue",
    green: "Green",
    amber: "Amber",
    plum: "Plum",
    "#ffffff": "White",
    "#fff": "White",
    "#f2f0ed": "White",
    "#1c1b1a": "Black",
    "#111111": "Black",
    "#000000": "Black",
    "#0f172a": "Charcoal",
    "#1e293b": "Slate",
    "#e03e3e": "Red",
    "#dc2626": "Red",
    "#2f6b9e": "Blue",
    "#2563eb": "Blue",
    "#3b82f6": "Blue",
    "#2f8f2f": "Green",
    "#16a34a": "Green",
    "#22c55e": "Green",
    "#f59e0b": "Amber",
    "#d97706": "Amber",
    "#facc15": "Yellow",
    "#fde047": "Yellow",
    "#f472b6": "Pink",
    "#ec4899": "Pink",
    "#6e4d94": "Purple",
    "#a855f7": "Purple",
    "#38bdf8": "Sky",
    "#fb923c": "Orange",
    "#86efac": "Mint",
  };
  if (namedMap[lower]) return namedMap[lower];
  if (!/^#[0-9a-f]{6}$/.test(lower)) return "Color";
  const r = parseInt(lower.slice(1, 3), 16) / 255;
  const g = parseInt(lower.slice(3, 5), 16) / 255;
  const b = parseInt(lower.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 0.1) {
    if (l > 0.88) return "White";
    if (l < 0.16) return "Black";
    return "Gray";
  }
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 18 || h >= 342) return "Red";
  if (h < 45) return "Orange";
  if (h < 72) return "Yellow";
  if (h < 165) return "Green";
  if (h < 200) return "Teal";
  if (h < 255) return "Blue";
  if (h < 295) return "Purple";
  return "Pink";
}
