"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AttachmentItem, FolderItem, NoteItem, ThemeId } from "@/types/notes";
import {
  DEFAULT_FAVORITE_SLOTS,
  PEN_NOTE_DEFAULT_HEIGHT,
  PEN_NOTE_DEFAULT_WIDTH,
  PEN_NOTE_LANDSCAPE_HEIGHT,
  PEN_NOTE_LANDSCAPE_WIDTH,
  PEN_NOTE_STEP_HEIGHT,
  SKETCH_COLORS,
  SKETCH_MAX_HEIGHT,
  createEmptyPenPage,
  drawPaperTemplate,
  drawSketchTextItem,
  eraseStrokeArea,
  estimateSketchTextHeight,
  extractPenNotePlainText,
  getPaperLineColors,
  getSelectionBounds,
  hitTestStroke,
  isHexColor,
  parsePenNoteContent,
  renderStrokeToCanvas,
  resolveSketchColor,
  rotateStroke,
  sanitizeSketchColor,
  scaleStroke,
  serializePenNoteContent,
  strokeIntersectsLasso,
  translateStroke,
  wrapSketchTextLines,
  type PenBrushStyle,
  type PenNoteDocument,
  type PenPageOrientation,
  type PenScrollDirection,
  type SketchAudioMemo,
  type SketchBrush,
  type SketchColorId,
  type SketchColorValue,
  type SketchFavoriteSlot,
  type SketchImageItem,
  type SketchLineStyle,
  type SketchPage,
  type SketchPaperBg,
  type SketchStickyNote,
  type SketchStroke,
  type SketchTextItem,
} from "@/lib/sketch";
import {
  exportPageToPngBlob,
  exportPenNoteToPdfBlob,
  shareOrDownloadExportBlob,
} from "@/lib/pen-export";
import {
  BUILT_IN_STICKERS,
  clearLassoClipboard,
  deleteCustomSticker,
  loadLassoClipboard,
  loadSavedStickers,
  saveCustomSticker,
  saveLassoClipboard,
  type SavedSticker,
} from "@/lib/stickers";
import { detectAndSnapShape, type DetectedShapeKind } from "@/lib/shape-assist";
import { renderPdfToSlidePngs } from "@/lib/pdf-slides";
import { spawnClickRipple } from "@/lib/motion";
import {
  PREFS_CHANGED_EVENT,
  getSimpleColorName,
  loadMobilePrefs,
  saveMobilePrefs,
  type MobileUserPrefs,
} from "@/lib/user-preferences";
import { PenPageDrawer } from "@/components/PenPageDrawer";
import { PenVoiceBar } from "@/components/PenVoiceBar";
import {
  PenColorPickerPopover,
  loadRecentColors,
  recordRecentInkColor,
} from "@/components/PenColorPickerPopover";
import { PenNoteStyleModal, type NoteStyleScope } from "@/components/PenNoteStyleModal";
import {
  PenRulerOverlay,
  RULER_THICKNESS_PX,
  snapPointToRulerEdge,
  type RulerState,
} from "@/components/PenRulerOverlay";
import { PenStickyNotesLayer } from "@/components/PenStickyNotesLayer";
import { FloatingReferenceWindow } from "@/components/FloatingReferenceWindow";
import {
  ArrowLeftGlyph,
  ChevronLeftGlyph,
  ChevronRightGlyph,
  CloseGlyph,
  CopyGlyph,
  EraserGlyph,
  EyeGlyph,
  FloatWindowGlyph,
  FolderMoveGlyph,
  FountainPenGlyph,
  HandPanGlyph,
  HighlightGlyph,
  ImageGlyph,
  LassoGlyph,
  LockGlyph,
  MicGlyph,
  MoreHorizontalGlyph,
  PagesGlyph,
  PalmLockGlyph,
  PencilSketchGlyph,
  PinGlyph,
  PlusGlyph,
  RedoGlyph,
  SearchGlyph,
  StarGlyph,
  StylusPenGlyph,
  TagGlyph,
  TrashGlyph,
  UndoGlyph,
  UnlockGlyph,
} from "@/components/icons/UiGlyphs";

type PenToolMode = "pen" | "hl" | "text" | "eraser" | "lasso" | "hand";
type EraserMode = "area" | "stroke";
type SaveState = "saved" | "saving" | "unsaved" | "error";
type OpenPopover = null | "pen" | "hl" | "eraser" | "tools";

type UndoEntry =
  | { kind: "page"; pageIndex: number; page: SketchPage }
  | { kind: "pages"; pages: SketchPage[] };

interface PageLayout {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface LassoSelection {
  pageIndex: number;
  indices: number[];
}

interface PenNoteEditorProps {
  note: NoteItem;
  allNotes?: NoteItem[];
  folders: FolderItem[];
  compactFocusMode?: boolean;
  onToggleCompactFocus?: () => void;
  onNoteLockAction: (
    note: NoteItem,
    action: "set" | "unlock" | "lock-now" | "change" | "remove"
  ) => void;
  onBack: () => void;
  onSaveNote: (
    noteId: string,
    updates: {
      title?: string;
      content?: string;
      isFavorite?: boolean;
      isPinned?: boolean;
      tags?: string[];
    }
  ) => Promise<void>;
  onMoveNote: (note: NoteItem) => void;
  onDeleteNote: (note: NoteItem) => void;
  onUploadAttachment?: (
    noteId: string,
    file: File,
    dims?: { width: number | null; height: number | null }
  ) => Promise<AttachmentItem>;
  initialPageIndex?: number;
  initialSearchQuery?: string;
  sidebarToggle?: ReactNode;
  theme?: ThemeId;
  onChangeTheme?: (theme: ThemeId) => void;
}

const PAGE_GAP = 10;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 5;

const SHAPE_TOAST_LABEL: Record<DetectedShapeKind, string> = {
  line: "Straightened line",
  arrow: "Snapped to arrow",
  "right-angle": "Snapped to right angle",
  rectangle: "Snapped to rectangle",
  diamond: "Snapped to diamond",
  triangle: "Snapped to triangle",
  pentagon: "Snapped to pentagon",
  hexagon: "Snapped to hexagon",
  star: "Snapped to star",
  circle: "Snapped to circle",
  ellipse: "Snapped to ellipse",
};

function cssColorToHex(raw: string): `#${string}` {
  const s = raw.trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase() as `#${string}`;
  if (/^#[0-9a-f]{3}$/i.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase() as `#${string}`;
  }
  const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (m) {
    const hexByte = (v: number) =>
      Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
    return `#${hexByte(Number(m[1]))}${hexByte(Number(m[2]))}${hexByte(Number(m[3]))}`;
  }
  return "#1c1b1a";
}

function makeTextBlockId(): string {
  return `txt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function makeStickyId(): string {
  return `stk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function shallowClonePage(pg: SketchPage): SketchPage {
  return {
    ...pg,
    ...(pg.pdfBg ? { pdfBg: { ...pg.pdfBg } } : {}),
    ...(pg.images ? { images: pg.images.map((im) => ({ ...im })) } : {}),
    ...(pg.texts ? { texts: pg.texts.map((tx) => ({ ...tx })) } : {}),
    ...(pg.stickies ? { stickies: pg.stickies.map((sn) => ({ ...sn })) } : {}),
    strokes: [...pg.strokes],
  };
}

function shallowClonePages(pages: SketchPage[]): SketchPage[] {
  return pages.map(shallowClonePage);
}

function clonePages(pages: SketchPage[]): SketchPage[] {
  return pages.map((pg) => ({
    ...pg,
    ...(pg.pdfBg ? { pdfBg: { ...pg.pdfBg } } : {}),
    ...(pg.images && pg.images.length > 0
      ? { images: pg.images.map((im) => ({ ...im })) }
      : {}),
    ...(pg.texts && pg.texts.length > 0
      ? { texts: pg.texts.map((tx) => ({ ...tx })) }
      : {}),
    ...(pg.stickies && pg.stickies.length > 0
      ? { stickies: pg.stickies.map((sn) => ({ ...sn })) }
      : {}),
    strokes: pg.strokes.map((st) => ({
      ...st,
      p: st.p.map(([x, y, pr]) => [x, y, pr]),
    })),
  }));
}

function getBrushColorCss(colorVal: SketchColorValue): string {
  if (isHexColor(colorVal)) return colorVal;
  const found = SKETCH_COLORS.find((c) => c.id === colorVal);
  return found ? `var(${found.cssVar}, ${found.fallback})` : "#1c1b1a";
}

function getBrushFallbackHex(colorVal: SketchColorValue): `#${string}` {
  if (isHexColor(colorVal)) return colorVal;
  const found = SKETCH_COLORS.find((c) => c.id === colorVal);
  return (found?.fallback ?? "#1c1b1a") as `#${string}`;
}

function getPenBrushLabel(brush: SketchBrush): string {
  switch (brush) {
    case "ballpoint":
      return "Ballpoint";
    case "fountain":
      return "Fountain";
    case "pencil":
      return "Pencil";
    case "brush":
      return "Marker";
    case "hl":
      return "Highlighter";
  }
}

interface AndroidPalmBridge {
  getStylusElapsedMs?: () => number;
  isStylusDown?: () => boolean;
  isStylusButtonDown?: () => boolean;
  isPalmActive?: () => boolean;
}

const PEN_FAVORITES_STORAGE_KEY = "puggynote.favoritePens.v1";
const HOLD_STRAIGHTEN_STORAGE_KEY = "puggynote.holdStraighten.v1";
const PINNED_FAV_BAR_KEY = "puggynote.pinFavoriteBar.v1";

function loadFavoritePens(fallback?: SketchFavoriteSlot[]): SketchFavoriteSlot[] {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(PEN_FAVORITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SketchFavoriteSlot[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(0, 5);
      }
    } catch {
      // Ignore
    }
  }
  return (fallback && fallback.length > 0 ? fallback : DEFAULT_FAVORITE_SLOTS).slice(0, 5);
}

function saveFavoritePens(slots: SketchFavoriteSlot[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PEN_FAVORITES_STORAGE_KEY, JSON.stringify(slots.slice(0, 5)));
  } catch {
    // Ignore
  }
}

function readHoldStraightenPref(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(HOLD_STRAIGHTEN_STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

function readPinnedFavBarPref(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PINNED_FAV_BAR_KEY) === "1";
  } catch {
    return false;
  }
}

function getAndroidPalmBridge(): AndroidPalmBridge | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { PuggyAndroid?: AndroidPalmBridge }).PuggyAndroid ?? null;
}

const TOUCH_SCROLL_DEADZONE_PX = 14;
const PINCH_PAN_DEADZONE_PX = 10;
const PINCH_SCALE_DEADZONE_RATIO = 0.05;
const STYLUS_PROTECT_MS = 300;
const MAX_PAGE_BITMAP_CACHE = 4;
const PEN_ONLY_STORAGE_KEY = "puggynote.penOnly";
const PEN_DOUBLE_TAP_KEY = "puggynote.penDoubleTapPan";

function readInitialPenDoubleTapPref(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const saved = window.localStorage.getItem(PEN_DOUBLE_TAP_KEY);
    if (saved === "0") return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

function savePenDoubleTapPref(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PEN_DOUBLE_TAP_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors
  }
}

function readInitialPenOnlyPref(): { value: boolean; explicit: boolean } {
  if (typeof window === "undefined") return { value: false, explicit: false };
  try {
    const saved = window.localStorage.getItem(PEN_ONLY_STORAGE_KEY);
    if (saved === "1") return { value: true, explicit: true };
    if (saved === "0") return { value: false, explicit: true };
  } catch {
    // Ignore storage errors
  }
  return { value: false, explicit: false };
}

function savePenOnlyPref(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PEN_ONLY_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors
  }
}
const GESTURE_ROLLBACK_MS = 450;
const DOUBLE_TAP_MAX_DELAY_MS = 260;
const DOUBLE_TAP_MAX_DIST_PX = 16;
const SINGLE_TAP_MAX_DURATION_MS = 150;
const SINGLE_TAP_MAX_PATH_LEN = 8;
const PEN_QUICK_COLORS_KEY = "puggynote.penQuickColors";
const HL_QUICK_COLORS_KEY = "puggynote.hlQuickColors";
const DEFAULT_PEN_QUICK_COLORS: SketchColorValue[] = [
  "ink",
  "#e03e3e",
  "#2f6b9e",
  "#2f7a53",
  "#b26a1b",
];
const DEFAULT_HL_QUICK_COLORS: SketchColorValue[] = [
  "#facc15",
  "#4ade80",
  "#60a5fa",
  "#f472b6",
  "#c084fc",
];

function loadQuickColors(
  storageKey: string,
  defaults: SketchColorValue[]
): SketchColorValue[] {
  if (typeof window === "undefined") return [...defaults];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [...defaults];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length < 5) return [...defaults];
    return defaults.map((fallback, idx) => sanitizeSketchColor(parsed[idx], fallback));
  } catch {
    return [...defaults];
  }
}

function saveQuickColors(storageKey: string, colors: SketchColorValue[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(colors.slice(0, 5)));
  } catch {
    // Ignore storage quota errors
  }
}

function getMonotonicMs(): number {
  return performance.now();
}

function getEpochMs(): number {
  return Date.now();
}

const SINGLE_TAP_MAX_MOVE_PX = 6;

function getCanvasDpr(cssW?: number, cssH?: number): number {
  if (typeof window === "undefined") return 2;
  let dpr = Math.min(3.5, Math.max(1, window.devicePixelRatio || 2));
  if (cssW && cssH) {
    dpr = Math.min(dpr, 4096 / Math.max(1, cssW), 4096 / Math.max(1, cssH));
  }
  return Math.max(1, dpr);
}

function drawCanvasImageItem(
  targetCtx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  item: SketchImageItem
): void {
  targetCtx.save();
  if (item.r) {
    const deg = ((item.r % 360) + 360) % 360;
    const swapAxes = deg === 90 || deg === 270;
    const drawW = swapAxes ? item.h : item.w;
    const drawH = swapAxes ? item.w : item.h;
    targetCtx.translate(item.x + item.w / 2, item.y + item.h / 2);
    targetCtx.rotate((deg * Math.PI) / 180);
    targetCtx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  } else {
    targetCtx.drawImage(img, item.x, item.y, item.w, item.h);
  }
  targetCtx.restore();
}

export function PenNoteEditor({
  note,
  allNotes = [],
  folders,
  compactFocusMode = false,
  onToggleCompactFocus,
  onNoteLockAction,
  onBack,
  onSaveNote,
  onMoveNote,
  onDeleteNote,
  onUploadAttachment,
  initialPageIndex = 0,
  initialSearchQuery = "",
  sidebarToggle,
  theme,
}: PenNoteEditorProps) {
  const [initialDoc] = useState<PenNoteDocument>(() => parsePenNoteContent(note.content));
  const [userPrefs, setUserPrefs] = useState<MobileUserPrefs>(() => loadMobilePrefs());
  const userPrefsRef = useRef<MobileUserPrefs>(userPrefs);
  const [autoEditStickyId, setAutoEditStickyId] = useState<string | null>(null);
  const textCommitTimerRef = useRef<number | null>(null);

  const [title, setTitle] = useState(note.title);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);

  const [tool, setTool] = useState<PenToolMode>(() => {
    const prefs = loadMobilePrefs();
    return prefs.lastTool === "hl" ? "hl" : prefs.lastTool === "text" ? "text" : "pen";
  });
  const [editingText, setEditingText] = useState<{
    pageIndex: number;
    textId: string;
    item: SketchTextItem;
    isNew: boolean;
  } | null>(null);
  const [keyboardInset, setKeyboardInset] = useState<number>(0);
  const [lastWritingTool, setLastWritingTool] = useState<"pen" | "hl">(() =>
    loadMobilePrefs().lastTool === "hl" ? "hl" : "pen"
  );
  const [penBrush, setPenBrush] = useState<PenBrushStyle>(() => loadMobilePrefs().penBrush);
  const [lineStyle, setLineStyle] = useState<SketchLineStyle>(() => loadMobilePrefs().penLineStyle);
  const [penColor, setPenColor] = useState<SketchColorValue>(() => loadMobilePrefs().penColor);
  const [hlColor, setHlColor] = useState<SketchColorValue>(() => loadMobilePrefs().hlColor);
  const [penSize, setPenSize] = useState<number>(() => loadMobilePrefs().penSize);
  const [hlSize, setHlSize] = useState<number>(() => loadMobilePrefs().hlSize);
  const [eraserMode, setEraserMode] = useState<EraserMode>(() => loadMobilePrefs().eraserMode);
  const [eraserSize, setEraserSize] = useState<number>(() => loadMobilePrefs().eraserSize);
  const [exportingKind, setExportingKind] = useState<null | "pdf" | "png" | "md">(null);
  const [shapeAssistEnabled, setShapeAssistEnabled] = useState<boolean>(
    () => loadMobilePrefs().shapeAssistEnabled
  );
  const [readOnlyMode, setReadOnlyMode] = useState<boolean>(false);
  const [paperBg, setPaperBg] = useState<SketchPaperBg>(initialDoc.bg);
  const [noteCover, setNoteCover] = useState<string | undefined>(initialDoc.cover);
  const [pageOrientation, setPageOrientation] = useState<PenPageOrientation>(
    initialDoc.pageOrientation ??
      ((initialDoc.pages[0]?.w ?? initialDoc.w) >
      (initialDoc.pages[0]?.h ?? initialDoc.h)
        ? "landscape"
        : "portrait")
  );
  const [scrollDirection, setScrollDirection] = useState<PenScrollDirection>(
    initialDoc.scrollDirection ?? loadMobilePrefs().defaultScrollDirection
  );
  const [docPaperColor, setDocPaperColor] = useState<string | undefined>(
    initialDoc.paperColor ?? loadMobilePrefs().defaultPaperColor ?? undefined
  );
  const [invertPdfDark, setInvertPdfDark] = useState<boolean>(
    Boolean(initialDoc.invertPdfDark ?? loadMobilePrefs().defaultInvertPdfDark)
  );
  const [favoritePens, setFavoritePens] = useState<SketchFavoriteSlot[]>(() =>
    loadFavoritePens(initialDoc.favorites)
  );
  const [pinFavBar, setPinFavBar] = useState<boolean>(
    () => loadMobilePrefs().showFavoritePensBar || readPinnedFavBarPref()
  );
  const [holdToStraighten, setHoldToStraighten] = useState<boolean>(() =>
    readHoldStraightenPref()
  );
  const [rulerVisible, setRulerVisible] = useState<boolean>(false);
  const [rulerState, setRulerState] = useState<RulerState>({
    cx: 480,
    cy: 420,
    angleDeg: 0,
    length: 620,
  });
  const [spaceTool, setSpaceTool] = useState<{
    pageIndex: number;
    splitY: number;
  } | null>(null);

  const [pagesState, setPagesState] = useState<SketchPage[]>(initialDoc.pages);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [penQuickColors, setPenQuickColors] = useState<SketchColorValue[]>(() =>
    loadQuickColors(PEN_QUICK_COLORS_KEY, DEFAULT_PEN_QUICK_COLORS)
  );
  const [hlQuickColors, setHlQuickColors] = useState<SketchColorValue[]>(() =>
    loadQuickColors(HL_QUICK_COLORS_KEY, DEFAULT_HL_QUICK_COLORS)
  );
  const [recentColors, setRecentColors] = useState<Array<`#${string}`>>(() =>
    loadRecentColors()
  );
  const [audioMemos, setAudioMemos] = useState<SketchAudioMemo[]>(
    initialDoc.audio ?? []
  );
  const [ocrText] = useState<string>(initialDoc.ocrText ?? "");

  const [penOnly, setPenOnly] = useState<boolean>(() => readInitialPenOnlyPref().value);
  const [penDoubleTapEnabled, setPenDoubleTapEnabled] = useState<boolean>(() =>
    readInitialPenDoubleTapPref()
  );
  const [viewportOrientation, setViewportOrientation] = useState<{
    isPortrait: boolean;
    isNarrow: boolean;
  }>(() => ({
    isPortrait:
      typeof window !== "undefined" ? window.innerHeight > window.innerWidth : false,
    isNarrow: typeof window !== "undefined" ? window.innerWidth < 640 : false,
  }));
  const [clearPageConfirmOpen, setClearPageConfirmOpen] = useState<boolean>(false);
  const [toolbarScrollCue, setToolbarScrollCue] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });
  const [undoCount, setUndoCount] = useState<number>(0);
  const [redoCount, setRedoCount] = useState<number>(0);

  const [zoom, setZoom] = useState<number>(1);
  const [panXState, setPanXState] = useState<number>(0);
  const [scrollY, setScrollY] = useState<number>(0);
  const [isTransformActive, setIsTransformActive] = useState<boolean>(false);
  const [floatingRefOpen, setFloatingRefOpen] = useState<boolean>(false);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({
    w: 760,
    h: 520,
  });

  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [popoverCoords, setPopoverCoords] = useState<{
    top: number;
    left: number;
    maxHeight: number;
  }>({
    top: 108,
    left: 16,
    maxHeight: 460,
  });
  const [colorPickerOpen, setColorPickerOpen] = useState<boolean>(false);
  const [colorPickerKey, setColorPickerKey] = useState<number>(0);
  const [colorPickerInitialHex, setColorPickerInitialHex] = useState<`#${string}`>("#1c1b1a");
  const [colorPickerTargetKind, setColorPickerTargetKind] = useState<"pen" | "hl">("pen");
  const [colorPickerCoords, setColorPickerCoords] = useState<{ top: number; left: number }>({
    top: 108,
    left: 16,
  });
  const [noteStyleModalOpen, setNoteStyleModalOpen] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [stickersModalOpen, setStickersModalOpen] = useState<boolean>(false);
  const [savedStickers, setSavedStickers] = useState<SavedSticker[]>(() =>
    loadSavedStickers()
  );
  const [clipboardHasData, setClipboardHasData] = useState<boolean>(() =>
    Boolean(loadLassoClipboard())
  );
  const [findOpen, setFindOpen] = useState<boolean>(() =>
    Boolean(initialSearchQuery.trim())
  );
  const [findQuery, setFindQuery] = useState<string>(initialSearchQuery);
  const [activeFindIdx, setActiveFindIdx] = useState<number>(0);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const findToggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const stickersModalRef = useRef<HTMLDivElement | null>(null);
  const stickersReturnFocusRef = useRef<HTMLElement | null>(null);
  const findWasOpenRef = useRef<boolean>(false);
  const [eyedropperActive, setEyedropperActive] = useState<boolean>(false);
  const [noteMenuOpen, setNoteMenuOpen] = useState<boolean>(false);
  const [pageDrawerOpen, setPageDrawerOpen] = useState<boolean>(false);
  const [pdfImporting, setPdfImporting] = useState<boolean>(false);
  const [pdfProgressLabel, setPdfProgressLabel] = useState<string>("");

  const [voiceBarVisible, setVoiceBarVisible] = useState<boolean>(
    (initialDoc.audio?.length ?? 0) > 0
  );
  const [activeAudioId, setActiveAudioId] = useState<string | null>(
    initialDoc.audio?.[0]?.id ?? null
  );
  const [seekRequest, setSeekRequest] = useState<{
    memoId: string;
    ms: number;
    seq: number;
  } | null>(null);

  const [selection, setSelection] = useState<LassoSelection | null>(null);
  const [selectedImage, setSelectedImage] = useState<{
    pageIndex: number;
    imageId: string;
  } | null>(null);
  const [isFileDragOver, setIsFileDragOver] = useState<boolean>(false);

  const [tagDraft, setTagDraft] = useState<string>("");
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const scrollThumbRef = useRef<HTMLDivElement>(null);
  const baseCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const liveCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const penBtnRef = useRef<HTMLButtonElement>(null);
  const hlBtnRef = useRef<HTMLButtonElement>(null);
  const eraserBtnRef = useRef<HTMLButtonElement>(null);
  const toolsMoreBtnRef = useRef<HTMLButtonElement>(null);
  const noteMenuRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const sizeTrackRef = useRef<HTMLDivElement>(null);
  const sizeTrackDragRef = useRef<boolean>(false);
  const eraserSizeTrackRef = useRef<HTMLDivElement>(null);
  const eraserSizeDragRef = useRef<boolean>(false);
  const imageFileInputRef = useRef<HTMLInputElement>(null);

  const baseWidth = initialDoc.w ?? PEN_NOTE_DEFAULT_WIDTH;
  const pagesRef = useRef<SketchPage[]>(clonePages(initialDoc.pages));
  const activePageIndexRef = useRef<number>(0);
  const audioMemosRef = useRef<SketchAudioMemo[]>(audioMemos);
  const ocrTextRef = useRef<string>(ocrText);
  const paperBgRef = useRef<SketchPaperBg>(paperBg);
  const noteCoverRef = useRef<string | undefined>(noteCover);
  const penColorRef = useRef<SketchColorValue>(penColor);
  const hlColorRef = useRef<SketchColorValue>(hlColor);
  const pageDrawerOpenRef = useRef<boolean>(pageDrawerOpen);
  const editingQuickSlotRef = useRef<{ kind: "pen" | "hl"; idx: number } | null>(null);
  const lastQuickColorTapRef = useRef<{
    kind: "pen" | "hl";
    idx: number;
    at: number;
    openedAt: number;
  } | null>(null);
  const eyedropperTargetKindRef = useRef<"pen" | "hl">("pen");
  const dirtyDocRef = useRef<boolean>(false);

  const undoStackRef = useRef<UndoEntry[]>([]);
  const redoStackRef = useRef<UndoEntry[]>([]);

  const activeStrokeRef = useRef<{
    pageIndex: number;
    stroke: SketchStroke;
    startedByTouch?: boolean;
    downAt: number;
    downClientX: number;
    downClientY: number;
    maxClientMove: number;
  } | null>(null);
  const streamlineRef = useRef<{ x: number; y: number; p: number } | null>(null);
  const lassoPolygonRef = useRef<{ pageIndex: number; points: Array<[number, number]> } | null>(null);
  const selectionRef = useRef<LassoSelection | null>(null);
  const selectedImageRef = useRef<{ pageIndex: number; imageId: string } | null>(null);
  const editingTextRef = useRef<{
    pageIndex: number;
    textId: string;
    item: SketchTextItem;
    isNew: boolean;
    undoPushed: boolean;
  } | null>(null);
  const textOverlayWrapRef = useRef<HTMLDivElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const textDragRef = useRef<{
    mode: "move" | "resize";
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
  } | null>(null);
  const readOnlyModeRef = useRef<boolean>(false);
  const toolRef = useRef<PenToolMode>("pen");
  const lastNonHandToolRef = useRef<Exclude<PenToolMode, "hand">>("pen");
  const canvasTapRef = useRef<{
    at: number;
    x: number;
    y: number;
    pointerType: string;
    pageIndex: number | null;
    hadMicroDotStroke: boolean;
  } | null>(null);
  const isFastGestureRef = useRef<boolean>(false);
  const usedBitmapCacheInFrameRef = useRef<boolean>(false);
  const shapeAssistEnabledRef = useRef<boolean>(false);
  const eyedropperActiveRef = useRef<boolean>(false);
  const multiTapRef = useRef<{ maxCount: number; startedAt: number; invalid: boolean } | null>(null);
  const imageDragRef = useRef<{
    mode: "move" | "nw" | "ne" | "sw" | "se";
    pageIndex: number;
    imageId: string;
    startX: number;
    startY: number;
    orig: SketchImageItem;
    moved: boolean;
  } | null>(null);
  const selectionDragRef = useRef<{
    mode: "move" | "resize";
    pageIndex: number;
    startX: number;
    startY: number;
    origStrokes: SketchStroke[];
    origBounds: { minX: number; minY: number; maxX: number; maxY: number };
    moved: boolean;
  } | null>(null);

  const activePointerIdRef = useRef<number | null>(null);
  const erasingPointerRef = useRef<boolean>(false);
  const erasedDirtyRef = useRef<boolean>(false);
  const eraseNeedsCommittedRedrawRef = useRef<boolean>(false);
  const eraserModeRef = useRef<EraserMode>("area");
  const eraserSizeRef = useRef<number>(22);
  const eraserCursorRef = useRef<{ pageIndex: number; x: number; y: number } | null>(null);
  const lastErasePtRef = useRef<{ pageIndex: number; x: number; y: number } | null>(null);
  const handPanPointerRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    startX: number;
    startY: number;
    downAt: number;
    moved: boolean;
  } | null>(null);

  const activeStylusIdsRef = useRef<Set<number>>(new Set());
  const activeTouchMapRef = useRef<
    Map<
      number,
      {
        id: number;
        startX: number;
        startY: number;
        x: number;
        y: number;
        downAt: number;
        palm: boolean;
      }
    >
  >(new Map());
  const touchGestureRef = useRef<{
    mode: "scroll" | "pinch";
    committed: boolean;
    startZoom: number;
    startPanX: number;
    startScrollY: number;
    startDocX: number;
    startDocY: number;
    startMidX: number;
    startMidY: number;
    startDist: number;
    lastX: number;
    lastY: number;
    lastMidX: number;
    lastMidY: number;
    lastDist: number;
    startedAt: number;
  } | null>(null);
  const gestureRollbackRef = useRef<{
    zoom: number;
    panX: number;
    scrollY: number;
    startedAt: number;
  } | null>(null);

  const touchStrokeStartedAtRef = useRef<number>(0);
  const lastPenSeenAtRef = useRef<number>(0);
  const manualTouchUnlockRef = useRef<boolean>(false);
  const userExplicitPenOnlyRef = useRef<boolean>(false);
  const penOnlyRef = useRef<boolean>(penOnly);
  const penDoubleTapEnabledRef = useRef<boolean>(penDoubleTapEnabled);
  const toolbarScrollRef = useRef<HTMLDivElement>(null);
  const rafDrawRef = useRef<number>(0);
  const scrollHideTimerRef = useRef<number | null>(null);
  const viewportSyncTimerRef = useRef<number | null>(null);
  const viewportRafRef = useRef<number>(0);
  const pendingViewportRef = useRef<{
    zoom: number;
    panX: number;
    scrollY: number;
  } | null>(null);
  const inertiaRafRef = useRef<number>(0);
  const touchVelocityRef = useRef<{
    vx: number;
    vy: number;
    lastT: number;
  }>({ vx: 0, vy: 0, lastT: 0 });
  const pendingResizeRef = useRef<boolean>(false);
  const liveDrawnCountRef = useRef<number>(0);
  const liveStrokeObjRef = useRef<SketchStroke | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const shapeHoldTimerRef = useRef<number | null>(null);
  const shapeHoldAnchorRef = useRef<{ x: number; y: number } | null>(null);
  const shapeSnappedForStrokeRef = useRef<boolean>(false);
  const holdToStraightenRef = useRef<boolean>(holdToStraighten);
  const scrollDirectionRef = useRef<PenScrollDirection>(scrollDirection);
  const pageOrientationRef = useRef<PenPageOrientation>(pageOrientation);
  const docPaperColorRef = useRef<string | undefined>(docPaperColor);
  const invertPdfDarkRef = useRef<boolean>(invertPdfDark);
  const favoritePensRef = useRef<SketchFavoriteSlot[]>(favoritePens);
  const rulerVisibleRef = useRef<boolean>(rulerVisible);
  const rulerStateRef = useRef<RulerState>(rulerState);
  const rulerEdgeLockRef = useRef<-1 | 1 | null>(null);
  const hoverCursorRef = useRef<{
    pageIndex: number;
    x: number;
    y: number;
    isEraser: boolean;
  } | null>(null);
  const predictedPointsRef = useRef<Array<[number, number, number]>>([]);
  const spaceDragRef = useRef<{
    pageIndex: number;
    startSplitY: number;
    startClientY: number;
    origPage: SketchPage;
    undoPushed: boolean;
  } | null>(null);
  const jumpedInitialPageRef = useRef<boolean>(false);

  const recordingStateRef = useRef<{
    active: boolean;
    startMs: number;
    tempTakeId: string;
  }>({ active: false, startMs: 0, tempTakeId: "" });
  const playbackStateRef = useRef<{
    playing: boolean;
    currentMs: number;
    memoId: string | null;
  }>({ playing: false, currentMs: 0, memoId: null });

  const zoomRef = useRef<number>(1);
  const panXRef = useRef<number>(0);
  const scrollYRef = useRef<number>(0);
  const stageSizeRef = useRef<{ w: number; h: number }>({ w: 760, h: 520 });

  const titleRef = useRef<string>(title);
  const contentRef = useRef<string>(note.content);
  const lastSavedRef = useRef<{ title: string; content: string }>({
    title: note.title,
    content: note.content,
  });
  const saveTimerRef = useRef<number | null>(null);
  const noteIdRef = useRef<string>(note.id);
  const onSaveNoteRef = useRef(onSaveNote);

  const pdfImageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const pdfImageLoadingRef = useRef<Set<string>>(new Set());
  const pageVersionsRef = useRef<Map<string, number>>(new Map());
  const pageBitmapCacheRef = useRef<
    Map<
      string,
      {
        canvas: HTMLCanvasElement;
        version: number;
        themeKey: string;
        rasterScale: number;
        rasterDpr: number;
        lastUsed: number;
      }
    >
  >(new Map());

  const themeTokensRef = useRef<{
    themeKey: string;
    borderCol: string;
    accentCol: string;
    paperCol: string;
    mutedCol: string;
  }>({
    themeKey: "default",
    borderCol: "rgba(128,128,128,0.28)",
    accentCol: "#9b3347",
    paperCol: "#18181b",
    mutedCol: "rgba(128,128,128,0.65)",
  });

  const paletteCacheRef = useRef<Record<SketchColorId, string>>({
    ink: "#1c1b1a",
    burgundy: "#9b3347",
    blue: "#2f6b9e",
    green: "#2f7a53",
    amber: "#b26a1b",
    plum: "#6e4d94",
  });

  useEffect(() => {
    onSaveNoteRef.current = onSaveNote;
  }, [onSaveNote]);

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  useEffect(() => {
    paperBgRef.current = paperBg;
  }, [paperBg]);

  useEffect(() => {
    holdToStraightenRef.current = holdToStraighten;
  }, [holdToStraighten]);

  useEffect(() => {
    scrollDirectionRef.current = scrollDirection;
  }, [scrollDirection]);

  useEffect(() => {
    pageOrientationRef.current = pageOrientation;
  }, [pageOrientation]);

  useEffect(() => {
    docPaperColorRef.current = docPaperColor;
  }, [docPaperColor]);

  useEffect(() => {
    invertPdfDarkRef.current = invertPdfDark;
  }, [invertPdfDark]);

  useEffect(() => {
    favoritePensRef.current = favoritePens;
  }, [favoritePens]);

  useEffect(() => {
    rulerVisibleRef.current = rulerVisible;
  }, [rulerVisible]);

  useEffect(() => {
    rulerStateRef.current = rulerState;
  }, [rulerState]);

  useEffect(() => {
    userPrefsRef.current = userPrefs;
  }, [userPrefs]);

  useEffect(() => {
    const syncPrefs = () => {
      const latest = loadMobilePrefs();
      setUserPrefs(latest);
      setPinFavBar(latest.showFavoritePensBar);
      setHoldToStraighten(latest.holdToStraighten);
      setPenOnly(latest.penOnly);
      setPenDoubleTapEnabled(latest.penDoubleTapEnabled);
    };
    window.addEventListener(PREFS_CHANGED_EVENT, syncPrefs);
    window.addEventListener("storage", syncPrefs);
    return () => {
      window.removeEventListener(PREFS_CHANGED_EVENT, syncPrefs);
      window.removeEventListener("storage", syncPrefs);
    };
  }, []);

  useEffect(() => {
    if (findOpen) {
      findWasOpenRef.current = true;
      setPagesState(shallowClonePages(pagesRef.current));
      const id = window.setTimeout(() => findInputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
    if (findWasOpenRef.current) {
      findWasOpenRef.current = false;
      findToggleBtnRef.current?.focus();
    }
  }, [findOpen]);

  useEffect(() => {
    if (!stickersModalOpen) return;
    stickersReturnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const modalEl = stickersModalRef.current;
    const focusTimer = window.setTimeout(() => {
      const firstFocusable = modalEl?.querySelector<HTMLElement>(
        'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      firstFocusable?.focus();
    }, 10);
    const handleTrap = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !modalEl) return;
      const items = Array.from(
        modalEl.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleTrap);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleTrap);
      stickersReturnFocusRef.current?.focus();
      stickersReturnFocusRef.current = null;
    };
  }, [stickersModalOpen]);

  useEffect(() => {
    saveMobilePrefs({ penBrush });
  }, [penBrush]);

  useEffect(() => {
    saveMobilePrefs({ penLineStyle: lineStyle });
  }, [lineStyle]);

  useEffect(() => {
    saveMobilePrefs({ penColor });
  }, [penColor]);

  useEffect(() => {
    saveMobilePrefs({ hlColor });
  }, [hlColor]);

  useEffect(() => {
    saveMobilePrefs({ penSize });
  }, [penSize]);

  useEffect(() => {
    saveMobilePrefs({ hlSize });
  }, [hlSize]);

  useEffect(() => {
    saveMobilePrefs({ eraserMode });
  }, [eraserMode]);

  useEffect(() => {
    saveMobilePrefs({ eraserSize });
  }, [eraserSize]);

  useEffect(() => {
    saveMobilePrefs({ shapeAssistEnabled });
  }, [shapeAssistEnabled]);

  useEffect(() => {
    penColorRef.current = penColor;
  }, [penColor]);

  useEffect(() => {
    hlColorRef.current = hlColor;
  }, [hlColor]);

  useEffect(() => {
    pageDrawerOpenRef.current = pageDrawerOpen;
  }, [pageDrawerOpen]);

  const setPenColorVal = useCallback((next: SketchColorValue) => {
    penColorRef.current = next;
    setPenColor(next);
  }, []);

  const setHlColorVal = useCallback((next: SketchColorValue) => {
    hlColorRef.current = next;
    setHlColor(next);
  }, []);

  const setActiveInkColor = useCallback(
    (next: SketchColorValue, targetKind?: "pen" | "hl") => {
      const effectiveKind =
        targetKind ?? (toolRef.current === "hl" ? "hl" : "pen");
      if (effectiveKind === "hl") {
        setHlColorVal(next);
      } else {
        setPenColorVal(next);
      }
    },
    [setHlColorVal, setPenColorVal]
  );

  const quickColorKind: "pen" | "hl" =
    tool === "hl" ? "hl" : tool === "pen" ? "pen" : lastWritingTool;

  const recordAndSyncRecentColor = useCallback((val: SketchColorValue) => {
    const hex = cssColorToHex(
      isHexColor(val)
        ? val
        : paletteCacheRef.current[val] ?? getBrushFallbackHex(val)
    );
    setRecentColors(recordRecentInkColor(hex));
  }, []);

  useEffect(() => {
    audioMemosRef.current = audioMemos;
  }, [audioMemos]);

  useEffect(() => {
    ocrTextRef.current = ocrText;
  }, [ocrText]);

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  useEffect(() => {
    selectedImageRef.current = selectedImage;
  }, [selectedImage]);

  useEffect(() => {
    readOnlyModeRef.current = readOnlyMode;
  }, [readOnlyMode]);

  useEffect(() => {
    toolRef.current = tool;
    if (tool !== "hand") {
      lastNonHandToolRef.current = tool;
    }
  }, [tool]);

  useEffect(() => {
    shapeAssistEnabledRef.current = shapeAssistEnabled;
  }, [shapeAssistEnabled]);

  useEffect(() => {
    eyedropperActiveRef.current = eyedropperActive;
  }, [eyedropperActive]);

  useEffect(() => {
    eraserModeRef.current = eraserMode;
  }, [eraserMode]);

  useEffect(() => {
    eraserSizeRef.current = eraserSize;
  }, [eraserSize]);

  useEffect(() => {
    activePageIndexRef.current = activePageIndex;
  }, [activePageIndex]);

  const showToast = useCallback((msg: string, durationMs = 2400) => {
    setStatusToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  const toggleHandModeFromDoubleTap = useCallback(() => {
    if (toolRef.current === "hand") {
      const next = lastNonHandToolRef.current || "pen";
      toolRef.current = next;
      setTool(next);
      setOpenPopover(null);
      showToast("Writing mode", 1200);
    } else if (!readOnlyModeRef.current) {
      lastNonHandToolRef.current = toolRef.current;
      toolRef.current = "hand";
      setTool("hand");
      setOpenPopover(null);
      showToast("Hand mode ON (double-tap to write)", 1600);
    }
  }, [showToast]);

  const computePageLayouts = useCallback(
    (
      pages: SketchPage[],
      mode: PenScrollDirection
    ): {
      layouts: PageLayout[];
      totalWidth: number;
      totalHeight: number;
    } => {
      const layouts: PageLayout[] = [];
      if (mode === "horizontal") {
        let left = 0;
        let maxH = PEN_NOTE_DEFAULT_HEIGHT;
        for (let i = 0; i < pages.length; i += 1) {
          const pg = pages[i];
          const width = pg.w ?? baseWidth;
          const height = pg.h || PEN_NOTE_DEFAULT_HEIGHT;
          layouts.push({ index: i, left, top: 0, width, height });
          left += width + PAGE_GAP;
          if (height > maxH) maxH = height;
        }
        return {
          layouts,
          totalWidth: pages.length > 0 ? Math.max(baseWidth, left - PAGE_GAP) : baseWidth,
          totalHeight: maxH,
        };
      }

      if (mode === "book" && pages.length > 1) {
        const BOOK_SPINE_GAP = 20;
        let top = 0;
        let maxW = baseWidth;
        for (let i = 0; i < pages.length; i += 2) {
          const leftPg = pages[i];
          const rightPg = pages[i + 1];
          const lw = leftPg.w ?? baseWidth;
          const lh = leftPg.h || PEN_NOTE_DEFAULT_HEIGHT;
          layouts.push({ index: i, left: 0, top, width: lw, height: lh });
          let rowW = lw;
          let rowH = lh;
          if (rightPg) {
            const rw = rightPg.w ?? baseWidth;
            const rh = rightPg.h || PEN_NOTE_DEFAULT_HEIGHT;
            layouts.push({
              index: i + 1,
              left: lw + BOOK_SPINE_GAP,
              top,
              width: rw,
              height: rh,
            });
            rowW = lw + BOOK_SPINE_GAP + rw;
            rowH = Math.max(lh, rh);
          }
          if (rowW > maxW) maxW = rowW;
          top += rowH + PAGE_GAP;
        }
        return {
          layouts,
          totalWidth: maxW,
          totalHeight: Math.max(PEN_NOTE_DEFAULT_HEIGHT, top - PAGE_GAP),
        };
      }

      let top = 0;
      let maxW = baseWidth;
      for (let i = 0; i < pages.length; i += 1) {
        const pg = pages[i];
        const width = pg.w ?? baseWidth;
        const height = pg.h || PEN_NOTE_DEFAULT_HEIGHT;
        layouts.push({ index: i, left: 0, top, width, height });
        if (width > maxW) maxW = width;
        top += height + PAGE_GAP;
      }
      return {
        layouts,
        totalWidth: maxW,
        totalHeight:
          pages.length > 0
            ? Math.max(PEN_NOTE_DEFAULT_HEIGHT, top - PAGE_GAP)
            : PEN_NOTE_DEFAULT_HEIGHT,
      };
    },
    [baseWidth]
  );

  useEffect(() => {
    penOnlyRef.current = penOnly;
  }, [penOnly]);

  useEffect(() => {
    penDoubleTapEnabledRef.current = penDoubleTapEnabled;
  }, [penDoubleTapEnabled]);

  useEffect(() => {
    const pref = readInitialPenOnlyPref();
    userExplicitPenOnlyRef.current = pref.explicit;
    if (pref.explicit && !pref.value) {
      manualTouchUnlockRef.current = true;
    }
  }, []);

  const updateToolbarScrollCue = useCallback(() => {
    const el = toolbarScrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setToolbarScrollCue((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    );
  }, []);

  useEffect(() => {
    const el = toolbarScrollRef.current;
    if (!el) return;
    updateToolbarScrollCue();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateToolbarScrollCue);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateToolbarScrollCue]);

  const invalidatePageCache = useCallback((pageId?: string) => {
    const cache = pageBitmapCacheRef.current;
    if (!pageId) {
      for (const entry of cache.values()) {
        entry.canvas.width = 0;
        entry.canvas.height = 0;
      }
      cache.clear();
      pageVersionsRef.current.clear();
      return;
    }
    const nextVer = (pageVersionsRef.current.get(pageId) ?? 0) + 1;
    pageVersionsRef.current.set(pageId, nextVer);
    const existing = cache.get(pageId);
    if (existing) {
      existing.canvas.width = 0;
      existing.canvas.height = 0;
      cache.delete(pageId);
    }
  }, []);

  const getScaleAndPan = useCallback(
    (
      nextZoom = zoomRef.current,
      nextPanX = panXRef.current,
      nextScrollY = scrollYRef.current,
      customPages = pagesRef.current
    ) => {
      const cssW = Math.max(240, stageSizeRef.current.w);
      const cssH = Math.max(200, stageSizeRef.current.h);
      const mode = scrollDirectionRef.current;
      const { layouts, totalWidth, totalHeight } = computePageLayouts(customPages, mode);
      const fitBasisW =
        mode === "horizontal"
          ? layouts[activePageIndexRef.current]?.width ?? baseWidth
          : totalWidth;
      const fitScale = Math.max(0.18, cssW / Math.max(320, fitBasisW));
      const effectiveScale = fitScale * nextZoom;
      const docPixelW = totalWidth * effectiveScale;

      const minPanX =
        docPixelW <= cssW
          ? Math.round((cssW - docPixelW) / 2)
          : Math.round(cssW - docPixelW);
      const maxPanX =
        docPixelW <= cssW
          ? Math.round((cssW - docPixelW) / 2)
          : 0;
      const clampedPanX = Math.max(
        minPanX,
        Math.min(maxPanX, Math.round(nextPanX))
      );

      const maxScrollYVal = Math.max(
        0,
        Math.round(totalHeight * effectiveScale - cssH)
      );
      const offsetY =
        totalHeight * effectiveScale < cssH
          ? Math.round((cssH - totalHeight * effectiveScale) / 2)
          : 0;
      const clampedScrollY = Math.max(0, Math.min(maxScrollYVal, nextScrollY));

      return {
        cssW,
        cssH,
        centerPanX: docPixelW <= cssW ? Math.round((cssW - docPixelW) / 2) : 0,
        effectiveScale,
        panX: clampedPanX,
        offsetY,
        scrollY: clampedScrollY,
        maxScrollY: maxScrollYVal,
        layouts,
        totalWidth,
        totalHeight,
      };
    },
    [baseWidth, computePageLayouts]
  );

  const refreshPalette = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    const styles = getComputedStyle(el);
    paletteCacheRef.current = {
      ink:
        styles.getPropertyValue("--pen-ink").trim() ||
        styles.getPropertyValue("--text-primary").trim() ||
        "#0f0f11",
      burgundy: styles.getPropertyValue("--ink-burgundy").trim() || "#9b3347",
      blue: styles.getPropertyValue("--ink-blue").trim() || "#2f6b9e",
      green: styles.getPropertyValue("--ink-green").trim() || "#2f7a53",
      amber: styles.getPropertyValue("--ink-amber").trim() || "#b26a1b",
      plum: styles.getPropertyValue("--ink-plum").trim() || "#6e4d94",
    };
    const nextThemeKey =
      document.documentElement.getAttribute("data-theme") || "default";
    themeTokensRef.current = {
      themeKey: nextThemeKey,
      borderCol:
        styles.getPropertyValue("--border-subtle").trim() ||
        "rgba(128,128,128,0.28)",
      accentCol: styles.getPropertyValue("--accent").trim() || "#9b3347",
      paperCol:
        styles.getPropertyValue("--pen-paper").trim() ||
        styles.getPropertyValue("--bg-canvas").trim() ||
        "#000000",
      mutedCol:
        styles.getPropertyValue("--text-muted").trim() ||
        "rgba(128,128,128,0.65)",
    };
  }, []);

  const redrawCommittedRef = useRef<() => void>(() => {});

  const getOrRenderPageBitmap = useCallback(
    (
      page: SketchPage,
      pageWidth: number,
      pageHeight: number,
      effectiveScale: number,
      dpr: number
    ): HTMLCanvasElement | null => {
      const tokens = themeTokensRef.current;
      const version = pageVersionsRef.current.get(page.id) ?? 0;
      const rasterDpr = Math.min(dpr, 2.25);
      const maxPixelW = 2400;
      const maxPixelH = 3200;
      const maxScaleW = maxPixelW / Math.max(1, pageWidth * rasterDpr);
      const maxScaleH = maxPixelH / Math.max(1, pageHeight * rasterDpr);
      const desiredScale = Math.max(1, Math.min(effectiveScale, 2));
      const actualScale = Math.min(desiredScale, maxScaleW, maxScaleH);
      const targetPixelW = Math.max(
        1,
        Math.round(pageWidth * actualScale * rasterDpr)
      );
      const targetPixelH = Math.max(
        1,
        Math.round(pageHeight * actualScale * rasterDpr)
      );

      const cache = pageBitmapCacheRef.current;
      const existing = cache.get(page.id);
      if (
        existing &&
        existing.version === version &&
        existing.themeKey === tokens.themeKey &&
        existing.rasterDpr === rasterDpr &&
        existing.rasterScale >= actualScale * 0.94 &&
        existing.rasterScale <= actualScale * 1.18
      ) {
        existing.lastUsed = performance.now();
        // Refresh LRU order
        cache.delete(page.id);
        cache.set(page.id, existing);
        return existing.canvas;
      }

      const offscreen = existing?.canvas ?? document.createElement("canvas");
      if (offscreen.width !== targetPixelW || offscreen.height !== targetPixelH) {
        offscreen.width = targetPixelW;
        offscreen.height = targetPixelH;
      }
      const octx = offscreen.getContext("2d");
      if (!octx) return null;

      octx.setTransform(
        targetPixelW / pageWidth,
        0,
        0,
        targetPixelH / pageHeight,
        0,
        0
      );
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = "high";
      octx.clearRect(0, 0, pageWidth, pageHeight);

      const effectivePaperCol = page.paperColor || docPaperColorRef.current || tokens.paperCol;
      const { lineColor: effLineCol, accentColor: effAccentCol } = getPaperLineColors(
        page.paperColor || docPaperColorRef.current,
        tokens.borderCol,
        tokens.accentCol
      );
      octx.fillStyle = page.pdfBg?.attId ? "#ffffff" : effectivePaperCol;
      octx.fillRect(0, 0, pageWidth, pageHeight);

      if (page.pdfBg?.attId) {
        const attId = page.pdfBg.attId;
        const cached = pdfImageCacheRef.current.get(attId);
        if (cached && cached.complete && cached.naturalWidth > 0) {
          if (invertPdfDarkRef.current) {
            octx.save();
            octx.filter = "invert(0.92) hue-rotate(180deg)";
            octx.drawImage(cached, 0, 0, pageWidth, pageHeight);
            octx.restore();
          } else {
            octx.drawImage(cached, 0, 0, pageWidth, pageHeight);
          }
        } else if (!pdfImageLoadingRef.current.has(attId)) {
          pdfImageLoadingRef.current.add(attId);
          const img = new Image();
          img.onload = () => {
            pdfImageCacheRef.current.set(attId, img);
            pdfImageLoadingRef.current.delete(attId);
            invalidatePageCache(page.id);
            redrawCommittedRef.current();
          };
          img.onerror = () => {
            pdfImageLoadingRef.current.delete(attId);
          };
          img.src = `/api/attachments/${attId}`;
        }
      } else {
        drawPaperTemplate(
          octx,
          pageWidth,
          pageHeight,
          page.bg ?? paperBgRef.current,
          effLineCol,
          effAccentCol
        );
      }

      const drawImageList = (targetCtx: CanvasRenderingContext2D, imgs?: SketchImageItem[]) => {
        if (!imgs || imgs.length === 0) return;
        for (const item of imgs) {
          const cachedImg = pdfImageCacheRef.current.get(item.attId);
          if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
            drawCanvasImageItem(targetCtx, cachedImg, item);
          } else {
            targetCtx.save();
            targetCtx.strokeStyle = tokens.borderCol;
            targetCtx.lineWidth = 1.2;
            targetCtx.strokeRect(item.x, item.y, item.w, item.h);
            targetCtx.restore();
            if (!pdfImageLoadingRef.current.has(item.attId)) {
              pdfImageLoadingRef.current.add(item.attId);
              const img = new Image();
              img.onload = () => {
                pdfImageCacheRef.current.set(item.attId, img);
                pdfImageLoadingRef.current.delete(item.attId);
                invalidatePageCache(page.id);
                redrawCommittedRef.current();
              };
              img.onerror = () => {
                pdfImageLoadingRef.current.delete(item.attId);
              };
              img.src = `/api/attachments/${item.attId}`;
            }
          }
        }
      };

      const backImages = page.images?.filter((im) => im.layer !== "front");
      const frontImages = page.images?.filter((im) => im.layer === "front");

      drawImageList(octx, backImages);

      const palette = paletteCacheRef.current;
      for (const stroke of page.strokes) {
        if (stroke.t === "hl") {
          renderStrokeToCanvas(octx, stroke, resolveSketchColor(stroke.c, palette), {
            viewScale: actualScale,
          });
        }
      }
      for (const stroke of page.strokes) {
        if (stroke.t !== "hl") {
          renderStrokeToCanvas(octx, stroke, resolveSketchColor(stroke.c, palette), {
            viewScale: actualScale,
          });
        }
      }

      drawImageList(octx, frontImages);

      cache.delete(page.id);
      cache.set(page.id, {
        canvas: offscreen,
        version,
        themeKey: tokens.themeKey,
        rasterScale: actualScale,
        rasterDpr,
        lastUsed: performance.now(),
      });
      while (cache.size > MAX_PAGE_BITMAP_CACHE) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey === undefined) break;
        const oldestEntry = cache.get(oldestKey);
        if (oldestEntry) {
          oldestEntry.canvas.width = 0;
          oldestEntry.canvas.height = 0;
        }
        cache.delete(oldestKey);
      }
      return offscreen;
    },
    [invalidatePageCache]
  );

  const redrawCommittedLayer = useCallback(() => {
    const canvas = baseCanvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const stageRect = stage.getBoundingClientRect();
    const cssW = Math.max(240, stageRect.width || stage.clientWidth);
    const cssH = Math.max(200, stageRect.height || stage.clientHeight);
    const dpr = getCanvasDpr(cssW, cssH);
    stageSizeRef.current = { w: cssW, h: cssH };

    const targetW = Math.max(1, Math.round(cssW * dpr));
    const targetH = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      baseCtxRef.current = null;
    }
    const liveCanvas = liveCanvasRef.current;
    if (liveCanvas && (liveCanvas.width !== targetW || liveCanvas.height !== targetH)) {
      liveCanvas.width = targetW;
      liveCanvas.height = targetH;
      liveCtxRef.current = null;
    }

    if (!baseCtxRef.current) {
      baseCtxRef.current = canvas.getContext("2d");
    }
    const ctx = baseCtxRef.current;
    if (!ctx) return;

    const { effectiveScale, panX, offsetY, scrollY: sy, layouts } = getScaleAndPan();
    panXRef.current = panX;
    scrollYRef.current = sy;
    usedBitmapCacheInFrameRef.current = false;

    const { borderCol, accentCol, paperCol, mutedCol } = themeTokensRef.current;

    const scaleX = targetW / cssW;
    const scaleY = targetH / cssH;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, cssW, cssH);

    ctx.save();
    ctx.translate(panX, offsetY - sy);
    ctx.scale(effectiveScale, effectiveScale);

    const viewTopLogical = (sy - offsetY) / effectiveScale - 80;
    const viewBottomLogical = (sy - offsetY + cssH) / effectiveScale + 80;

    const playback = playbackStateRef.current;
    const palette = paletteCacheRef.current;

    for (const layout of layouts) {
      const page = pagesRef.current[layout.index];
      if (!page) continue;
      if (
        layout.top + layout.height < viewTopLogical ||
        layout.top > viewBottomLogical
      ) {
        continue;
      }

      ctx.save();
      ctx.translate(layout.left, layout.top);

      // Only use offscreen bitmap during active fast pinch/fling on heavy pages.
      // At rest, reading, or writing, render 100% live native vectors so ink and text stay razor sharp at every zoom.
      let drawnFromCache = false;
      if (
        !playback.playing &&
        isFastGestureRef.current &&
        page.strokes.length > 200
      ) {
        const bitmap = getOrRenderPageBitmap(
          page,
          layout.width,
          layout.height,
          effectiveScale,
          dpr
        );
        if (bitmap) {
          ctx.drawImage(bitmap, 0, 0, layout.width, layout.height);
          drawnFromCache = true;
          usedBitmapCacheInFrameRef.current = true;
        }
      }

      if (!drawnFromCache) {
        const customPaper = page.paperColor || docPaperColorRef.current;
        const { lineColor: effLineCol, accentColor: effAccentCol } = getPaperLineColors(
          customPaper,
          borderCol,
          accentCol
        );
        ctx.fillStyle = page.pdfBg?.attId ? "#ffffff" : customPaper || paperCol;
        ctx.fillRect(0, 0, layout.width, layout.height);

        if (page.pdfBg?.attId) {
          const attId = page.pdfBg.attId;
          const cached = pdfImageCacheRef.current.get(attId);
          if (cached && cached.complete && cached.naturalWidth > 0) {
            if (invertPdfDarkRef.current) {
              ctx.save();
              ctx.filter = "invert(0.92) hue-rotate(180deg)";
              ctx.drawImage(cached, 0, 0, layout.width, layout.height);
              ctx.restore();
            } else {
              ctx.drawImage(cached, 0, 0, layout.width, layout.height);
            }
          } else if (!pdfImageLoadingRef.current.has(attId)) {
            pdfImageLoadingRef.current.add(attId);
            const img = new Image();
            img.onload = () => {
              pdfImageCacheRef.current.set(attId, img);
              pdfImageLoadingRef.current.delete(attId);
              invalidatePageCache(page.id);
              redrawCommittedRef.current();
            };
            img.onerror = () => {
              pdfImageLoadingRef.current.delete(attId);
            };
            img.src = `/api/attachments/${attId}`;
          }
        } else {
          drawPaperTemplate(
            ctx,
            layout.width,
            layout.height,
            page.bg ?? paperBgRef.current,
            effLineCol,
            effAccentCol
          );
        }

        const drawLayerImages = (imgs?: SketchImageItem[]) => {
          if (!imgs || imgs.length === 0) return;
          for (const item of imgs) {
            const cachedImg = pdfImageCacheRef.current.get(item.attId);
            if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
              drawCanvasImageItem(ctx, cachedImg, item);
            } else {
              ctx.save();
              ctx.strokeStyle = borderCol;
              ctx.lineWidth = 1.2 / effectiveScale;
              ctx.strokeRect(item.x, item.y, item.w, item.h);
              ctx.restore();
              if (!pdfImageLoadingRef.current.has(item.attId)) {
                pdfImageLoadingRef.current.add(item.attId);
                const img = new Image();
                img.onload = () => {
                  pdfImageCacheRef.current.set(item.attId, img);
                  pdfImageLoadingRef.current.delete(item.attId);
                  invalidatePageCache(page.id);
                  redrawCommittedRef.current();
                };
                img.onerror = () => {
                  pdfImageLoadingRef.current.delete(item.attId);
                };
                img.src = `/api/attachments/${item.attId}`;
              }
            }
          }
        };

        const backImages = page.images?.filter((im) => im.layer !== "front");
        const frontImages = page.images?.filter((im) => im.layer === "front");

        drawLayerImages(backImages);

        const drawStrokePass = (isHlPass: boolean) => {
          for (const stroke of page.strokes) {
            if ((stroke.t === "hl") !== isHlPass) continue;
            let minY = Infinity;
            let maxY = -Infinity;
            for (const pt of stroke.p) {
              if (pt[1] < minY) minY = pt[1];
              if (pt[1] > maxY) maxY = pt[1];
            }
            const strokeBottomDoc = layout.top + maxY;
            const strokeTopDoc = layout.top + minY;
            if (strokeBottomDoc < viewTopLogical || strokeTopDoc > viewBottomLogical) {
              continue;
            }
            let opacityScale = 1;
            if (
              playback.playing &&
              playback.memoId &&
              stroke.aid === playback.memoId &&
              typeof stroke.at === "number" &&
              stroke.at > playback.currentMs
            ) {
              opacityScale = 0.22;
            }
            renderStrokeToCanvas(ctx, stroke, resolveSketchColor(stroke.c, palette), {
              opacityScale,
              viewScale: effectiveScale,
            });
          }
        };

        drawStrokePass(true);
        drawStrokePass(false);

        if (page.texts && page.texts.length > 0) {
          const activeEditId = editingTextRef.current?.textId;
          for (const item of page.texts) {
            if (item.id === activeEditId) continue;
            drawSketchTextItem(
              ctx,
              item,
              resolveSketchColor(item.color ?? "ink", palette)
            );
          }
        }

        drawLayerImages(frontImages);
      } else if (page.texts && page.texts.length > 0) {
        // Always render keyboard text as live native vectors even mid-pinch/fling
        const activeEditId = editingTextRef.current?.textId;
        for (const item of page.texts) {
          if (item.id === activeEditId) continue;
          drawSketchTextItem(
            ctx,
            item,
            resolveSketchColor(item.color ?? "ink", palette)
          );
        }
      }

      if (zoomRef.current < 0.99) {
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1.2 / effectiveScale;
        ctx.strokeRect(0, 0, layout.width, layout.height);
      }

      // Subtle book-spine divider in 2-page book mode
      if (scrollDirectionRef.current === "book" && layout.index % 2 === 1) {
        const grad = ctx.createLinearGradient(-20, 0, 8, 0);
        grad.addColorStop(0, "rgba(0,0,0,0.06)");
        grad.addColorStop(0.55, "rgba(0,0,0,0.20)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.fillRect(-20, 0, 28, layout.height);
      } else if (layout.index > 0 && scrollDirectionRef.current === "vertical") {
        ctx.strokeStyle =
          layout.index === activePageIndexRef.current ? accentCol : borderCol;
        ctx.lineWidth = 1.4 / effectiveScale;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(layout.width, 0);
        ctx.stroke();
      } else if (scrollDirectionRef.current === "horizontal") {
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1.2 / effectiveScale;
        ctx.strokeRect(0, 0, layout.width, layout.height);
      }

      if (layouts.length > 1) {
        ctx.fillStyle = mutedCol;
        ctx.font = "600 18px sans-serif";
        ctx.fillText(
          `Page ${layout.index + 1} / ${layouts.length}`,
          20,
          layout.height - 16
        );
      }

      ctx.restore();
    }

    ctx.restore();

    const overlayWrap = textOverlayWrapRef.current;
    const activeEdit = editingTextRef.current;
    if (overlayWrap && activeEdit) {
      const targetLayout = layouts[activeEdit.pageIndex];
      if (targetLayout) {
        const leftPx = panX + (targetLayout.left + activeEdit.item.x) * effectiveScale;
        const topPx = offsetY + (targetLayout.top + activeEdit.item.y) * effectiveScale - sy;
        const widthPx = Math.max(90, activeEdit.item.w * effectiveScale);
        overlayWrap.style.left = `${leftPx}px`;
        overlayWrap.style.top = `${topPx}px`;
        overlayWrap.style.width = `${widthPx}px`;
        const ta = textAreaRef.current;
        if (ta) {
          const fs = Math.max(10, (activeEdit.item.fontSize ?? 22) * effectiveScale);
          ta.style.fontSize = `${fs}px`;
          ta.style.lineHeight = "1.42";
          ta.style.height = "auto";
          ta.style.height = `${Math.max(Math.round(fs * 1.6), ta.scrollHeight)}px`;
        }
      }
    }
  }, [getOrRenderPageBitmap, getScaleAndPan, invalidatePageCache]);

  const syncTextOverlayPosition = useCallback(() => {
    const overlayWrap = textOverlayWrapRef.current;
    const activeEdit = editingTextRef.current;
    if (!overlayWrap || !activeEdit) return;
    const { effectiveScale, panX, offsetY, scrollY: sy, layouts } = getScaleAndPan();
    const targetLayout = layouts[activeEdit.pageIndex];
    if (!targetLayout) return;
    const leftPx = panX + (targetLayout.left + activeEdit.item.x) * effectiveScale;
    const topPx = offsetY + (targetLayout.top + activeEdit.item.y) * effectiveScale - sy;
    const widthPx = Math.max(90, activeEdit.item.w * effectiveScale);
    overlayWrap.style.left = `${leftPx}px`;
    overlayWrap.style.top = `${topPx}px`;
    overlayWrap.style.width = `${widthPx}px`;
    const flipMoveBelow = topPx < 44;
    overlayWrap.dataset.flipMove = flipMoveBelow ? "bottom" : "top";
    const ta = textAreaRef.current;
    if (ta) {
      const fs = Math.max(10, (activeEdit.item.fontSize ?? 22) * effectiveScale);
      ta.style.fontSize = `${fs}px`;
      ta.style.lineHeight = "1.42";
      ta.style.height = "auto";
      ta.style.height = `${Math.max(Math.round(fs * 1.6), ta.scrollHeight)}px`;
    }
  }, [getScaleAndPan]);

  useEffect(() => {
    redrawCommittedRef.current = redrawCommittedLayer;
  }, [redrawCommittedLayer]);

  useEffect(() => {
    if (editingText) {
      syncTextOverlayPosition();
      if (keyboardInset > 0 && textOverlayWrapRef.current && stageRef.current) {
        const boxRect = textOverlayWrapRef.current.getBoundingClientRect();
        const safeBottom = window.innerHeight - keyboardInset - 82;
        if (boxRect.bottom > safeBottom) {
          const delta = Math.round(boxRect.bottom - safeBottom + 16);
          const nextScroll = Math.max(0, scrollYRef.current + delta);
          scrollYRef.current = nextScroll;
          setScrollY(nextScroll);
          redrawCommittedLayer();
        }
      }
    }
  }, [editingText, keyboardInset, redrawCommittedLayer, syncTextOverlayPosition]);

  const redrawLiveLayer = useCallback(
    () => {
      const live = liveCanvasRef.current;
      const stage = stageRef.current;
      if (!live || !stage) return;

      const stageRect = stage.getBoundingClientRect();
      const cssW = Math.max(240, stageRect.width || stage.clientWidth);
      const cssH = Math.max(200, stageRect.height || stage.clientHeight);
      const dpr = getCanvasDpr(cssW, cssH);
      const targetW = Math.max(1, Math.round(cssW * dpr));
      const targetH = Math.max(1, Math.round(cssH * dpr));
      if (live.width !== targetW || live.height !== targetH) {
        live.width = targetW;
        live.height = targetH;
        liveCtxRef.current = null;
      }

      if (!liveCtxRef.current) {
        liveCtxRef.current = live.getContext("2d");
      }
      const ctx = liveCtxRef.current;
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      const { effectiveScale, panX, offsetY, scrollY: sy, layouts } = getScaleAndPan();
      const { accentCol } = themeTokensRef.current;
      const active = activeStrokeRef.current;
      const lasso = lassoPolygonRef.current;
      const sel = selectionRef.current;

      const scaleX = targetW / cssW;
      const scaleY = targetH / cssH;
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      ctx.save();
      ctx.translate(panX, offsetY - sy);
      ctx.scale(effectiveScale, effectiveScale);

      if (active) {
        const layout = layouts[active.pageIndex];
        if (layout) {
          ctx.save();
          ctx.translate(layout.left, layout.top);
          const pred = predictedPointsRef.current;
          const liveStrokeToDraw =
            pred.length > 0 && !shapeSnappedForStrokeRef.current
              ? { ...active.stroke, p: [...active.stroke.p, ...pred] }
              : active.stroke;
          renderStrokeToCanvas(
            ctx,
            liveStrokeToDraw,
            resolveSketchColor(active.stroke.c, paletteCacheRef.current),
            { viewScale: effectiveScale }
          );
          ctx.restore();
          liveStrokeObjRef.current = active.stroke;
          liveDrawnCountRef.current = active.stroke.p.length;
        }
      } else {
        liveStrokeObjRef.current = null;
        liveDrawnCountRef.current = 0;
      }

      const selImg = selectedImageRef.current;
      if (selImg) {
        const layout = layouts[selImg.pageIndex];
        const page = pagesRef.current[selImg.pageIndex];
        const item = page?.images?.find((im) => im.id === selImg.imageId);
        if (layout && item) {
          ctx.save();
          ctx.translate(layout.left, layout.top);
          ctx.strokeStyle = accentCol;
          ctx.lineWidth = 2.2 / effectiveScale;
          ctx.setLineDash([7 / effectiveScale, 5 / effectiveScale]);
          ctx.strokeRect(item.x, item.y, item.w, item.h);
          ctx.setLineDash([]);
          const hr = 9 / effectiveScale;
          const corners: Array<[number, number]> = [
            [item.x, item.y],
            [item.x + item.w, item.y],
            [item.x, item.y + item.h],
            [item.x + item.w, item.y + item.h],
          ];
          for (const [cx, cy] of corners) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(cx - hr, cy - hr, hr * 2, hr * 2);
            ctx.strokeRect(cx - hr, cy - hr, hr * 2, hr * 2);
          }
          ctx.restore();
        }
      }

      if (lasso && lasso.points.length > 1) {
        const layout = layouts[lasso.pageIndex];
        if (layout) {
          ctx.save();
          ctx.translate(layout.left, layout.top);
          ctx.strokeStyle = accentCol;
          ctx.lineWidth = Math.max(1.5, 2 / effectiveScale);
          ctx.setLineDash([8 / effectiveScale, 6 / effectiveScale]);
          ctx.beginPath();
          ctx.moveTo(lasso.points[0][0], lasso.points[0][1]);
          for (let i = 1; i < lasso.points.length; i += 1) {
            ctx.lineTo(lasso.points[i][0], lasso.points[i][1]);
          }
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
        }
      }

      if (sel && sel.indices.length > 0) {
        const layout = layouts[sel.pageIndex];
        const page = pagesRef.current[sel.pageIndex];
        const bounds = page ? getSelectionBounds(page.strokes, sel.indices) : null;
        if (layout && bounds) {
          ctx.save();
          ctx.translate(layout.left, layout.top);
          const pad = 10;
          const bx = bounds.minX - pad;
          const by = bounds.minY - pad;
          const bw = bounds.maxX - bounds.minX + pad * 2;
          const bh = bounds.maxY - bounds.minY + pad * 2;

          ctx.strokeStyle = accentCol;
          ctx.lineWidth = 2 / effectiveScale;
          ctx.setLineDash([6 / effectiveScale, 5 / effectiveScale]);
          ctx.strokeRect(bx, by, bw, bh);

          // Resize handle bottom-right
          ctx.setLineDash([]);
          const handleR = 9 / effectiveScale;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(
            bx + bw - handleR,
            by + bh - handleR,
            handleR * 2,
            handleR * 2
          );
          ctx.strokeRect(
            bx + bw - handleR,
            by + bh - handleR,
            handleR * 2,
            handleR * 2
          );
          ctx.restore();
        }
      }

      const ec = eraserCursorRef.current;
      if (ec) {
        const layout = layouts[ec.pageIndex];
        if (layout) {
          ctx.save();
          ctx.translate(layout.left, layout.top);
          ctx.strokeStyle = accentCol;
          ctx.lineWidth = 1.6 / effectiveScale;
          ctx.setLineDash([4 / effectiveScale, 3 / effectiveScale]);
          ctx.beginPath();
          ctx.arc(ec.x, ec.y, Math.max(6, eraserSizeRef.current), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      const hc = hoverCursorRef.current;
      if (hc && !active && !ec) {
        const layout = layouts[hc.pageIndex];
        if (layout) {
          ctx.save();
          ctx.translate(layout.left, layout.top);
          const radius = hc.isEraser
            ? Math.max(6, eraserSizeRef.current)
            : toolRef.current === "hl"
              ? Math.max(4, hlSize * 0.5)
              : Math.max(2.5, penSize * 0.85);
          ctx.beginPath();
          ctx.arc(hc.x, hc.y, radius, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(0,0,0,0.45)";
          ctx.lineWidth = 2.4 / effectiveScale;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(hc.x, hc.y, radius, 0, Math.PI * 2);
          ctx.strokeStyle = hc.isEraser ? accentCol : "rgba(255,255,255,0.92)";
          ctx.lineWidth = 1.2 / effectiveScale;
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();
    },
    [getScaleAndPan, hlSize, penSize]
  );

  const cancelInertia = useCallback(() => {
    if (inertiaRafRef.current !== 0) {
      cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = 0;
    }
  }, []);

  const syncViewportStateSoon = useCallback(() => {
    if (viewportSyncTimerRef.current !== null) {
      window.clearTimeout(viewportSyncTimerRef.current);
    }
    viewportSyncTimerRef.current = window.setTimeout(() => {
      viewportSyncTimerRef.current = null;
      isFastGestureRef.current = false;
      if (usedBitmapCacheInFrameRef.current) {
        redrawCommittedRef.current();
      }
      setZoom(zoomRef.current);
      setPanXState(panXRef.current);
      setScrollY(scrollYRef.current);
      setIsTransformActive(Math.abs(zoomRef.current - 1) > 0.03);
    }, 70);
  }, []);

  const commitViewportNow = useCallback(
    (nextZoom: number, nextPanX: number, nextScrollY: number) => {
      const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
      zoomRef.current = clampedZoom;

      const resolved = getScaleAndPan(clampedZoom, nextPanX, nextScrollY);
      panXRef.current = resolved.panX;
      scrollYRef.current = resolved.scrollY;

      const thumb = scrollThumbRef.current;
      if (thumb) {
        if (resolved.maxScrollY > 2) {
          const totalScaledH = resolved.totalHeight * resolved.effectiveScale;
          const frac = Math.min(1, resolved.cssH / Math.max(1, totalScaledH));
          const thumbH = Math.max(32, Math.round(resolved.cssH * frac));
          const thumbTop =
            Math.round(
              (resolved.scrollY / resolved.maxScrollY) *
                Math.max(0, resolved.cssH - thumbH - 8)
            ) + 4;
          thumb.style.display = "block";
          thumb.style.height = `${thumbH}px`;
          thumb.style.transform = `translate3d(0, ${thumbTop}px, 0)`;
          thumb.style.opacity = "0.75";
        } else {
          thumb.style.display = "none";
        }
      }

      if (scrollHideTimerRef.current !== null) {
        window.clearTimeout(scrollHideTimerRef.current);
      }
      scrollHideTimerRef.current = window.setTimeout(() => {
        if (scrollThumbRef.current) {
          scrollThumbRef.current.style.opacity = "0.25";
        }
        scrollHideTimerRef.current = null;
      }, 1100);

      redrawCommittedLayer();
      redrawLiveLayer();
      syncViewportStateSoon();
    },
    [getScaleAndPan, redrawCommittedLayer, redrawLiveLayer, syncViewportStateSoon]
  );

  const applyViewportTransform = useCallback(
    (
      nextZoom: number,
      nextPanX: number,
      nextScrollY: number,
      immediate = false
    ) => {
      if (immediate) {
        if (viewportRafRef.current !== 0) {
          cancelAnimationFrame(viewportRafRef.current);
          viewportRafRef.current = 0;
        }
        pendingViewportRef.current = null;
        commitViewportNow(nextZoom, nextPanX, nextScrollY);
        return;
      }
      pendingViewportRef.current = {
        zoom: nextZoom,
        panX: nextPanX,
        scrollY: nextScrollY,
      };
      if (viewportRafRef.current === 0) {
        viewportRafRef.current = requestAnimationFrame(() => {
          viewportRafRef.current = 0;
          const pending = pendingViewportRef.current;
          pendingViewportRef.current = null;
          if (pending) {
            commitViewportNow(pending.zoom, pending.panX, pending.scrollY);
          }
        });
      }
    },
    [commitViewportNow]
  );

  const resetViewportView = useCallback(() => {
    cancelInertia();
    zoomRef.current = 1;
    commitViewportNow(1, 0, scrollYRef.current);
    setZoom(1);
    setIsTransformActive(false);
  }, [cancelInertia, commitViewportNow]);

  const stepZoomBy = useCallback(
    (factor: number) => {
      cancelInertia();
      const oldZoom = zoomRef.current;
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Math.round(oldZoom * factor * 100) / 100)
      );
      const { cssW, cssH, panX, offsetY, scrollY: sy, effectiveScale, totalHeight } = getScaleAndPan(oldZoom);
      const ax = cssW / 2;
      const ay = cssH / 2;
      const docX = (ax - panX) / effectiveScale;
      const docY = (ay - offsetY + sy) / effectiveScale;
      const nextFit = Math.max(0.24, cssW / baseWidth);
      const nextScale = nextFit * nextZoom;
      const nextOffsetY =
        totalHeight * nextScale < cssH
          ? Math.round((cssH - totalHeight * nextScale) / 2)
          : 0;
      applyViewportTransform(
        nextZoom,
        ax - docX * nextScale,
        docY * nextScale - (ay - nextOffsetY),
        true
      );
    },
    [applyViewportTransform, baseWidth, cancelInertia, getScaleAndPan]
  );

  // Paint live stroke preview inside Pen / Highlighter popover
  useEffect(() => {
    if (openPopover !== "pen" && openPopover !== "hl") return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const dpr = getCanvasDpr();
    const w = 240;
    const h = 44;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    refreshPalette();
    const previewTool = openPopover === "hl" ? "hl" : "pen";
    const previewInk = previewTool === "hl" ? hlColor : penColor;
    const resolved = resolveSketchColor(previewInk, paletteCacheRef.current);
    const samplePts: Array<[number, number, number]> = [];
    const count = 24;
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const x = 14 + t * (w - 28);
      const y = 22 - Math.sin(t * Math.PI * 2) * 8;
      const pr = 0.35 + 0.45 * Math.sin(t * Math.PI);
      samplePts.push([x, y, Math.round(pr * 100) / 100]);
    }

    const previewStroke: SketchStroke = {
      t: previewTool,
      ...(previewTool === "pen" && penBrush !== "ballpoint" ? { b: penBrush } : {}),
      ...(previewTool === "pen" && lineStyle !== "solid"
        ? { ls: lineStyle === "dashed" ? "d" : "t" }
        : {}),
      c: previewInk,
      s: previewTool === "hl" ? Math.min(24, Math.max(8, hlSize * 0.72)) : penSize,
      p: samplePts,
    };
    renderStrokeToCanvas(ctx, previewStroke, resolved, { viewScale: 2 });
  }, [hlColor, hlSize, lineStyle, openPopover, penBrush, penColor, penSize, refreshPalette, theme]);

  const buildCurrentSerializedContent = useCallback((): string => {
    const serialized = serializePenNoteContent({
      v: 2,
      w: pagesRef.current[0]?.w ?? baseWidth,
      h: pagesRef.current[0]?.h ?? PEN_NOTE_DEFAULT_HEIGHT,
      bg: paperBgRef.current,
      ...(noteCoverRef.current ? { cover: noteCoverRef.current } : {}),
      pageOrientation: pageOrientationRef.current,
      scrollDirection: scrollDirectionRef.current,
      ...(docPaperColorRef.current ? { paperColor: docPaperColorRef.current } : {}),
      ...(invertPdfDarkRef.current ? { invertPdfDark: true } : {}),
      pages: pagesRef.current,
      ...(ocrTextRef.current ? { ocrText: ocrTextRef.current } : {}),
      ...(audioMemosRef.current.length > 0 ? { audio: audioMemosRef.current } : {}),
      favorites: favoritePensRef.current,
    });
    contentRef.current = serialized;
    dirtyDocRef.current = false;
    return serialized;
  }, [baseWidth]);

  const flushSave = useCallback(
    async (overrideTitle?: string, overrideContent?: string) => {
      const nextTitle = (overrideTitle ?? titleRef.current).trim() || "Untitled Note";
      const nextContent =
        overrideContent ??
        (dirtyDocRef.current ? buildCurrentSerializedContent() : contentRef.current);
      if (
        nextTitle === lastSavedRef.current.title &&
        nextContent === lastSavedRef.current.content
      ) {
        setSaveState("saved");
        return;
      }
      setSaveState("saving");
      setSaveError(null);
      try {
        await onSaveNoteRef.current(noteIdRef.current, {
          title: nextTitle,
          content: nextContent,
        });
        lastSavedRef.current = { title: nextTitle, content: nextContent };
        setSaveState("saved");
      } catch (err) {
        setSaveState("error");
        setSaveError(err instanceof Error ? err.message : "Failed to save pen note.");
      }
    },
    [buildCurrentSerializedContent]
  );

  const scheduleSave = useCallback(() => {
    setSaveState((prev) => (prev === "unsaved" ? prev : "unsaved"));
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void flushSave();
    }, 850);
  }, [flushSave]);

  const commitDocument = useCallback(
    (
      overrides?: Partial<Pick<PenNoteDocument, "ocrText" | "audio" | "bg">> & {
        cover?: string | null;
      },
      options?: { syncPagesState?: boolean }
    ) => {
      if (overrides?.bg !== undefined) paperBgRef.current = overrides.bg;
      if (overrides && "cover" in overrides) {
        noteCoverRef.current = overrides.cover ?? undefined;
      }
      if (overrides?.ocrText !== undefined) ocrTextRef.current = overrides.ocrText;
      if (overrides?.audio !== undefined) audioMemosRef.current = overrides.audio;

      if (
        options?.syncPagesState ||
        pageDrawerOpenRef.current ||
        selectedImageRef.current !== null
      ) {
        setPagesState(pagesRef.current.map((pg) => ({ ...pg })));
      }
      dirtyDocRef.current = true;
      scheduleSave();
    },
    [scheduleSave]
  );

  const resetTransientPointerState = useCallback(
    (options?: { commitActiveStroke?: boolean }) => {
      if (rafDrawRef.current !== 0) {
        cancelAnimationFrame(rafDrawRef.current);
        rafDrawRef.current = 0;
      }
      if (shapeHoldTimerRef.current !== null) {
        window.clearTimeout(shapeHoldTimerRef.current);
        shapeHoldTimerRef.current = null;
      }
      shapeHoldAnchorRef.current = null;
      shapeSnappedForStrokeRef.current = false;

      if (options?.commitActiveStroke && activeStrokeRef.current) {
        const orphaned = activeStrokeRef.current;
        activeStrokeRef.current = null;
        if (orphaned.stroke.p.length > 0 && !readOnlyModeRef.current) {
          const targetPage = pagesRef.current[orphaned.pageIndex];
          if (targetPage) {
            targetPage.strokes = [...targetPage.strokes, orphaned.stroke];
            invalidatePageCache(targetPage.id);
            redrawCommittedLayer();
            commitDocument();
          }
        }
      } else {
        activeStrokeRef.current = null;
      }

      if (erasingPointerRef.current && erasedDirtyRef.current) {
        erasedDirtyRef.current = false;
        redrawCommittedLayer();
        commitDocument();
      }
      erasingPointerRef.current = false;
      erasedDirtyRef.current = false;
      eraseNeedsCommittedRedrawRef.current = false;
      lastErasePtRef.current = null;
      eraserCursorRef.current = null;

      handPanPointerRef.current = null;
      imageDragRef.current = null;
      selectionDragRef.current = null;
      lassoPolygonRef.current = null;
      activePointerIdRef.current = null;
      activeStylusIdsRef.current.clear();
      activeTouchMapRef.current.clear();
      touchGestureRef.current = null;
      multiTapRef.current = null;
      isFastGestureRef.current = false;
      pendingResizeRef.current = false;
      cancelInertia();
      redrawLiveLayer();
    },
    [cancelInertia, commitDocument, invalidatePageCache, redrawCommittedLayer, redrawLiveLayer]
  );

  const pushPageUndo = useCallback((pageIndex: number) => {
    const pg = pagesRef.current[pageIndex];
    if (!pg) return;
    undoStackRef.current.push({
      kind: "page",
      pageIndex,
      page: shallowClonePage(pg),
    });
    if (undoStackRef.current.length > 50) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
  }, []);

  const commitEditingText = useCallback(
    (options?: { keepTool?: boolean; removeIfEmpty?: boolean }) => {
      if (textCommitTimerRef.current !== null) {
        window.clearTimeout(textCommitTimerRef.current);
        textCommitTimerRef.current = null;
      }
      const active = editingTextRef.current;
      if (!active) return;
      editingTextRef.current = null;
      setEditingText(null);
      const pg = pagesRef.current[active.pageIndex];
      if (pg) {
        const trimmed = active.item.text.trim();
        const existingIdx = pg.texts?.findIndex((t) => t.id === active.textId) ?? -1;
        if (!trimmed) {
          if (existingIdx >= 0 && options?.removeIfEmpty !== false) {
            pg.texts = pg.texts?.filter((t) => t.id !== active.textId);
            if (pg.texts && pg.texts.length === 0) delete pg.texts;
            commitDocument(undefined, { syncPagesState: true });
          }
        } else {
          const cleanItem: SketchTextItem = { ...active.item };
          if (!pg.texts) pg.texts = [];
          if (existingIdx >= 0) {
            pg.texts[existingIdx] = cleanItem;
          } else {
            pg.texts.push(cleanItem);
          }
          commitDocument(undefined, { syncPagesState: true });
        }
        invalidatePageCache(pg.id);
      }
      redrawCommittedLayer();
    },
    [commitDocument, invalidatePageCache, redrawCommittedLayer]
  );

  const openTextBlockForEditing = useCallback(
    (pageIndex: number, item: SketchTextItem, isNew: boolean) => {
      commitEditingText({ keepTool: true });
      const nextState = {
        pageIndex,
        textId: item.id,
        item: { ...item },
        isNew,
        undoPushed: false,
      };
      editingTextRef.current = nextState;
      setEditingText({
        pageIndex,
        textId: item.id,
        item: { ...item },
        isNew,
      });
      const pg = pagesRef.current[pageIndex];
      if (pg) invalidatePageCache(pg.id);
      redrawCommittedLayer();
      requestAnimationFrame(() => {
        const ta = textAreaRef.current;
        if (ta) {
          ta.focus();
          const len = ta.value.length;
          ta.setSelectionRange(len, len);
        }
      });
    },
    [commitEditingText, invalidatePageCache, redrawCommittedLayer]
  );

  const updateEditingTextItem = useCallback(
    (updater: (prev: SketchTextItem) => SketchTextItem) => {
      const cur = editingTextRef.current;
      if (!cur) return;
      if (!cur.undoPushed) {
        pushPageUndo(cur.pageIndex);
        cur.undoPushed = true;
      }
      const nextItem = updater(cur.item);
      cur.item = nextItem;
      const pg = pagesRef.current[cur.pageIndex];
      if (pg) {
        if (!pg.texts) pg.texts = [];
        const idx = pg.texts.findIndex((t) => t.id === cur.textId);
        if (idx >= 0) pg.texts[idx] = { ...nextItem };
        else pg.texts.push({ ...nextItem });
        dirtyDocRef.current = true;
        if (textCommitTimerRef.current !== null) {
          window.clearTimeout(textCommitTimerRef.current);
        }
        textCommitTimerRef.current = window.setTimeout(() => {
          textCommitTimerRef.current = null;
          commitDocument(undefined, { syncPagesState: true });
        }, 320);
      }
      setEditingText({
        pageIndex: cur.pageIndex,
        textId: cur.textId,
        item: { ...nextItem },
        isNew: cur.isNew,
      });
      requestAnimationFrame(() => {
        syncTextOverlayPosition();
      });
    },
    [commitDocument, pushPageUndo, syncTextOverlayPosition]
  );

  const handleDeleteEditingText = useCallback(() => {
    const cur = editingTextRef.current;
    if (!cur) return;
    pushPageUndo(cur.pageIndex);
    const pg = pagesRef.current[cur.pageIndex];
    if (pg?.texts) {
      pg.texts = pg.texts.filter((t) => t.id !== cur.textId);
      if (pg.texts.length === 0) delete pg.texts;
      invalidatePageCache(pg.id);
    }
    editingTextRef.current = null;
    setEditingText(null);
    commitDocument(undefined, { syncPagesState: true });
    redrawCommittedLayer();
  }, [commitDocument, invalidatePageCache, pushPageUndo, redrawCommittedLayer]);

  const handleInsertLinePrefixInText = useCallback(
    (prefix: string) => {
      const ta = textAreaRef.current;
      const cur = editingTextRef.current;
      if (!cur) return;
      const val = cur.item.text;
      const pos = ta ? ta.selectionStart ?? val.length : val.length;
      const lineStart = val.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;
      const existing = val.slice(lineStart);
      let nextVal: string;
      let nextCursor: number;
      if (existing.startsWith(prefix)) {
        nextVal = val.slice(0, lineStart) + existing.slice(prefix.length);
        nextCursor = Math.max(lineStart, pos - prefix.length);
      } else {
        nextVal = val.slice(0, lineStart) + prefix + existing;
        nextCursor = pos + prefix.length;
      }
      updateEditingTextItem((prev) => ({ ...prev, text: nextVal }));
      requestAnimationFrame(() => {
        if (textAreaRef.current) {
          textAreaRef.current.focus();
          textAreaRef.current.setSelectionRange(nextCursor, nextCursor);
        }
      });
    },
    [updateEditingTextItem]
  );

  const findTextItemAtPoint = useCallback(
    (page: SketchPage, x: number, y: number): SketchTextItem | null => {
      if (!page.texts || page.texts.length === 0) return null;
      const probeCanvas = baseCanvasRef.current;
      const probeCtx = probeCanvas?.getContext("2d");
      for (let i = page.texts.length - 1; i >= 0; i -= 1) {
        const item = page.texts[i];
        const h = probeCtx
          ? estimateSketchTextHeight(probeCtx, item)
          : Math.max(36, Math.round((item.fontSize ?? 22) * 1.6));
        const pad = 12;
        if (
          x >= item.x - pad &&
          x <= item.x + item.w + pad &&
          y >= item.y - pad &&
          y <= item.y + h + pad
        ) {
          return item;
        }
      }
      return null;
    },
    []
  );

  const toggleCheckboxAtPoint = useCallback(
    (pageIndex: number, x: number, y: number): boolean => {
      const page = pagesRef.current[pageIndex];
      if (!page?.texts || page.texts.length === 0) return false;
      const probeCtx = baseCanvasRef.current?.getContext("2d");
      if (!probeCtx) return false;

      for (let i = page.texts.length - 1; i >= 0; i -= 1) {
        const item = page.texts[i];
        if (!item.text.includes("☐") && !item.text.includes("☑")) continue;
        const fontSize = Math.min(64, Math.max(12, Math.round(item.fontSize ?? 22)));
        const lineHeight = Math.round(fontSize * 1.42);
        probeCtx.save();
        probeCtx.font = `${item.italic ? "italic" : "normal"} ${item.bold ? 700 : 400} ${fontSize}px "IBM Plex Sans", system-ui, -apple-system, sans-serif`;
        const visualLines = wrapSketchTextLines(probeCtx, item.text, item.w);
        probeCtx.restore();

        const rawParas = item.text.replace(/\r\n/g, "\n").split("\n");
        let vIdx = 0;
        for (let pIdx = 0; pIdx < rawParas.length; pIdx += 1) {
          const para = rawParas[pIdx];
          if (para.startsWith("☐ ") || para.startsWith("☑ ")) {
            const ly = item.y + vIdx * lineHeight;
            if (
              x >= item.x - 14 &&
              x <= item.x + Math.max(36, fontSize * 1.8) &&
              y >= ly - 8 &&
              y <= ly + lineHeight + 6
            ) {
              pushPageUndo(pageIndex);
              const toggled = para.startsWith("☐ ")
                ? `☑ ${para.slice(2)}`
                : `☐ ${para.slice(2)}`;
              rawParas[pIdx] = toggled;
              const updatedText = rawParas.join("\n");
              page.texts[i] = { ...item, text: updatedText };
              invalidatePageCache(page.id);
              redrawCommittedLayer();
              commitDocument();
              return true;
            }
          }
          // Advance visual line cursor conservatively for wrapped paragraphs
          if (!para) {
            vIdx += 1;
          } else {
            probeCtx.save();
            probeCtx.font = `${item.italic ? "italic" : "normal"} ${item.bold ? 700 : 400} ${fontSize}px "IBM Plex Sans", system-ui, -apple-system, sans-serif`;
            const pLines = wrapSketchTextLines(probeCtx, para, item.w);
            probeCtx.restore();
            vIdx += Math.max(1, pLines.length);
          }
          if (vIdx >= visualLines.length) break;
        }
      }
      return false;
    },
    [commitDocument, invalidatePageCache, pushPageUndo, redrawCommittedLayer]
  );

  // Track visualViewport keyboard height so the bottom text formatting bar stays above soft keyboard
  useEffect(() => {
    const updateInset = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setKeyboardInset(0);
        return;
      }
      setKeyboardInset(Math.max(0, Math.round(window.innerHeight - (vv.offsetTop + vv.height))));
    };
    updateInset();
    window.addEventListener("resize", updateInset, { passive: true });
    window.visualViewport?.addEventListener("resize", updateInset);
    window.visualViewport?.addEventListener("scroll", updateInset);
    return () => {
      window.removeEventListener("resize", updateInset);
      window.visualViewport?.removeEventListener("resize", updateInset);
      window.visualViewport?.removeEventListener("scroll", updateInset);
    };
  }, []);

  const switchTool = useCallback(
    (nextTool: PenToolMode) => {
      if (editingTextRef.current && nextTool !== "text") {
        commitEditingText({ keepTool: true });
      }
      resetTransientPointerState({ commitActiveStroke: true });
      canvasTapRef.current = null;
      if (nextTool === "pen" || nextTool === "hl") {
        setLastWritingTool(nextTool);
        saveMobilePrefs({ lastTool: nextTool });
      } else if (nextTool === "text") {
        saveMobilePrefs({ lastTool: "text" });
      }
      toolRef.current = nextTool;
      setTool(nextTool);
      setOpenPopover(null);
      if (nextTool === "text" && !readOnlyModeRef.current && !editingTextRef.current) {
        const pageIdx = activePageIndexRef.current;
        const pg = pagesRef.current[pageIdx];
        if (pg && (!pg.texts || pg.texts.length === 0)) {
          const prefs = userPrefsRef.current;
          const pw = pg.w ?? baseWidth;
          const ph = pg.h || PEN_NOTE_DEFAULT_HEIGHT;
          const { offsetY, scrollY: sy, effectiveScale, layouts } = getScaleAndPan();
          const lay = layouts[pageIdx];
          const visibleDocY = lay
            ? (sy - offsetY + 96) / Math.max(0.25, effectiveScale) - lay.top
            : 64;
          const spawnY = Math.round(Math.max(40, Math.min(ph - 120, visibleDocY)));
          const fresh: SketchTextItem = {
            id: makeTextBlockId(),
            x: 52,
            y: spawnY,
            w: Math.max(260, pw - 104),
            text: "",
            fontSize: prefs.textFontSize,
            color: prefs.textColor,
            ...(prefs.textBold ? { bold: true } : {}),
            ...(prefs.textItalic ? { italic: true } : {}),
            ...(prefs.textUnderline ? { underline: true } : {}),
            ...(prefs.textAlign !== "left" ? { align: prefs.textAlign } : {}),
          };
          openTextBlockForEditing(pageIdx, fresh, true);
        } else {
          showToast("Tap on the page to type or edit text", 1500);
        }
      }
    },
    [
      baseWidth,
      commitEditingText,
      getScaleAndPan,
      openTextBlockForEditing,
      resetTransientPointerState,
      showToast,
    ]
  );

  const pushUndoSnapshot = useCallback(() => {
    undoStackRef.current.push({
      kind: "pages",
      pages: shallowClonePages(pagesRef.current),
    });
    if (undoStackRef.current.length > 50) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
  }, []);

  // Re-initialize ONLY when switching to a different note ID
  useEffect(() => {
    if (noteIdRef.current === note.id) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const prevId = noteIdRef.current;
    const prevTitle = titleRef.current.trim() || "Untitled Pen Note";
    const prevContent = dirtyDocRef.current
      ? buildCurrentSerializedContent()
      : contentRef.current;
    if (
      prevTitle !== lastSavedRef.current.title ||
      prevContent !== lastSavedRef.current.content
    ) {
      void onSaveNoteRef.current(prevId, {
        title: prevTitle,
        content: prevContent,
      });
    }

    noteIdRef.current = note.id;
    editingTextRef.current = null;
    setEditingText(null);
    const parsed = parsePenNoteContent(note.content);
    pagesRef.current = clonePages(parsed.pages);
    setPagesState(pagesRef.current);
    activePageIndexRef.current = 0;
    setActivePageIndex(0);
    paperBgRef.current = parsed.bg;
    setPaperBg(parsed.bg);
    noteCoverRef.current = parsed.cover;
    setNoteCover(parsed.cover);
    const nextAudio = parsed.audio ?? [];
    audioMemosRef.current = nextAudio;
    setAudioMemos(nextAudio);
    setVoiceBarVisible(nextAudio.length > 0);
    setActiveAudioId(nextAudio[0]?.id ?? null);
    const nextOcr = parsed.ocrText ?? "";
    ocrTextRef.current = nextOcr;
    setSelection(null);
    setSelectedImage(null);
    selectedImageRef.current = null;
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoCount(0);
    setRedoCount(0);
    cancelInertia();
    invalidatePageCache();
    zoomRef.current = 1;
    setZoom(1);
    setIsTransformActive(false);
    panXRef.current = 0;
    scrollYRef.current = 0;
    setScrollY(0);
    setTitle(note.title);
    titleRef.current = note.title;
    contentRef.current = note.content;
    dirtyDocRef.current = false;
    lastSavedRef.current = { title: note.title, content: note.content };
    setSaveState("saved");
    setSaveError(null);
    refreshPalette();
    commitViewportNow(1, 0, 0);
  }, [
    buildCurrentSerializedContent,
    cancelInertia,
    commitViewportNow,
    invalidatePageCache,
    note.content,
    note.id,
    note.title,
    refreshPalette,
  ]);

  useEffect(() => {
    const onBlurOrHide = () => {
      if (document.hidden) {
        resetTransientPointerState({ commitActiveStroke: true });
      }
    };
    const onWindowBlur = () => {
      resetTransientPointerState({ commitActiveStroke: true });
    };
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("visibilitychange", onBlurOrHide);
    return () => {
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("visibilitychange", onBlurOrHide);
      if (inertiaRafRef.current !== 0) {
        cancelAnimationFrame(inertiaRafRef.current);
        inertiaRafRef.current = 0;
      }
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (scrollHideTimerRef.current !== null) {
        window.clearTimeout(scrollHideTimerRef.current);
      }
      if (viewportSyncTimerRef.current !== null) {
        window.clearTimeout(viewportSyncTimerRef.current);
      }
      if (viewportRafRef.current !== 0) {
        cancelAnimationFrame(viewportRafRef.current);
      }
      if (rafDrawRef.current !== 0) {
        cancelAnimationFrame(rafDrawRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (shapeHoldTimerRef.current !== null) {
        window.clearTimeout(shapeHoldTimerRef.current);
      }
      const activeDraft = editingTextRef.current;
      if (activeDraft) {
        const pg = pagesRef.current[activeDraft.pageIndex];
        if (pg) {
          const trimmed = activeDraft.item.text.trim();
          if (!trimmed) {
            if (pg.texts) {
              pg.texts = pg.texts.filter((t) => t.id !== activeDraft.textId);
              if (pg.texts.length === 0) delete pg.texts;
            }
          } else {
            if (!pg.texts) pg.texts = [];
            const idx = pg.texts.findIndex((t) => t.id === activeDraft.textId);
            if (idx >= 0) pg.texts[idx] = { ...activeDraft.item };
            else pg.texts.push({ ...activeDraft.item });
          }
          dirtyDocRef.current = true;
        }
        editingTextRef.current = null;
      }
      const nextTitle = titleRef.current.trim() || "Untitled Note";
      const nextContent = dirtyDocRef.current
        ? buildCurrentSerializedContent()
        : contentRef.current;
      if (
        nextTitle !== lastSavedRef.current.title ||
        nextContent !== lastSavedRef.current.content
      ) {
        void onSaveNoteRef.current(noteIdRef.current, {
          title: nextTitle,
          content: nextContent,
        });
      }
    };
  }, [buildCurrentSerializedContent, resetTransientPointerState]);

  // Observe stage size and theme attribute changes
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const measureAndDraw = () => {
      if (activeStrokeRef.current || activePointerIdRef.current !== null) {
        pendingResizeRef.current = true;
        return;
      }
      pendingResizeRef.current = false;
      const oldMetrics = getScaleAndPan(zoomRef.current, panXRef.current, scrollYRef.current);
      const oldH = stageSizeRef.current.h;
      const anchorDocY = (oldH / 2 - oldMetrics.offsetY + oldMetrics.scrollY) / oldMetrics.effectiveScale;
      const w = Math.max(240, stage.clientWidth);
      const h = Math.max(200, stage.clientHeight);
      const sizeChanged = w !== stageSizeRef.current.w || h !== stageSizeRef.current.h;
      stageSizeRef.current = { w, h };
      setStageSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      const nextIsPortrait = window.innerHeight > window.innerWidth;
      const nextIsNarrow = window.innerWidth < 640;
      setViewportOrientation((prev) => {
        if (prev.isPortrait !== nextIsPortrait) {
          setOpenPopover(null);
          setNoteMenuOpen(false);
        }
        return prev.isPortrait === nextIsPortrait && prev.isNarrow === nextIsNarrow
          ? prev
          : { isPortrait: nextIsPortrait, isNarrow: nextIsNarrow };
      });
      refreshPalette();
      if (sizeChanged) {
        const nextMetrics = getScaleAndPan(zoomRef.current, panXRef.current, scrollYRef.current);
        const preservedScrollY =
          anchorDocY * nextMetrics.effectiveScale - (h / 2 - nextMetrics.offsetY);
        commitViewportNow(zoomRef.current, panXRef.current, preservedScrollY);
        requestAnimationFrame(updateToolbarScrollCue);
      } else {
        commitViewportNow(zoomRef.current, panXRef.current, scrollYRef.current);
      }
    };

    measureAndDraw();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measureAndDraw);
      ro.observe(stage);
    }

    const mo = new MutationObserver(() => {
      refreshPalette();
      invalidatePageCache();
      redrawCommittedLayer();
      redrawLiveLayer();
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => {
      ro?.disconnect();
      mo.disconnect();
    };
  }, [
    commitViewportNow,
    getScaleAndPan,
    invalidatePageCache,
    redrawCommittedLayer,
    redrawLiveLayer,
    refreshPalette,
    updateToolbarScrollCue,
  ]);

  const wheelHandlerRef = useRef<(e: WheelEvent) => void>(() => {});

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      wheelHandlerRef.current(e);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      stage.removeEventListener("wheel", onWheel);
    };
  }, []);

  // Stop Android WebView / browser scrolling strictly on the canvas (never on floating UI buttons inside stageRef)
  useEffect(() => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return;

    const preventTouchDefault = (e: TouchEvent) => {
      e.preventDefault();
    };

    canvas.addEventListener("touchstart", preventTouchDefault, { passive: false });
    canvas.addEventListener("touchmove", preventTouchDefault, { passive: false });

    return () => {
      canvas.removeEventListener("touchstart", preventTouchDefault);
      canvas.removeEventListener("touchmove", preventTouchDefault);
    };
  }, []);

  useEffect(() => {
    const win = window as Window & {
      __puggyEditorFlushSave?: () => void;
      __puggyEditorHandleBack?: () => boolean;
    };
    win.__puggyEditorFlushSave = () => {
      void flushSave();
    };
    win.__puggyEditorHandleBack = () => {
      if (editingTextRef.current) {
        commitEditingText({ keepTool: true });
        return true;
      }
      if (clearPageConfirmOpen) {
        setClearPageConfirmOpen(false);
        return true;
      }
      if (eyedropperActiveRef.current) {
        eyedropperActiveRef.current = false;
        setEyedropperActive(false);
        return true;
      }
      if (colorPickerOpen) {
        setColorPickerOpen(false);
        return true;
      }
      if (openPopover) {
        setOpenPopover(null);
        return true;
      }
      if (noteMenuOpen) {
        setNoteMenuOpen(false);
        return true;
      }
      if (noteStyleModalOpen) {
        setNoteStyleModalOpen(false);
        return true;
      }
      if (stickersModalOpen) {
        setStickersModalOpen(false);
        return true;
      }
      if (findOpen) {
        setFindOpen(false);
        return true;
      }
      if (exportModalOpen) {
        setExportModalOpen(false);
        return true;
      }
      if (pageDrawerOpen) {
        setPageDrawerOpen(false);
        return true;
      }
      if (floatingRefOpen) {
        setFloatingRefOpen(false);
        return true;
      }
      if (selectedImageRef.current) {
        selectedImageRef.current = null;
        setSelectedImage(null);
        redrawLiveLayer();
        return true;
      }
      if (selectionRef.current) {
        selectionRef.current = null;
        setSelection(null);
        redrawLiveLayer();
        return true;
      }
      return false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (win.__puggyEditorHandleBack?.()) {
          e.preventDefault();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      delete win.__puggyEditorFlushSave;
      delete win.__puggyEditorHandleBack;
    };
  }, [
    clearPageConfirmOpen,
    colorPickerOpen,
    commitEditingText,
    exportModalOpen,
    findOpen,
    floatingRefOpen,
    flushSave,
    noteMenuOpen,
    noteStyleModalOpen,
    openPopover,
    pageDrawerOpen,
    redrawLiveLayer,
    stickersModalOpen,
  ]);

  useEffect(() => {
    if (!openPopover && !noteMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        openPopover &&
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        !penBtnRef.current?.contains(target) &&
        !hlBtnRef.current?.contains(target) &&
        !eraserBtnRef.current?.contains(target) &&
        !toolsMoreBtnRef.current?.contains(target)
      ) {
        setOpenPopover(null);
      }
      if (noteMenuOpen && noteMenuRef.current && !noteMenuRef.current.contains(target)) {
        setNoteMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [noteMenuOpen, openPopover]);

  const toggleToolbarPopover = (
    which: Exclude<OpenPopover, null>,
    el: HTMLButtonElement | null
  ) => {
    if (openPopover === which) {
      setOpenPopover(null);
      return;
    }
    if (el) {
      const rect = el.getBoundingClientRect();
      const maxLeft = Math.max(8, window.innerWidth - 302);
      const top = Math.max(48, Math.round(rect.bottom + 6));
      const vvH = window.visualViewport?.height ?? window.innerHeight;
      setPopoverCoords({
        top,
        left: Math.max(8, Math.min(maxLeft, Math.round(rect.left))),
        maxHeight: Math.max(200, Math.floor(vvH - top - 16)),
      });
    }
    setNoteMenuOpen(false);
    setColorPickerOpen(false);
    setEyedropperActive(false);
    setOpenPopover(which);
  };

  const clientToPagePoint = useCallback(
    (
      clientX: number,
      clientY: number,
      lockedPageIndex?: number
    ): { pageIndex: number; x: number; y: number } | null => {
      const stage = stageRef.current;
      if (!stage) return null;
      const rect = stage.getBoundingClientRect();
      const { effectiveScale, panX, offsetY, scrollY: sy, layouts } = getScaleAndPan();
      const docX = (clientX - rect.left - panX) / effectiveScale;
      const docY = (clientY - rect.top - offsetY + sy) / effectiveScale;

      let chosen = layouts[0];
      if (typeof lockedPageIndex === "number" && layouts[lockedPageIndex]) {
        chosen = layouts[lockedPageIndex];
      } else if (scrollDirectionRef.current === "horizontal") {
        for (const l of layouts) {
          if (docX <= l.left + l.width + PAGE_GAP / 2) {
            chosen = l;
            break;
          }
          chosen = l;
        }
      } else if (scrollDirectionRef.current === "book") {
        for (const l of layouts) {
          if (
            docY >= l.top - PAGE_GAP / 2 &&
            docY <= l.top + l.height + PAGE_GAP / 2 &&
            docX >= l.left - 12 &&
            docX <= l.left + l.width + 12
          ) {
            chosen = l;
            break;
          }
          if (docY <= l.top + l.height + PAGE_GAP / 2) {
            chosen = l;
          }
        }
      } else {
        for (const l of layouts) {
          if (docY <= l.top + l.height + PAGE_GAP / 2) {
            chosen = l;
            break;
          }
          chosen = l;
        }
      }
      if (!chosen) return null;
      const x = Math.round(Math.max(0, Math.min(chosen.width, docX - chosen.left)) * 100) / 100;
      const y =
        Math.round(Math.max(0, Math.min(chosen.height, docY - chosen.top)) * 100) / 100;
      return { pageIndex: chosen.index, x, y };
    },
    [getScaleAndPan]
  );

  const extractPressure = (e: PointerEvent | React.PointerEvent): number => {
    const isStylus =
      e.pointerType === "pen" || Boolean(getAndroidPalmBridge()?.isStylusDown?.());
    const rawP = isStylus ? e.pressure : 0.5;
    return Math.round(
      Math.min(1, Math.max(0.05, rawP > 0 ? rawP : 0.5)) * 100
    ) / 100;
  };

  const eraseAtPoint = (pageIndex: number, lx: number, ly: number): boolean => {
    const page = pagesRef.current[pageIndex];
    if (!page || page.strokes.length === 0) return false;

    const r = eraserSizeRef.current;
    if (eraserModeRef.current === "stroke") {
      let changed = false;
      const remaining: SketchStroke[] = [];
      for (const st of page.strokes) {
        if (hitTestStroke(lx, ly, st, r)) {
          changed = true;
        } else {
          remaining.push(st);
        }
      }
      if (!changed) return false;
      if (!erasedDirtyRef.current) {
        pushPageUndo(pageIndex);
        erasedDirtyRef.current = true;
      }
      page.strokes = remaining;
      invalidatePageCache(page.id);
      return true;
    }

    let changed = false;
    const nextStrokes: SketchStroke[] = [];
    for (const st of page.strokes) {
      const pieces = eraseStrokeArea(st, lx, ly, r);
      if (pieces === null) {
        nextStrokes.push(st);
      } else {
        changed = true;
        nextStrokes.push(...pieces);
      }
    }
    if (!changed) return false;

    if (!erasedDirtyRef.current) {
      pushPageUndo(pageIndex);
      erasedDirtyRef.current = true;
    }
    page.strokes = nextStrokes;
    invalidatePageCache(page.id);
    return true;
  };

  const handleUndo = () => {
    if (editingTextRef.current) {
      const editedPage = pagesRef.current[editingTextRef.current.pageIndex];
      editingTextRef.current = null;
      setEditingText(null);
      if (editedPage) invalidatePageCache(editedPage.id);
    }
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    if (entry.kind === "page") {
      const curPg = pagesRef.current[entry.pageIndex];
      redoStackRef.current.push(
        curPg
          ? { kind: "page", pageIndex: entry.pageIndex, page: shallowClonePage(curPg) }
          : { kind: "pages", pages: shallowClonePages(pagesRef.current) }
      );
      if (entry.pageIndex < pagesRef.current.length) {
        const next = [...pagesRef.current];
        next[entry.pageIndex] = shallowClonePage(entry.page);
        pagesRef.current = next;
        invalidatePageCache(entry.page.id);
      }
    } else {
      redoStackRef.current.push({
        kind: "pages",
        pages: shallowClonePages(pagesRef.current),
      });
      pagesRef.current = shallowClonePages(entry.pages);
      invalidatePageCache();
    }
    if (activePageIndexRef.current >= pagesRef.current.length) {
      activePageIndexRef.current = Math.max(0, pagesRef.current.length - 1);
      setActivePageIndex(activePageIndexRef.current);
    }
    setSelection(null);
    setSelectedImage(null);
    selectedImageRef.current = null;
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    redrawCommittedLayer();
    redrawLiveLayer();
    commitDocument(undefined, { syncPagesState: true });
  };

  const handleRedo = () => {
    if (editingTextRef.current) {
      const editedPage = pagesRef.current[editingTextRef.current.pageIndex];
      editingTextRef.current = null;
      setEditingText(null);
      if (editedPage) invalidatePageCache(editedPage.id);
    }
    const entry = redoStackRef.current.pop();
    if (!entry) return;
    if (entry.kind === "page") {
      const curPg = pagesRef.current[entry.pageIndex];
      undoStackRef.current.push(
        curPg
          ? { kind: "page", pageIndex: entry.pageIndex, page: shallowClonePage(curPg) }
          : { kind: "pages", pages: shallowClonePages(pagesRef.current) }
      );
      if (entry.pageIndex < pagesRef.current.length) {
        const next = [...pagesRef.current];
        next[entry.pageIndex] = shallowClonePage(entry.page);
        pagesRef.current = next;
        invalidatePageCache(entry.page.id);
      }
    } else {
      undoStackRef.current.push({
        kind: "pages",
        pages: shallowClonePages(pagesRef.current),
      });
      pagesRef.current = shallowClonePages(entry.pages);
      invalidatePageCache();
    }
    setSelection(null);
    setSelectedImage(null);
    selectedImageRef.current = null;
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    redrawCommittedLayer();
    redrawLiveLayer();
    commitDocument(undefined, { syncPagesState: true });
  };

  const handleExportPenNote = async (kind: "pdf" | "png" | "md") => {
    commitEditingText({ keepTool: true });
    setNoteMenuOpen(false);
    setExportModalOpen(false);
    if (exportingKind) return;
    setExportingKind(kind);
    try {
      const cleanName =
        (titleRef.current.trim() || "Untitled Note")
          .replace(/[\\/:*?"<>|]/g, "_")
          .slice(0, 64) || "note";

      if (kind === "md") {
        const currentSerialized = buildCurrentSerializedContent();
        const combinedText = extractPenNotePlainText(currentSerialized).trim();
        const pageCount = pagesRef.current.length;
        const lines = [
          `# ${titleRef.current.trim() || "Untitled Note"}`,
          "",
          `Pages: ${pageCount}`,
        ];
        if (combinedText) {
          lines.push("", combinedText);
        } else {
          lines.push(
            "",
            "(Note exported from puggyNote. Add typed text or run OCR to include text.)"
          );
        }
        const mdBlob = new Blob([lines.join("\n") + "\n"], {
          type: "text/markdown;charset=utf-8",
        });
        const res = await shareOrDownloadExportBlob(mdBlob, `${cleanName}.md`, "text/markdown");
        showToast(res === "shared" ? "Shared Markdown" : "Exported Markdown (.md)");
        return;
      }

      refreshPalette();
      const tokens = themeTokensRef.current;
      const baseOpts = {
        defaultWidth: baseWidth,
        defaultBg: paperBgRef.current,
        palette: paletteCacheRef.current,
        paperCol: tokens.paperCol,
        borderCol: tokens.borderCol,
        accentCol: tokens.accentCol,
        imageCache: pdfImageCacheRef.current,
      };

      if (kind === "pdf") {
        const blob = await exportPenNoteToPdfBlob(pagesRef.current, baseOpts);
        const res = await shareOrDownloadExportBlob(blob, `${cleanName}.pdf`, "application/pdf");
        showToast(res === "shared" ? "Shared PDF" : "Exported PDF");
      } else {
        const page = pagesRef.current[activePageIndexRef.current] ?? pagesRef.current[0];
        if (!page) return;
        const pageTag =
          pagesRef.current.length > 1 ? `-p${activePageIndexRef.current + 1}` : "";
        const blob = await exportPageToPngBlob(page, baseOpts);
        const res = await shareOrDownloadExportBlob(
          blob,
          `${cleanName}${pageTag}.png`,
          "image/png"
        );
        showToast(res === "shared" ? "Shared page PNG" : "Exported page PNG");
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      showToast(err instanceof Error ? err.message : "Could not export pen note.");
    } finally {
      setExportingKind(null);
    }
  };

  const handleClearActivePage = () => {
    commitEditingText({ keepTool: true });
    const idx = activePageIndexRef.current;
    const page = pagesRef.current[idx];
    setOpenPopover(null);
    if (
      !page ||
      (page.strokes.length === 0 &&
        (!page.texts || page.texts.length === 0) &&
        (!page.images || page.images.length === 0))
    ) {
      showToast("Page is already empty");
      return;
    }
    setClearPageConfirmOpen(true);
  };

  const confirmClearActivePage = () => {
    setClearPageConfirmOpen(false);
    commitEditingText({ keepTool: true });
    const idx = activePageIndexRef.current;
    const page = pagesRef.current[idx];
    if (!page) return;
    pushPageUndo(idx);
    page.strokes = [];
    delete page.texts;
    delete page.images;
    invalidatePageCache(page.id);
    setSelection(null);
    setSelectedImage(null);
    selectedImageRef.current = null;
    redrawCommittedLayer();
    redrawLiveLayer();
    commitDocument(undefined, { syncPagesState: true });
    showToast(`Cleared Page ${idx + 1}`);
  };

  const handleExtendActivePage = () => {
    const idx = activePageIndexRef.current;
    const page = pagesRef.current[idx];
    if (!page || page.h >= SKETCH_MAX_HEIGHT) return;
    pushPageUndo(idx);
    page.h = Math.min(SKETCH_MAX_HEIGHT, page.h + PEN_NOTE_STEP_HEIGHT);
    invalidatePageCache(page.id);
    redrawCommittedLayer();
    redrawLiveLayer();
    commitDocument();
    showToast("Extended page height");
  };

  const handleApplyNoteStyle = ({
    bg: nextBg,
    scope,
    cover: nextCover,
    orientation: nextOrientation,
    paperColor: nextPaperColor,
    invertPdfDark: nextInvertPdf,
  }: {
    bg: SketchPaperBg;
    scope: NoteStyleScope;
    cover?: string;
    orientation: PenPageOrientation;
    paperColor?: string;
    invertPdfDark: boolean;
  }) => {
    paperBgRef.current = nextBg;
    setPaperBg(nextBg);
    noteCoverRef.current = nextCover;
    setNoteCover(nextCover);
    pageOrientationRef.current = nextOrientation;
    setPageOrientation(nextOrientation);
    docPaperColorRef.current = nextPaperColor;
    setDocPaperColor(nextPaperColor);
    invertPdfDarkRef.current = nextInvertPdf;
    setInvertPdfDark(nextInvertPdf);

    const targetW =
      nextOrientation === "landscape"
        ? PEN_NOTE_LANDSCAPE_WIDTH
        : PEN_NOTE_DEFAULT_WIDTH;
    const targetH =
      nextOrientation === "landscape"
        ? PEN_NOTE_LANDSCAPE_HEIGHT
        : PEN_NOTE_DEFAULT_HEIGHT;

    if (scope === "all") {
      pagesRef.current.forEach((pg) => {
        pg.bg = nextBg;
        pg.paperColor = nextPaperColor;
        if (!pg.pdfBg?.attId) {
          pg.w = targetW;
          pg.h = targetH;
        }
        invalidatePageCache(pg.id);
      });
    } else {
      const activePage = pagesRef.current[activePageIndexRef.current];
      if (activePage) {
        activePage.bg = nextBg;
        activePage.paperColor = nextPaperColor;
        if (!activePage.pdfBg?.attId) {
          activePage.w = targetW;
          activePage.h = targetH;
        }
        invalidatePageCache(activePage.id);
      }
    }
    saveMobilePrefs({
      defaultPaperBg: nextBg,
      defaultPaperColor: nextPaperColor ?? null,
      defaultOrientation: nextOrientation,
      defaultInvertPdfDark: nextInvertPdf,
      defaultNoteStyleScope: scope,
    });
    commitViewportNow(1, 0, scrollYRef.current);
    redrawCommittedLayer();
    commitDocument({ bg: nextBg, cover: nextCover ?? null }, { syncPagesState: true });
    setNoteStyleModalOpen(false);
    setOpenPopover(null);
    showToast(nextCover ? "Updated note cover & page style" : "Updated note style");
  };

  const handleUploadCustomCover = async (file: File): Promise<string | null> => {
    if (!onUploadAttachment) return null;
    try {
      const att = await onUploadAttachment(note.id, file);
      return `att:${att.id}`;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not upload cover image.");
      return null;
    }
  };

  // Multi-page drawer actions
  const scrollToPage = useCallback((pageIndex: number) => {
    commitEditingText({ keepTool: true });
    const mode = scrollDirectionRef.current;
    const { layouts } = computePageLayouts(pagesRef.current, mode);
    const target = layouts[pageIndex];
    if (!target) return;
    cancelInertia();
    activePageIndexRef.current = pageIndex;
    setActivePageIndex(pageIndex);
    const { effectiveScale } = getScaleAndPan();
    if (mode === "horizontal") {
      applyViewportTransform(
        zoomRef.current,
        -Math.round(target.left * effectiveScale),
        0,
        true
      );
    } else {
      applyViewportTransform(
        zoomRef.current,
        panXRef.current,
        Math.max(0, Math.round(target.top * effectiveScale - 12)),
        true
      );
    }
  }, [applyViewportTransform, cancelInertia, commitEditingText, computePageLayouts, getScaleAndPan]);

  const handleTogglePageBookmark = (index: number) => {
    const pg = pagesRef.current[index];
    if (!pg) return;
    pg.bookmarked = !pg.bookmarked;
    commitDocument(undefined, { syncPagesState: true });
    showToast(pg.bookmarked ? `Bookmarked Page ${index + 1}` : `Removed bookmark from Page ${index + 1}`);
  };

  const insertTextBlockOnActivePage = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const idx = activePageIndexRef.current;
    const pg = pagesRef.current[idx];
    if (!pg) return;
    pushPageUndo(idx);
    const pw = pg.w ?? baseWidth;
    const nextY = pg.texts && pg.texts.length > 0
      ? Math.min(pg.h - 120, pg.texts[pg.texts.length - 1].y + 84)
      : 72;
    const fresh: SketchTextItem = {
      id: makeTextBlockId(),
      x: 56,
      y: Math.max(48, Math.round(nextY)),
      w: Math.max(240, pw - 112),
      text: trimmed,
      fontSize: 22,
      color: penColorRef.current,
    };
    if (!pg.texts) pg.texts = [];
    pg.texts.push(fresh);
    invalidatePageCache(pg.id);
    redrawCommittedLayer();
    commitDocument(undefined, { syncPagesState: true });
  }, [baseWidth, commitDocument, invalidatePageCache, pushPageUndo, redrawCommittedLayer]);

  const handleAddStickyNote = () => {
    const idx = activePageIndexRef.current;
    const pg = pagesRef.current[idx];
    if (!pg) return;
    pushPageUndo(idx);
    if (!pg.stickies) pg.stickies = [];
    const pw = pg.w ?? baseWidth;
    const offset = (pg.stickies.length % 4) * 26;
    const sticky: SketchStickyNote = {
      id: makeStickyId(),
      x: Math.min(pw - 260, 196 + offset),
      y: Math.min(pg.h - 190, 96 + offset),
      w: 240,
      h: 170,
      color: userPrefsRef.current.defaultStickyColor,
      text: "",
    };
    pg.stickies.push(sticky);
    setAutoEditStickyId(sticky.id);
    commitDocument(undefined, { syncPagesState: true });
    showToast("Sticky note added");
  };

  const handleUpdateStickyNote = useCallback(
    (pageIndex: number, sticky: SketchStickyNote, pushHistory: boolean) => {
      const pg = pagesRef.current[pageIndex];
      if (!pg?.stickies) return;
      if (pushHistory) pushPageUndo(pageIndex);
      pg.stickies = pg.stickies.map((sn) => (sn.id === sticky.id ? sticky : sn));
      commitDocument(undefined, { syncPagesState: true });
    },
    [commitDocument, pushPageUndo]
  );

  const handleDeleteStickyNote = useCallback(
    (pageIndex: number, stickyId: string) => {
      const pg = pagesRef.current[pageIndex];
      if (!pg?.stickies) return;
      pushPageUndo(pageIndex);
      pg.stickies = pg.stickies.filter((sn) => sn.id !== stickyId);
      if (pg.stickies.length === 0) delete pg.stickies;
      commitDocument(undefined, { syncPagesState: true });
      showToast("Sticky note deleted");
    },
    [commitDocument, pushPageUndo, showToast]
  );

  const handleSaveCurrentFavoritePen = () => {
    const nextSlot: SketchFavoriteSlot = {
      brush: toolRef.current === "hl" ? "hl" : penBrush,
      color: toolRef.current === "hl" ? hlColorRef.current : penColorRef.current,
      size: toolRef.current === "hl" ? hlSize : penSize,
    };
    const next = [...favoritePensRef.current.slice(-4), nextSlot];
    favoritePensRef.current = next;
    setFavoritePens(next);
    saveFavoritePens(next);
    commitDocument();
    showToast("Saved pen combo to Favorites");
  };

  const handleApplyFavoritePen = (slot: SketchFavoriteSlot) => {
    if (slot.brush === "hl") {
      switchTool("hl");
      setHlColorVal(slot.color);
      setHlSize(slot.size);
    } else {
      switchTool("pen");
      setPenBrush(slot.brush);
      setPenColorVal(slot.color);
      setPenSize(slot.size);
    }
    setOpenPopover(null);
  };

  const handleRemoveFavoritePen = (idx: number) => {
    const next = favoritePensRef.current.filter((_, i) => i !== idx);
    favoritePensRef.current = next;
    setFavoritePens(next);
    saveFavoritePens(next);
    commitDocument();
  };

  const handleChangeScrollDirection = (nextMode: PenScrollDirection) => {
    scrollDirectionRef.current = nextMode;
    setScrollDirection(nextMode);
    saveMobilePrefs({ defaultScrollDirection: nextMode });
    setOpenPopover(null);
    commitViewportNow(1, 0, 0);
    commitDocument();
    showToast(
      nextMode === "book"
        ? "2-Page Book spread enabled"
        : nextMode === "horizontal"
          ? "Horizontal paging enabled"
          : "Vertical scroll enabled"
    );
  };

  const handleAddBlankPage = () => {
    commitEditingText({ keepTool: true });
    pushUndoSnapshot();
    const newPage = createEmptyPenPage(paperBgRef.current, pagesRef.current.length + 1);
    pagesRef.current = [...pagesRef.current, newPage];
    const nextIdx = pagesRef.current.length - 1;
    activePageIndexRef.current = nextIdx;
    setActivePageIndex(nextIdx);
    commitDocument(undefined, { syncPagesState: true });
    commitViewportNow(zoomRef.current, panXRef.current, scrollYRef.current);
    window.setTimeout(() => scrollToPage(nextIdx), 30);
    setPageDrawerOpen(false);
    showToast(`Added Page ${nextIdx + 1}`);
  };

  const handleDuplicatePage = (index: number) => {
    commitEditingText({ keepTool: true });
    const src = pagesRef.current[index];
    if (!src) return;
    pushUndoSnapshot();
    const cloned = clonePages([src])[0];
    cloned.id = `page-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const next = [...pagesRef.current];
    next.splice(index + 1, 0, cloned);
    pagesRef.current = next;
    activePageIndexRef.current = index + 1;
    setActivePageIndex(index + 1);
    commitDocument(undefined, { syncPagesState: true });
    commitViewportNow(zoomRef.current, panXRef.current, scrollYRef.current);
  };

  const handleDeletePage = (index: number) => {
    commitEditingText({ keepTool: true });
    if (pagesRef.current.length <= 1) return;
    pushUndoSnapshot();
    const removed = pagesRef.current[index];
    if (removed) pageBitmapCacheRef.current.delete(removed.id);
    pagesRef.current = pagesRef.current.filter((_, i) => i !== index);
    const nextIdx = Math.min(index, pagesRef.current.length - 1);
    activePageIndexRef.current = nextIdx;
    setActivePageIndex(nextIdx);
    setSelection(null);
    setSelectedImage(null);
    selectedImageRef.current = null;
    commitDocument(undefined, { syncPagesState: true });
    commitViewportNow(zoomRef.current, panXRef.current, scrollYRef.current);
  };

  const handleMovePage = (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= pagesRef.current.length) return;
    pushUndoSnapshot();
    const next = [...pagesRef.current];
    const [item] = next.splice(index, 1);
    next.splice(targetIdx, 0, item);
    pagesRef.current = next;
    activePageIndexRef.current = targetIdx;
    setActivePageIndex(targetIdx);
    setSelection(null);
    setSelectedImage(null);
    selectedImageRef.current = null;
    commitDocument(undefined, { syncPagesState: true });
    commitViewportNow(zoomRef.current, panXRef.current, scrollYRef.current);
  };

  const handleImportPdfFile = async (file: File) => {
    if (!onUploadAttachment) {
      showToast("File upload is not available here.");
      return;
    }
    setPdfImporting(true);
    setPdfProgressLabel("Reading PDF...");
    try {
      const { slides, truncated } = await renderPdfToSlidePngs(
        file,
        baseWidth,
        (done, total) => setPdfProgressLabel(`Rendering ${done}/${total}...`)
      );
      if (slides.length === 0) {
        showToast("PDF had no pages to import.");
        return;
      }
      pushUndoSnapshot();
      const baseName = file.name.replace(/\.pdf$/i, "") || "slide";
      const createdPages: SketchPage[] = [];
      for (let i = 0; i < slides.length; i += 1) {
        const s = slides[i];
        setPdfProgressLabel(`Uploading slide ${i + 1}/${slides.length}...`);
        const imgFile = new File([s.blob], `${baseName}-p${s.pageNumber}.png`, {
          type: "image/png",
        });
        const att = await onUploadAttachment(note.id, imgFile, {
          width: s.width,
          height: s.height,
        });
        createdPages.push({
          id: `pdf-${Date.now().toString(36)}-${s.pageNumber}-${Math.random().toString(36).slice(2, 5)}`,
          w: s.width,
          h: Math.max(800, s.height),
          bg: "plain",
          pdfBg: { attId: att.id, page: s.pageNumber, label: file.name },
          strokes: [],
        });
      }

      // If single empty untouched starter page, replace it cleanly; else append
      const current = pagesRef.current;
      const shouldReplaceFirst =
        current.length === 1 &&
        current[0].strokes.length === 0 &&
        !current[0].pdfBg?.attId;
      pagesRef.current = shouldReplaceFirst
        ? createdPages
        : [...current, ...createdPages];

      const jumpIdx = shouldReplaceFirst ? 0 : current.length;
      activePageIndexRef.current = jumpIdx;
      setActivePageIndex(jumpIdx);
      commitDocument(undefined, { syncPagesState: true });
      redrawCommittedLayer();
      setPageDrawerOpen(false);
      window.setTimeout(() => scrollToPage(jumpIdx), 40);
      showToast(
        truncated
          ? `Imported first ${createdPages.length} slides`
          : `Imported ${createdPages.length} PDF slide${createdPages.length === 1 ? "" : "s"}`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to import PDF.");
    } finally {
      setPdfImporting(false);
      setPdfProgressLabel("");
    }
  };

  // Embedded canvas images (drop / paste / picker + 4-corner resize & move)
  const insertImageFileToPage = useCallback(
    async (file: File, dropClient?: { x: number; y: number }) => {
      if (!onUploadAttachment) {
        showToast("Image upload is not available here.");
        return;
      }
      try {
        const dims = await new Promise<{ width: number; height: number }>((resolve) => {
          const objUrl = URL.createObjectURL(file);
          const probe = new Image();
          probe.onload = () => {
            URL.revokeObjectURL(objUrl);
            resolve({
              width: Math.max(1, probe.naturalWidth || 400),
              height: Math.max(1, probe.naturalHeight || 300),
            });
          };
          probe.onerror = () => {
            URL.revokeObjectURL(objUrl);
            resolve({ width: 400, height: 300 });
          };
          probe.src = objUrl;
        });

        const att = await onUploadAttachment(note.id, file, {
          width: dims.width,
          height: dims.height,
        });

        let targetIdx = activePageIndexRef.current;
        let centerPt: { x: number; y: number } | null = null;
        if (dropClient) {
          const pt = clientToPagePoint(dropClient.x, dropClient.y);
          if (pt) {
            targetIdx = pt.pageIndex;
            centerPt = { x: pt.x, y: pt.y };
          }
        }
        const targetPage = pagesRef.current[targetIdx] ?? pagesRef.current[0];
        if (!targetPage) return;
        const pageIndex = pagesRef.current.indexOf(targetPage);
        const pageW = targetPage.w ?? baseWidth;
        const pageH = targetPage.h;
        const maxW = Math.round(pageW * 0.62);
        const aspect = dims.height / Math.max(1, dims.width);
        let drawW = Math.min(maxW, Math.max(180, dims.width));
        let drawH = Math.round(drawW * aspect);
        if (drawH > pageH * 0.72) {
          drawH = Math.round(pageH * 0.72);
          drawW = Math.max(80, Math.round(drawH / aspect));
        }

        let x = Math.round((pageW - drawW) / 2);
        let y = 120;
        if (centerPt) {
          x = Math.round(centerPt.x - drawW / 2);
          y = Math.round(centerPt.y - drawH / 2);
        } else {
          const { effectiveScale, scrollY: sy, layouts } = getScaleAndPan();
          const layout = layouts[pageIndex];
          if (layout) {
            const viewCenterLogicalY = (sy + stageSizeRef.current.h * 0.42) / effectiveScale;
            y = Math.round(viewCenterLogicalY - layout.top - drawH / 2);
          }
        }
        x = Math.max(12, Math.min(pageW - drawW - 12, x));
        y = Math.max(12, Math.min(pageH - drawH - 12, y));

        const imgItem: SketchImageItem = {
          id: `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          attId: att.id,
          x,
          y,
          w: drawW,
          h: drawH,
          name: file.name,
        };

        pushPageUndo(pageIndex);
        targetPage.images = [...(targetPage.images ?? []), imgItem];
        invalidatePageCache(targetPage.id);
        setSelection(null);
        selectionRef.current = null;
        const nextSelImg = { pageIndex, imageId: imgItem.id };
        selectedImageRef.current = nextSelImg;
        setSelectedImage(nextSelImg);
        redrawCommittedLayer();
        redrawLiveLayer();
        commitDocument(undefined, { syncPagesState: true });
        showToast("Inserted image. Drag corners to resize.");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not insert image.");
      }
    },
    [
      baseWidth,
      clientToPagePoint,
      commitDocument,
      getScaleAndPan,
      invalidatePageCache,
      note.id,
      onUploadAttachment,
      pushPageUndo,
      redrawCommittedLayer,
      redrawLiveLayer,
      showToast,
    ]
  );

  // Jump directly to matching page when opened from workspace search
  useEffect(() => {
    if (jumpedInitialPageRef.current) return;
    jumpedInitialPageRef.current = true;
    if (initialPageIndex > 0 && initialPageIndex < pagesRef.current.length) {
      window.setTimeout(() => {
        scrollToPage(initialPageIndex);
        if (initialSearchQuery.trim()) {
          showToast(
            `Jumped to Page ${initialPageIndex + 1} for "${initialSearchQuery.trim()}"`,
            2200
          );
        }
      }, 120);
    }
  }, [initialPageIndex, initialSearchQuery, scrollToPage, showToast]);

  // Receive shared media (PDF, image, text) forwarded from Android Share sheet
  useEffect(() => {
    const onSharedMedia = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        kind: "image" | "pdf" | "text";
        filename?: string;
        mimeType?: string;
        base64?: string;
        text?: string;
      }>).detail;
      if (!detail) return;
      if (detail.kind === "text" && detail.text?.trim()) {
        insertTextBlockOnActivePage(detail.text.trim());
        showToast("Inserted shared text on page");
        return;
      }
      if (!detail.base64) return;
      try {
        const binary = atob(detail.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        const mime =
          detail.mimeType || (detail.kind === "pdf" ? "application/pdf" : "image/png");
        const name =
          detail.filename || (detail.kind === "pdf" ? "shared.pdf" : "shared.png");
        const file = new File([bytes], name, { type: mime });
        if (detail.kind === "pdf") {
          void handleImportPdfFile(file);
        } else {
          void insertImageFileToPage(file);
        }
      } catch {
        showToast("Could not import shared file");
      }
    };
    window.addEventListener("puggy:insert-shared-media", onSharedMedia);
    return () => window.removeEventListener("puggy:insert-shared-media", onSharedMedia);
  });

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return;
      }
      if (readOnlyModeRef.current) return;
      const items = e.clipboardData?.items;
      const files: File[] = [];
      if (items) {
        for (let i = 0; i < items.length; i += 1) {
          const it = items[i];
          if (it.kind === "file" && it.type.startsWith("image/")) {
            const f = it.getAsFile();
            if (f) files.push(f);
          }
        }
      } else if (e.clipboardData?.files) {
        for (let i = 0; i < e.clipboardData.files.length; i += 1) {
          const f = e.clipboardData.files[i];
          if (f.type.startsWith("image/")) files.push(f);
        }
      }
      if (files.length === 0) return;
      e.preventDefault();
      for (const f of files) {
        void insertImageFileToPage(f);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [insertImageFileToPage]);

  const mutateSelectedImage = (
    fn: (item: SketchImageItem, pageWidth: number, pageHeight: number) => SketchImageItem | null
  ) => {
    const selImg = selectedImageRef.current;
    if (!selImg) return;
    const page = pagesRef.current[selImg.pageIndex];
    if (!page || !page.images) return;
    const idx = page.images.findIndex((im) => im.id === selImg.imageId);
    if (idx === -1) return;
    pushPageUndo(selImg.pageIndex);
    const res = fn(page.images[idx], page.w ?? baseWidth, page.h);
    if (res) {
      page.images = page.images.map((im, i) => (i === idx ? res : im));
    } else {
      page.images = page.images.filter((_, i) => i !== idx);
      selectedImageRef.current = null;
      setSelectedImage(null);
    }
    invalidatePageCache(page.id);
    redrawCommittedLayer();
    redrawLiveLayer();
    commitDocument(undefined, { syncPagesState: true });
  };

  const handleDuplicateSelectedImage = () => {
    const selImg = selectedImageRef.current;
    if (!selImg) return;
    const page = pagesRef.current[selImg.pageIndex];
    const src = page?.images?.find((im) => im.id === selImg.imageId);
    if (!page || !src) return;
    pushPageUndo(selImg.pageIndex);
    const pageW = page.w ?? baseWidth;
    const copy: SketchImageItem = {
      ...src,
      id: `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      x: Math.min(Math.max(0, pageW - src.w), src.x + 28),
      y: Math.min(Math.max(0, page.h - src.h), src.y + 28),
    };
    page.images = [...(page.images ?? []), copy];
    invalidatePageCache(page.id);
    const next = { pageIndex: selImg.pageIndex, imageId: copy.id };
    selectedImageRef.current = next;
    setSelectedImage(next);
    redrawCommittedLayer();
    redrawLiveLayer();
    commitDocument(undefined, { syncPagesState: true });
  };

  // Lasso selection actions
  const mutateSelectionStrokes = (
    fn: (stroke: SketchStroke) => SketchStroke | null
  ) => {
    const sel = selectionRef.current;
    if (!sel) return;
    const page = pagesRef.current[sel.pageIndex];
    if (!page) return;
    pushPageUndo(sel.pageIndex);
    const selectedSet = new Set(sel.indices);
    const nextStrokes: SketchStroke[] = [];
    const nextIndices: number[] = [];
    page.strokes.forEach((st, idx) => {
      if (!selectedSet.has(idx)) {
        nextStrokes.push(st);
        return;
      }
      const res = fn(st);
      if (res) {
        nextIndices.push(nextStrokes.length);
        nextStrokes.push(res);
      }
    });
    page.strokes = nextStrokes;
    invalidatePageCache(page.id);
    const nextSel =
      nextIndices.length > 0 ? { pageIndex: sel.pageIndex, indices: nextIndices } : null;
    setSelection(nextSel);
    selectionRef.current = nextSel;
    redrawCommittedLayer();
    redrawLiveLayer();
    commitDocument();
  };

  const handleDuplicateSelection = () => {
    const sel = selectionRef.current;
    if (!sel) return;
    const page = pagesRef.current[sel.pageIndex];
    if (!page) return;
    pushPageUndo(sel.pageIndex);
    const addedIndices: number[] = [];
    for (const idx of sel.indices) {
      const orig = page.strokes[idx];
      if (!orig) continue;
      addedIndices.push(page.strokes.length);
      page.strokes.push(translateStroke(orig, 26, 26));
    }
    invalidatePageCache(page.id);
    const nextSel = { pageIndex: sel.pageIndex, indices: addedIndices };
    setSelection(nextSel);
    selectionRef.current = nextSel;
    redrawCommittedLayer();
    redrawLiveLayer();
    commitDocument();
  };

  const getSelectedStrokesList = (): SketchStroke[] => {
    const sel = selectionRef.current;
    if (!sel) return [];
    const page = pagesRef.current[sel.pageIndex];
    if (!page) return [];
    const out: SketchStroke[] = [];
    for (const idx of sel.indices) {
      const orig = page.strokes[idx];
      if (orig) out.push(orig);
    }
    return out;
  };

  const handleCopySelection = () => {
    const picked = getSelectedStrokesList();
    if (picked.length === 0) return;
    if (saveLassoClipboard(picked)) {
      setClipboardHasData(true);
      showToast("Copied! Tap Paste on any page or note.", 2200);
    }
  };

  const handleCutSelection = () => {
    const picked = getSelectedStrokesList();
    if (picked.length === 0) return;
    if (saveLassoClipboard(picked)) {
      setClipboardHasData(true);
      mutateSelectionStrokes(() => null);
      showToast("Cut! Tap Paste on any page or note.", 2200);
    }
  };

  const handleRotateSelection = () => {
    const sel = selectionRef.current;
    if (!sel) return;
    const page = pagesRef.current[sel.pageIndex];
    if (!page) return;
    const bounds = getSelectionBounds(page.strokes, sel.indices);
    if (!bounds) return;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    mutateSelectionStrokes((st) => rotateStroke(st, cx, cy, Math.PI / 2));
  };

  const handleSaveSelectionAsSticker = () => {
    if (readOnlyModeRef.current) return;
    const picked = getSelectedStrokesList();
    if (picked.length === 0) return;
    const usedNums = new Set(
      savedStickers
        .map((s) => /^Sticker (\d+)$/.exec(s.name.trim()))
        .filter((m): m is RegExpExecArray => m !== null)
        .map((m) => Number(m[1]))
    );
    let n = 1;
    while (usedNums.has(n)) n += 1;
    const result = saveCustomSticker(`Sticker ${n}`, picked);
    setSavedStickers(result.stickers);
    showToast(
      result.saved
        ? "Saved to Stickers"
        : "Could not save sticker (storage full)",
      2200
    );
  };

  const stampNormalizedStrokesOnActivePage = (
    strokes: SketchStroke[],
    boxW: number,
    boxH: number,
    toastLabel: string
  ) => {
    if (readOnlyModeRef.current) return;
    if (strokes.length === 0) return;
    const targetIdx = Math.max(
      0,
      Math.min(pagesRef.current.length - 1, activePageIndexRef.current)
    );
    const page = pagesRef.current[targetIdx];
    if (!page) return;
    const pgW = page.w ?? baseWidth;
    const pgH = page.h;
    const dx = Math.max(0, Math.round((pgW - boxW) / 2));
    const dy = Math.round(Math.max(40, Math.min(Math.max(40, pgH - boxH - 40), (pgH - boxH) / 2)));
    pushPageUndo(targetIdx);
    const addedIndices: number[] = [];
    for (const orig of strokes) {
      addedIndices.push(page.strokes.length);
      page.strokes.push(translateStroke(orig, dx, dy));
    }
    invalidatePageCache(page.id);
    const nextSel = { pageIndex: targetIdx, indices: addedIndices };
    setTool("lasso");
    toolRef.current = "lasso";
    setSelection(nextSel);
    selectionRef.current = nextSel;
    redrawCommittedLayer();
    redrawLiveLayer();
    commitDocument();
    showToast(toastLabel, 1800);
  };

  const handlePasteClipboard = () => {
    const data = loadLassoClipboard();
    if (!data) {
      setClipboardHasData(false);
      return;
    }
    stampNormalizedStrokesOnActivePage(
      data.strokes,
      data.width,
      data.height,
      "Pasted! Drag to move."
    );
  };

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      id: string;
      pageIndex: number;
      source: string;
      snippet: string;
    }> = [];
    const makeSnippet = (text: string) => {
      const clean = text.replace(/\s+/g, " ").trim();
      const idx = clean.toLowerCase().indexOf(q);
      if (idx < 0) return clean.slice(0, 64);
      const start = Math.max(0, idx - 20);
      const end = Math.min(clean.length, idx + q.length + 32);
      return `${start > 0 ? "..." : ""}${clean.slice(start, end)}${end < clean.length ? "..." : ""}`;
    };
    pagesState.forEach((pg, pageIndex) => {
      if (pg.bookmarkLabel && pg.bookmarkLabel.toLowerCase().includes(q)) {
        results.push({
          id: `bm-${pageIndex}`,
          pageIndex,
          source: "Bookmark",
          snippet: makeSnippet(pg.bookmarkLabel),
        });
      }
      if (pg.pdfBg?.label && pg.pdfBg.label.toLowerCase().includes(q)) {
        results.push({
          id: `pdf-${pageIndex}`,
          pageIndex,
          source: "Slide",
          snippet: makeSnippet(pg.pdfBg.label),
        });
      }
      pg.texts?.forEach((tx, tIdx) => {
        if (tx.text && tx.text.toLowerCase().includes(q)) {
          results.push({
            id: `tx-${pageIndex}-${tIdx}`,
            pageIndex,
            source: "Text",
            snippet: makeSnippet(tx.text),
          });
        }
      });
      pg.stickies?.forEach((sn, sIdx) => {
        if (sn.text && sn.text.toLowerCase().includes(q)) {
          results.push({
            id: `sn-${pageIndex}-${sIdx}`,
            pageIndex,
            source: "Sticky",
            snippet: makeSnippet(sn.text),
          });
        }
      });
    });
    audioMemos.forEach((memo, mIdx) => {
      if (memo.transcript && memo.transcript.toLowerCase().includes(q)) {
        results.push({
          id: `audio-${mIdx}`,
          pageIndex: 0,
          source: "Voice",
          snippet: makeSnippet(memo.transcript),
        });
      }
    });
    return results;
  }, [audioMemos, findQuery, pagesState]);

  const safeFindIdx =
    findMatches.length > 0 ? Math.min(activeFindIdx, findMatches.length - 1) : 0;

  const jumpToFindMatch = (nextIdx: number) => {
    if (findMatches.length === 0) return;
    const wrapped = (nextIdx + findMatches.length) % findMatches.length;
    setActiveFindIdx(wrapped);
    const target = findMatches[wrapped];
    if (target) {
      scrollToPage(target.pageIndex);
      setActivePageIndex(target.pageIndex);
    }
  };

  const findTappedImage = (
    page: SketchPage | undefined,
    x: number,
    y: number
  ): SketchImageItem | undefined => {
    if (!page?.images || page.images.length === 0) return undefined;
    const hitBox = (im: SketchImageItem) =>
      x >= im.x && x <= im.x + im.w && y >= im.y && y <= im.y + im.h;
    const front = page.images.filter((im) => im.layer === "front");
    for (let i = front.length - 1; i >= 0; i -= 1) {
      if (hitBox(front[i])) return front[i];
    }
    const back = page.images.filter((im) => im.layer !== "front");
    for (let i = back.length - 1; i >= 0; i -= 1) {
      if (hitBox(back[i])) return back[i];
    }
    return undefined;
  };

  const scheduleShapeHoldCheck = (lx: number, ly: number) => {
    if (!shapeAssistEnabledRef.current && !holdToStraightenRef.current) return;
    const activeAssist = shapeAssistEnabledRef.current;
    const anchorRadius = activeAssist ? 6 : 4.5;
    const holdDelayMs = activeAssist ? 440 : 650;
    const prev = shapeHoldAnchorRef.current;
    if (!prev || Math.hypot(lx - prev.x, ly - prev.y) > anchorRadius) {
      shapeHoldAnchorRef.current = { x: lx, y: ly };
      if (shapeHoldTimerRef.current !== null) {
        window.clearTimeout(shapeHoldTimerRef.current);
      }
      shapeHoldTimerRef.current = window.setTimeout(() => {
        shapeHoldTimerRef.current = null;
        const active = activeStrokeRef.current;
        if (!active || shapeSnappedForStrokeRef.current) return;
        if (!shapeAssistEnabledRef.current) {
          let totalLen = 0;
          for (let i = 1; i < active.stroke.p.length; i += 1) {
            totalLen += Math.hypot(
              active.stroke.p[i][0] - active.stroke.p[i - 1][0],
              active.stroke.p[i][1] - active.stroke.p[i - 1][1]
            );
          }
          if (totalLen < 84) return;
        }
        const snapped = detectAndSnapShape(active.stroke.p, {
          mode: active.stroke.t === "hl" ? "line-only" : "all",
        });
        if (snapped) {
          shapeSnappedForStrokeRef.current = true;
          active.stroke = { ...active.stroke, p: snapped.points };
          redrawLiveLayer();
          showToast(SHAPE_TOAST_LABEL[snapped.kind], 1400);
        }
      }, holdDelayMs);
    }
  };

  const isPalmContact = (e: PointerEvent | React.PointerEvent): boolean => {
    const bridge = getAndroidPalmBridge();
    if (bridge?.isPalmActive?.()) return true;
    return (
      (typeof e.width === "number" && e.width > 34) ||
      (typeof e.height === "number" && e.height > 34)
    );
  };

  const isStylusProtecting = (now: number): boolean => {
    if (activeStylusIdsRef.current.size > 0) return true;
    if (now - lastPenSeenAtRef.current < STYLUS_PROTECT_MS) return true;
    const bridge = getAndroidPalmBridge();
    if (bridge?.isStylusDown?.()) return true;
    if (typeof bridge?.getStylusElapsedMs === "function") {
      return bridge.getStylusElapsedMs() < STYLUS_PROTECT_MS;
    }
    return false;
  };

  const rollbackRecentGestureIfNeeded = (now: number) => {
    const rb = gestureRollbackRef.current;
    if (rb && now - rb.startedAt < GESTURE_ROLLBACK_MS) {
      gestureRollbackRef.current = null;
      cancelInertia();
      applyViewportTransform(rb.zoom, rb.panX, rb.scrollY, true);
    } else {
      gestureRollbackRef.current = null;
    }
  };

  const markActiveTouchesAsPalm = (now: number) => {
    for (const entry of activeTouchMapRef.current.values()) {
      entry.palm = true;
    }
    cancelInertia();
    touchGestureRef.current = null;
    if (activeStrokeRef.current?.startedByTouch) {
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      redrawLiveLayer();
    }
    rollbackRecentGestureIfNeeded(now);
  };

  const notifyStylusActivity = (now: number, pointerId: number, isDown: boolean) => {
    lastPenSeenAtRef.current = now;
    if (isDown) {
      activeStylusIdsRef.current.add(pointerId);
      cancelInertia();
    } else {
      activeStylusIdsRef.current.delete(pointerId);
    }
    if (!penOnlyRef.current && !userExplicitPenOnlyRef.current && !manualTouchUnlockRef.current) {
      penOnlyRef.current = true;
      setPenOnly(true);
      showToast("Stylus detected: Palm Lock enabled", 1800);
    }
    if (toolRef.current === "hand") {
      return;
    }
    touchGestureRef.current = null;
    handPanPointerRef.current = null;
    for (const entry of activeTouchMapRef.current.values()) {
      entry.palm = true;
    }
    if (activeStrokeRef.current?.startedByTouch) {
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      redrawLiveLayer();
    }
    rollbackRecentGestureIfNeeded(now);
  };

  const handlePointerEnterOrHover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const isStylus =
      e.pointerType === "pen" || (e.pointerType as string) === "eraser";
    if (isStylus) {
      notifyStylusActivity(getMonotonicMs(), e.pointerId, e.buttons !== 0);
      if (e.buttons === 0) {
        const hit = clientToPagePoint(e.clientX, e.clientY);
        if (hit) {
          const isEraserHover =
            (e.pointerType as string) === "eraser" ||
            toolRef.current === "eraser" ||
            Boolean(getAndroidPalmBridge()?.isStylusButtonDown?.());
          hoverCursorRef.current = {
            pageIndex: hit.pageIndex,
            x: hit.x,
            y: hit.y,
            isEraser: isEraserHover,
          };
          redrawLiveLayer();
        }
      }
    }
  };

  const handlePointerLeave = () => {
    if (hoverCursorRef.current) {
      hoverCursorRef.current = null;
      redrawLiveLayer();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLInputElement &&
      document.activeElement.id === "pen-note-title"
    ) {
      document.activeElement.blur();
    }
    if (openPopover) setOpenPopover(null);
    if (noteMenuOpen) setNoteMenuOpen(false);

    if (eyedropperActiveRef.current) {
      e.preventDefault();
      e.stopPropagation();
      const base = baseCanvasRef.current;
      if (base) {
        const rect = base.getBoundingClientRect();
        const px = Math.max(
          0,
          Math.min(
            base.width - 1,
            Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * base.width)
          )
        );
        const py = Math.max(
          0,
          Math.min(
            base.height - 1,
            Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * base.height)
          )
        );
        const bctx = base.getContext("2d");
        if (bctx) {
          try {
            const pixel = bctx.getImageData(px, py, 1, 1).data;
            const toHex = (n: number) => n.toString(16).padStart(2, "0");
            const picked = `#${toHex(pixel[0])}${toHex(pixel[1])}${toHex(pixel[2])}` as `#${string}`;
            const editSlot = editingQuickSlotRef.current;
            const targetKind = editSlot?.kind ?? eyedropperTargetKindRef.current;
            setActiveInkColor(picked, targetKind);
            if (editSlot) {
              if (editSlot.kind === "hl") {
                setHlQuickColors((prev) => {
                  const next = prev.map((v, i) => (i === editSlot.idx ? picked : v));
                  saveQuickColors(HL_QUICK_COLORS_KEY, next);
                  return next;
                });
              } else {
                setPenQuickColors((prev) => {
                  const next = prev.map((v, i) => (i === editSlot.idx ? picked : v));
                  saveQuickColors(PEN_QUICK_COLORS_KEY, next);
                  return next;
                });
              }
              editingQuickSlotRef.current = null;
            }
            setRecentColors(recordRecentInkColor(picked));
            showToast(`Picked color ${picked.toUpperCase()}`);
          } catch {
            showToast("Could not sample color at that spot");
          }
        }
      }
      eyedropperActiveRef.current = false;
      setEyedropperActive(false);
      return;
    }

    const now = getMonotonicMs();
    const palmBridge = getAndroidPalmBridge();
    const bridgeStylusDown = Boolean(palmBridge?.isStylusDown?.());
    const bridgeButtonDown = Boolean(palmBridge?.isStylusButtonDown?.());
    const isPen =
      e.pointerType === "pen" || (e.pointerType === "touch" && bridgeStylusDown);
    const isHardwareEraser =
      (e.pointerType as string) === "eraser" ||
      (isPen &&
        ((e.buttons & 32) !== 0 ||
          (e.buttons & 2) !== 0 ||
          e.button === 5 ||
          e.button === 2 ||
          bridgeButtonDown));
    hoverCursorRef.current = null;
    const { effectiveScale: downScale } = getScaleAndPan();
    const cornerHitRadius = Math.max(28, 30 / Math.max(0.45, downScale));

    if (isPen || isHardwareEraser) {
      if (
        e.isPrimary !== false &&
        (activePointerIdRef.current !== null ||
          activeStrokeRef.current !== null ||
          erasingPointerRef.current ||
          handPanPointerRef.current !== null ||
          imageDragRef.current !== null ||
          selectionDragRef.current !== null ||
          lassoPolygonRef.current !== null)
      ) {
        resetTransientPointerState({ commitActiveStroke: true });
      }
      notifyStylusActivity(now, e.pointerId, true);
    } else if (
      e.pointerType === "mouse" &&
      (activePointerIdRef.current !== null ||
        activeStrokeRef.current !== null ||
        handPanPointerRef.current !== null)
    ) {
      resetTransientPointerState({ commitActiveStroke: true });
    }

    // Text tool (mouse / stylus): toggle checkboxes on tap, edit existing text block, or spawn new text box
    // Touch contacts go through the palm-rejection / pinch / single-finger scroll pipeline below first.
    if (
      tool === "text" &&
      !isHardwareEraser &&
      !readOnlyMode &&
      (e.pointerType === "mouse" || isPen)
    ) {
      const hit = clientToPagePoint(e.clientX, e.clientY);
      if (hit) {
        const pg = pagesRef.current[hit.pageIndex];
        if (pg) {
          e.preventDefault();
          if (toggleCheckboxAtPoint(hit.pageIndex, hit.x, hit.y)) {
            return;
          }
          const existing = findTextItemAtPoint(pg, hit.x, hit.y);
          if (existing) {
            openTextBlockForEditing(hit.pageIndex, existing, false);
          } else if (editingTextRef.current) {
            commitEditingText({ keepTool: true });
          } else {
            const prefs = userPrefsRef.current;
            const pw = pg.w ?? baseWidth;
            const startX = hit.x < 96 ? 52 : Math.min(hit.x, pw - 240);
            const fresh: SketchTextItem = {
              id: makeTextBlockId(),
              x: Math.max(24, Math.round(startX)),
              y: Math.max(24, Math.round(hit.y - 14)),
              w: Math.max(220, Math.min(pw - Math.max(24, Math.round(startX)) - 48, pw - 104)),
              text: "",
              fontSize: prefs.textFontSize,
              color: prefs.textColor,
              ...(prefs.textBold ? { bold: true } : {}),
              ...(prefs.textItalic ? { italic: true } : {}),
              ...(prefs.textUnderline ? { underline: true } : {}),
              ...(prefs.textAlign !== "left" ? { align: prefs.textAlign } : {}),
            };
            openTextBlockForEditing(hit.pageIndex, fresh, true);
          }
          return;
        }
      }
    }

    // Hand tool pan/drag for mouse and stylus (never draws ink!)
    if (tool === "hand" && !isHardwareEraser && (e.pointerType === "mouse" || isPen)) {
      const selImg = selectedImageRef.current;
      if (!readOnlyMode && selImg) {
        const hitImg = clientToPagePoint(e.clientX, e.clientY, selImg.pageIndex);
        const pg = hitImg ? pagesRef.current[selImg.pageIndex] : null;
        const item = pg?.images?.find((im) => im.id === selImg.imageId);
        if (hitImg && pg && item) {
          const corners: Array<{ mode: "nw" | "ne" | "sw" | "se"; cx: number; cy: number }> = [
            { mode: "nw", cx: item.x, cy: item.y },
            { mode: "ne", cx: item.x + item.w, cy: item.y },
            { mode: "sw", cx: item.x, cy: item.y + item.h },
            { mode: "se", cx: item.x + item.w, cy: item.y + item.h },
          ];
          for (const c of corners) {
            if (Math.hypot(hitImg.x - c.cx, hitImg.y - c.cy) <= cornerHitRadius) {
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              activePointerIdRef.current = e.pointerId;
              imageDragRef.current = {
                mode: c.mode,
                pageIndex: selImg.pageIndex,
                imageId: item.id,
                startX: hitImg.x,
                startY: hitImg.y,
                orig: { ...item },
                moved: false,
              };
              return;
            }
          }
          if (
            hitImg.x >= item.x &&
            hitImg.x <= item.x + item.w &&
            hitImg.y >= item.y &&
            hitImg.y <= item.y + item.h
          ) {
            e.preventDefault();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
            activePointerIdRef.current = e.pointerId;
            imageDragRef.current = {
              mode: "move",
              pageIndex: selImg.pageIndex,
              imageId: item.id,
              startX: hitImg.x,
              startY: hitImg.y,
              orig: { ...item },
              moved: false,
            };
            return;
          }
        }
        setSelectedImage(null);
        selectedImageRef.current = null;
        redrawLiveLayer();
      }
      if (selectionRef.current) {
        setSelection(null);
        selectionRef.current = null;
        redrawLiveLayer();
      }

      cancelInertia();
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
      handPanPointerRef.current = {
        pointerId: e.pointerId,
        lastX: e.clientX,
        lastY: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        downAt: now,
        moved: false,
      };
      return;
    }

    if (e.pointerType === "touch" && !isPen) {
      const palm =
        isPalmContact(e) || (tool !== "hand" && isStylusProtecting(now));
      activeTouchMapRef.current.set(e.pointerId, {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        downAt: now,
        palm,
      });

      const touchCount = activeTouchMapRef.current.size;
      if (touchCount >= 2) {
        canvasTapRef.current = null;
      }
      if (palm || touchCount >= 4) {
        multiTapRef.current = null;
        markActiveTouchesAsPalm(now);
        return;
      }

      const contacts = Array.from(activeTouchMapRef.current.values());
      if (contacts.some((c) => c.palm)) {
        multiTapRef.current = null;
        markActiveTouchesAsPalm(now);
        return;
      }

      if (touchCount === 1) {
        multiTapRef.current = { maxCount: 1, startedAt: now, invalid: false };
      } else if (multiTapRef.current && !multiTapRef.current.invalid) {
        if (now - multiTapRef.current.startedAt <= 220) {
          multiTapRef.current.maxCount = Math.max(multiTapRef.current.maxCount, touchCount);
        } else {
          multiTapRef.current.invalid = true;
        }
      }

      if (touchCount === 3) {
        if (multiTapRef.current && !multiTapRef.current.invalid && now - multiTapRef.current.startedAt <= 220) {
          touchGestureRef.current = null;
          cancelInertia();
          if (activeStrokeRef.current?.startedByTouch) {
            activeStrokeRef.current = null;
            activePointerIdRef.current = null;
            redrawLiveLayer();
          }
          return;
        }
        multiTapRef.current = null;
        markActiveTouchesAsPalm(now);
        return;
      }

      if (contacts.length === 2) {
        const [a, b] = contacts;
        if (Math.abs(a.downAt - b.downAt) > 500) {
          markActiveTouchesAsPalm(now);
          return;
        }
        // Cancel an accidental brief 1-finger touch stroke if 2nd finger lands fast
        if (
          activeStrokeRef.current?.startedByTouch &&
          now - touchStrokeStartedAtRef.current < 240
        ) {
          activeStrokeRef.current = null;
          activePointerIdRef.current = null;
          redrawLiveLayer();
        }
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        if (!gestureRollbackRef.current) {
          gestureRollbackRef.current = {
            zoom: zoomRef.current,
            panX: panXRef.current,
            scrollY: scrollYRef.current,
            startedAt: now,
          };
        }
        const stageRect = stageRef.current?.getBoundingClientRect();
        const startM = getScaleAndPan(zoomRef.current, panXRef.current, scrollYRef.current);
        const startDocX = stageRect
          ? (midX - stageRect.left - startM.panX) / startM.effectiveScale
          : 0;
        const startDocY = stageRect
          ? (midY - stageRect.top - startM.offsetY + startM.scrollY) / startM.effectiveScale
          : 0;
        touchGestureRef.current = {
          mode: "pinch",
          committed: false,
          startZoom: zoomRef.current,
          startPanX: panXRef.current,
          startScrollY: scrollYRef.current,
          startDocX,
          startDocY,
          startMidX: midX,
          startMidY: midY,
          startDist: Math.max(12, dist),
          lastX: midX,
          lastY: midY,
          lastMidX: midX,
          lastMidY: midY,
          lastDist: Math.max(12, dist),
          startedAt: now,
        };
        return;
      }

        const selImg = selectedImageRef.current;
        if (!readOnlyMode && selImg) {
          const hit = clientToPagePoint(e.clientX, e.clientY, selImg.pageIndex);
          const page = hit ? pagesRef.current[selImg.pageIndex] : null;
          const item = page?.images?.find((im) => im.id === selImg.imageId);
          if (hit && page && item) {
            const corners: Array<{ mode: "nw" | "ne" | "sw" | "se"; cx: number; cy: number }> = [
              { mode: "nw", cx: item.x, cy: item.y },
              { mode: "ne", cx: item.x + item.w, cy: item.y },
              { mode: "sw", cx: item.x, cy: item.y + item.h },
              { mode: "se", cx: item.x + item.w, cy: item.y + item.h },
            ];
            for (const c of corners) {
              if (Math.hypot(hit.x - c.cx, hit.y - c.cy) <= cornerHitRadius) {
                e.preventDefault();
                e.stopPropagation();
                activeTouchMapRef.current.delete(e.pointerId);
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                activePointerIdRef.current = e.pointerId;
                imageDragRef.current = {
                  mode: c.mode,
                  pageIndex: selImg.pageIndex,
                  imageId: item.id,
                  startX: hit.x,
                  startY: hit.y,
                  orig: { ...item },
                  moved: false,
                };
                return;
              }
            }
            if (
              hit.x >= item.x &&
              hit.x <= item.x + item.w &&
              hit.y >= item.y &&
              hit.y <= item.y + item.h
            ) {
              e.preventDefault();
              e.stopPropagation();
              activeTouchMapRef.current.delete(e.pointerId);
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              activePointerIdRef.current = e.pointerId;
              imageDragRef.current = {
                mode: "move",
                pageIndex: selImg.pageIndex,
                imageId: item.id,
                startX: hit.x,
                startY: hit.y,
                orig: { ...item },
                moved: false,
              };
              return;
            }
          }
        }

      if (penOnly || tool === "hand" || tool === "text" || readOnlyMode) {
        // Allow 1 clean finger to move or resize an active Lasso selection directly inside its box
        const sel = selectionRef.current;
        if (tool === "lasso" && sel && sel.indices.length > 0) {
          const hit = clientToPagePoint(e.clientX, e.clientY);
          const page = hit ? pagesRef.current[sel.pageIndex] : null;
          const bounds = page && hit && hit.pageIndex === sel.pageIndex
            ? getSelectionBounds(page.strokes, sel.indices)
            : null;
          if (hit && page && bounds) {
            const pad = 12;
            const bx = bounds.minX - pad;
            const by = bounds.minY - pad;
            const bw = bounds.maxX - bounds.minX + pad * 2;
            const bh = bounds.maxY - bounds.minY + pad * 2;
            const hx = bx + bw;
            const hy = by + bh;
            if (Math.hypot(hit.x - hx, hit.y - hy) <= 28) {
              activePointerIdRef.current = e.pointerId;
              selectionDragRef.current = {
                mode: "resize",
                pageIndex: sel.pageIndex,
                startX: hit.x,
                startY: hit.y,
                origStrokes: sel.indices.map((i) => ({
                  ...page.strokes[i],
                  p: page.strokes[i].p.map(([x, y, pr]) => [x, y, pr]),
                })),
                origBounds: bounds,
                moved: false,
              };
              return;
            }
            if (hit.x >= bx && hit.x <= bx + bw && hit.y >= by && hit.y <= by + bh) {
              activePointerIdRef.current = e.pointerId;
              selectionDragRef.current = {
                mode: "move",
                pageIndex: sel.pageIndex,
                startX: hit.x,
                startY: hit.y,
                origStrokes: sel.indices.map((i) => ({
                  ...page.strokes[i],
                  p: page.strokes[i].p.map(([x, y, pr]) => [x, y, pr]),
                })),
                origBounds: bounds,
                moved: false,
              };
              return;
            }
          }
        }

        // 1 clean non-palm fingertip scrolls/pans smoothly after 14px deadzone
        cancelInertia();
        touchVelocityRef.current = { vx: 0, vy: 0, lastT: 0 };
        gestureRollbackRef.current = {
          zoom: zoomRef.current,
          panX: panXRef.current,
          scrollY: scrollYRef.current,
          startedAt: now,
        };
        touchGestureRef.current = {
          mode: "scroll",
          committed: false,
          startZoom: zoomRef.current,
          startPanX: panXRef.current,
          startScrollY: scrollYRef.current,
          startDocX: 0,
          startDocY: 0,
          startMidX: e.clientX,
          startMidY: e.clientY,
          startDist: 1,
          lastX: e.clientX,
          lastY: e.clientY,
          lastMidX: e.clientX,
          lastMidY: e.clientY,
          lastDist: 1,
          startedAt: now,
        };
        return;
      }

      touchStrokeStartedAtRef.current = now;
    }

    if (e.button !== 0 && !isHardwareEraser && !isPen) return;

    const hit = clientToPagePoint(e.clientX, e.clientY);
    if (!hit) return;

    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Track via activePointerIdRef
    }
    activePointerIdRef.current = e.pointerId;
    activePageIndexRef.current = hit.pageIndex;
    setActivePageIndex((prev) => (prev === hit.pageIndex ? prev : hit.pageIndex));
    refreshPalette();

    if (readOnlyMode) return;
    if (tool === "hand" && !isHardwareEraser) return;

    const activeTool = tool === "hand" ? "eraser" : tool;
    const p = extractPressure(e);

    // Check active embedded image corner resize / move before drawing over it
    const selImg = selectedImageRef.current;
    if (selImg) {
      const page = pagesRef.current[selImg.pageIndex];
      const item =
        selImg.pageIndex === hit.pageIndex
          ? page?.images?.find((im) => im.id === selImg.imageId)
          : undefined;
      if (item) {
        const corners: Array<{ mode: "nw" | "ne" | "sw" | "se"; cx: number; cy: number }> = [
          { mode: "nw", cx: item.x, cy: item.y },
          { mode: "ne", cx: item.x + item.w, cy: item.y },
          { mode: "sw", cx: item.x, cy: item.y + item.h },
          { mode: "se", cx: item.x + item.w, cy: item.y + item.h },
        ];
        for (const c of corners) {
          if (Math.hypot(hit.x - c.cx, hit.y - c.cy) <= cornerHitRadius) {
            imageDragRef.current = {
              mode: c.mode,
              pageIndex: selImg.pageIndex,
              imageId: item.id,
              startX: hit.x,
              startY: hit.y,
              orig: { ...item },
              moved: false,
            };
            return;
          }
        }
        if (
          hit.x >= item.x &&
          hit.x <= item.x + item.w &&
          hit.y >= item.y &&
          hit.y <= item.y + item.h
        ) {
          imageDragRef.current = {
            mode: "move",
            pageIndex: selImg.pageIndex,
            imageId: item.id,
            startX: hit.x,
            startY: hit.y,
            orig: { ...item },
            moved: false,
          };
          return;
        }
      }
      setSelectedImage(null);
      selectedImageRef.current = null;
      redrawLiveLayer();
    }

    // Check existing Lasso Selection move / resize handle hit first
    const sel = selectionRef.current;
    if (activeTool === "lasso" && sel && sel.pageIndex === hit.pageIndex && sel.indices.length > 0) {
      const page = pagesRef.current[sel.pageIndex];
      const bounds = page ? getSelectionBounds(page.strokes, sel.indices) : null;
      if (page && bounds) {
        const pad = 10;
        const bx = bounds.minX - pad;
        const by = bounds.minY - pad;
        const bw = bounds.maxX - bounds.minX + pad * 2;
        const bh = bounds.maxY - bounds.minY + pad * 2;
        const hx = bx + bw;
        const hy = by + bh;

        if (Math.hypot(hit.x - hx, hit.y - hy) <= 24) {
          selectionDragRef.current = {
            mode: "resize",
            pageIndex: sel.pageIndex,
            startX: hit.x,
            startY: hit.y,
            origStrokes: sel.indices.map((i) => ({
              ...page.strokes[i],
              p: page.strokes[i].p.map(([x, y, pr]) => [x, y, pr]),
            })),
            origBounds: bounds,
            moved: false,
          };
          return;
        }
        if (hit.x >= bx && hit.x <= bx + bw && hit.y >= by && hit.y <= by + bh) {
          selectionDragRef.current = {
            mode: "move",
            pageIndex: sel.pageIndex,
            startX: hit.x,
            startY: hit.y,
            origStrokes: sel.indices.map((i) => ({
              ...page.strokes[i],
              p: page.strokes[i].p.map(([x, y, pr]) => [x, y, pr]),
            })),
            origBounds: bounds,
            moved: false,
          };
          return;
        }
      }
      setSelection(null);
      selectionRef.current = null;
      redrawLiveLayer();
    }

    if (activeTool === "eraser" || isHardwareEraser) {
      erasingPointerRef.current = true;
      erasedDirtyRef.current = false;
      eraseNeedsCommittedRedrawRef.current = false;
      lastErasePtRef.current = { pageIndex: hit.pageIndex, x: hit.x, y: hit.y };
      eraserCursorRef.current = { pageIndex: hit.pageIndex, x: hit.x, y: hit.y };
      if (eraseAtPoint(hit.pageIndex, hit.x, hit.y)) {
        redrawCommittedLayer();
      }
      redrawLiveLayer();
      return;
    }

    if (activeTool === "lasso") {
      lassoPolygonRef.current = {
        pageIndex: hit.pageIndex,
        points: [[hit.x, hit.y]],
      };
      redrawLiveLayer();
      return;
    }

    erasingPointerRef.current = false;
    shapeSnappedForStrokeRef.current = false;
    shapeHoldAnchorRef.current = null;
    predictedPointsRef.current = [];
    rulerEdgeLockRef.current = null;

    let startX = hit.x;
    let startY = hit.y;
    if (rulerVisibleRef.current && (activeTool === "pen" || activeTool === "hl")) {
      const { effectiveScale: rs, layouts: rLayouts } = getScaleAndPan();
      const rl = rLayouts[hit.pageIndex];
      if (rl) {
        const halfThickDoc = (RULER_THICKNESS_PX * 0.5) / Math.max(0.25, rs);
        const threshDoc = 22 / Math.max(0.25, rs);
        const snapped = snapPointToRulerEdge(
          rl.left + hit.x,
          rl.top + hit.y,
          rulerStateRef.current,
          halfThickDoc,
          threshDoc
        );
        if (snapped.snapped) {
          startX = snapped.x - rl.left;
          startY = snapped.y - rl.top;
          rulerEdgeLockRef.current = snapped.edge;
        }
      }
    }

    const rec = recordingStateRef.current;
    const stroke: SketchStroke = {
      t: activeTool === "hl" ? "hl" : "pen",
      ...(activeTool === "pen" && penBrush !== "ballpoint" ? { b: penBrush } : {}),
      ...(activeTool === "pen" && lineStyle !== "solid"
        ? { ls: lineStyle === "dashed" ? "d" : "t" }
        : {}),
      c: activeTool === "hl" ? hlColorRef.current : penColorRef.current,
      s: activeTool === "hl" ? hlSize : penSize,
      p: [[startX, startY, p]],
      ...(rec.active
        ? {
            at: Math.max(0, getEpochMs() - rec.startMs),
            aid: rec.tempTakeId,
          }
        : {}),
    };

    streamlineRef.current = { x: startX, y: startY, p };
    activeStrokeRef.current = {
      pageIndex: hit.pageIndex,
      stroke,
      startedByTouch: e.pointerType === "touch",
      downAt: now,
      downClientX: e.clientX,
      downClientY: e.clientY,
      maxClientMove: 0,
    };
    if (activeTool === "pen" || activeTool === "hl") {
      scheduleShapeHoldCheck(hit.x, hit.y);
    }
    redrawLiveLayer();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const now = getMonotonicMs();
    if (e.pointerType === "pen" || (e.pointerType as string) === "eraser") {
      notifyStylusActivity(now, e.pointerId, e.buttons !== 0);
      if (e.buttons === 0 && !activeStrokeRef.current && !erasingPointerRef.current) {
        const hoverHit = clientToPagePoint(e.clientX, e.clientY);
        if (hoverHit) {
          hoverCursorRef.current = {
            pageIndex: hoverHit.pageIndex,
            x: hoverHit.x,
            y: hoverHit.y,
            isEraser:
              (e.pointerType as string) === "eraser" ||
              toolRef.current === "eraser" ||
              Boolean(getAndroidPalmBridge()?.isStylusButtonDown?.()),
          };
          if (rafDrawRef.current === 0) {
            rafDrawRef.current = requestAnimationFrame(() => {
              rafDrawRef.current = 0;
              redrawLiveLayer();
            });
          }
        }
        return;
      }
      hoverCursorRef.current = null;
    }

    if (handPanPointerRef.current && handPanPointerRef.current.pointerId === e.pointerId) {
      e.preventDefault();
      const dx = e.clientX - handPanPointerRef.current.lastX;
      const dy = e.clientY - handPanPointerRef.current.lastY;
      handPanPointerRef.current.lastX = e.clientX;
      handPanPointerRef.current.lastY = e.clientY;
      if (
        Math.hypot(
          e.clientX - handPanPointerRef.current.startX,
          e.clientY - handPanPointerRef.current.startY
        ) > 14
      ) {
        handPanPointerRef.current.moved = true;
      }
      if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
        isFastGestureRef.current = true;
        applyViewportTransform(
          zoomRef.current,
          panXRef.current + dx,
          scrollYRef.current - dy
        );
      }
      return;
    }

    if (
      activePointerIdRef.current === e.pointerId &&
      selectionDragRef.current &&
      selectionRef.current
    ) {
      e.preventDefault();
      const selDrag = selectionDragRef.current;
      const pt = clientToPagePoint(e.clientX, e.clientY, selDrag.pageIndex);
      if (!pt) return;
      const page = pagesRef.current[selDrag.pageIndex];
      if (!page) return;
      if (!selDrag.moved && Math.hypot(pt.x - selDrag.startX, pt.y - selDrag.startY) > 2) {
        pushPageUndo(selDrag.pageIndex);
        selDrag.moved = true;
      }
      if (!selDrag.moved) return;

      if (selDrag.mode === "move") {
        const dx = pt.x - selDrag.startX;
        const dy = pt.y - selDrag.startY;
        selectionRef.current.indices.forEach((strokeIdx, arrIdx) => {
          const orig = selDrag.origStrokes[arrIdx];
          if (orig) page.strokes[strokeIdx] = translateStroke(orig, dx, dy);
        });
      } else {
        const ob = selDrag.origBounds;
        const origW = Math.max(24, ob.maxX - ob.minX);
        const origH = Math.max(24, ob.maxY - ob.minY);
        const curW = Math.max(24, pt.x - ob.minX);
        const curH = Math.max(24, pt.y - ob.minY);
        const factor = Math.max(0.35, Math.min(3.5, Math.max(curW / origW, curH / origH)));
        selectionRef.current.indices.forEach((strokeIdx, arrIdx) => {
          const orig = selDrag.origStrokes[arrIdx];
          if (orig) page.strokes[strokeIdx] = scaleStroke(orig, ob.minX, ob.minY, factor, factor);
        });
      }
      invalidatePageCache(page.id);
      redrawCommittedLayer();
      redrawLiveLayer();
      return;
    }

    if (e.pointerType === "touch" && activePointerIdRef.current !== e.pointerId) {
      const entry = activeTouchMapRef.current.get(e.pointerId);
      if (entry) {
        entry.x = e.clientX;
        entry.y = e.clientY;
        if (isPalmContact(e)) entry.palm = true;
        if (
          multiTapRef.current &&
          Math.hypot(e.clientX - entry.startX, e.clientY - entry.startY) > 18
        ) {
          multiTapRef.current.invalid = true;
        }
      }

      const touchCount = activeTouchMapRef.current.size;
      const stylusBlocking =
        toolRef.current === "hand"
          ? activeStylusIdsRef.current.size > 0
          : isStylusProtecting(now);
      const threeFingerWaiting =
        touchCount === 3 &&
        Boolean(multiTapRef.current) &&
        !multiTapRef.current?.invalid &&
        now - (multiTapRef.current?.startedAt ?? 0) <= 260;

      if (stylusBlocking || touchCount >= 4 || (touchCount === 3 && !threeFingerWaiting)) {
        multiTapRef.current = null;
        markActiveTouchesAsPalm(now);
        return;
      }
      if (threeFingerWaiting) {
        return;
      }
      for (const c of activeTouchMapRef.current.values()) {
        if (c.palm) {
          multiTapRef.current = null;
          markActiveTouchesAsPalm(now);
          return;
        }
      }

      const gesture = touchGestureRef.current;
      if (gesture) {
        e.preventDefault();
        if (gesture.mode === "pinch" && activeTouchMapRef.current.size === 2) {
          const [a, b] = Array.from(activeTouchMapRef.current.values());
          const midX = (a.x + b.x) / 2;
          const midY = (a.y + b.y) / 2;
          const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
          if (!gesture.committed) {
            const movedMid = Math.hypot(
              midX - gesture.startMidX,
              midY - gesture.startMidY
            );
            const scaleDelta = Math.abs(dist - gesture.startDist) / gesture.startDist;
            if (
              movedMid < PINCH_PAN_DEADZONE_PX &&
              scaleDelta < PINCH_SCALE_DEADZONE_RATIO
            ) {
              return;
            }
            gesture.committed = true;
            const stageCommit = stageRef.current?.getBoundingClientRect();
            const commitM = getScaleAndPan(zoomRef.current, panXRef.current, scrollYRef.current);
            gesture.startZoom = zoomRef.current;
            gesture.startDist = Math.max(12, dist);
            gesture.startMidX = midX;
            gesture.startMidY = midY;
            if (stageCommit) {
              gesture.startDocX = (midX - stageCommit.left - commitM.panX) / commitM.effectiveScale;
              gesture.startDocY =
                (midY - stageCommit.top - commitM.offsetY + commitM.scrollY) / commitM.effectiveScale;
            }
            gesture.lastMidX = midX;
            gesture.lastMidY = midY;
            gesture.lastDist = dist;
            return;
          }

          const stage = stageRef.current;
          if (!stage) return;
          const rect = stage.getBoundingClientRect();
          const rawZoom = gesture.startZoom * (dist / Math.max(12, gesture.startDist));
          let nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, rawZoom));
          // Gentle magnetic snap back to 100% fit-width
          if (Math.abs(nextZoom - 1) <= 0.03) {
            nextZoom = 1;
          }

          const nextFitScale = Math.max(0.24, stageSizeRef.current.w / baseWidth);
          const nextScale = nextFitScale * nextZoom;
          const { totalHeight } = computePageLayouts(
            pagesRef.current,
            scrollDirectionRef.current
          );
          const nextOffsetY =
            totalHeight * nextScale < stageSizeRef.current.h
              ? Math.round((stageSizeRef.current.h - totalHeight * nextScale) / 2)
              : 0;
          const curStageX = midX - rect.left;
          const curStageY = midY - rect.top;
          const nextPanX = curStageX - gesture.startDocX * nextScale;
          const nextScrollY = gesture.startDocY * nextScale - (curStageY - nextOffsetY);

          gesture.lastMidX = midX;
          gesture.lastMidY = midY;
          gesture.lastDist = dist;
          isFastGestureRef.current = true;
          applyViewportTransform(nextZoom, nextPanX, nextScrollY);
          return;
        }

        if (gesture.mode === "scroll" && activeTouchMapRef.current.size === 1) {
          const deadzone =
            toolRef.current === "hand" ? 4 : TOUCH_SCROLL_DEADZONE_PX;
          if (!gesture.committed) {
            if (
              Math.hypot(e.clientX - gesture.startMidX, e.clientY - gesture.startMidY) <
              deadzone
            ) {
              return;
            }
            gesture.committed = true;
            if (toolRef.current !== "hand") {
              gesture.lastX = e.clientX;
              gesture.lastY = e.clientY;
              touchVelocityRef.current = { vx: 0, vy: 0, lastT: now };
              return;
            }
            touchVelocityRef.current = { vx: 0, vy: 0, lastT: now - 16 };
          }
          const dx = e.clientX - gesture.lastX;
          const dy = e.clientY - gesture.lastY;
          gesture.lastX = e.clientX;
          gesture.lastY = e.clientY;
          const dt = Math.max(4, now - (touchVelocityRef.current.lastT || now - 16));
          const instVx = dx / dt;
          const instVy = -dy / dt;
          touchVelocityRef.current = {
            vx: touchVelocityRef.current.vx * 0.4 + instVx * 0.6,
            vy: touchVelocityRef.current.vy * 0.4 + instVy * 0.6,
            lastT: now,
          };
          if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
            isFastGestureRef.current = true;
            applyViewportTransform(
              zoomRef.current,
              panXRef.current + dx,
              scrollYRef.current - dy
            );
          }
          return;
        }
      }
    }

    if (activePointerIdRef.current !== e.pointerId) return;

    const imgDrag = imageDragRef.current;
    if (imgDrag) {
      e.preventDefault();
      const pt = clientToPagePoint(e.clientX, e.clientY, imgDrag.pageIndex);
      if (!pt) return;
      const page = pagesRef.current[imgDrag.pageIndex];
      if (!page || !page.images) return;
      const dx = pt.x - imgDrag.startX;
      const dy = pt.y - imgDrag.startY;
      if (!imgDrag.moved && Math.hypot(dx, dy) > 2) {
        pushPageUndo(imgDrag.pageIndex);
        imgDrag.moved = true;
      }
      if (!imgDrag.moved) return;

      const pageW = page.w ?? baseWidth;
      const pageH = page.h;
      const o = imgDrag.orig;
      const minSize = 64;
      let nextItem: SketchImageItem;
      if (imgDrag.mode === "move") {
        nextItem = {
          ...o,
          x: Math.round(Math.max(0, Math.min(pageW - o.w, o.x + dx))),
          y: Math.round(Math.max(0, Math.min(pageH - o.h, o.y + dy))),
        };
      } else {
        const aspect = o.h / Math.max(1, o.w);
        let nx = o.x;
        let ny = o.y;
        let nw = o.w;
        if (imgDrag.mode === "se" || imgDrag.mode === "ne") {
          nw = Math.max(minSize, Math.min(pageW - o.x, o.w + dx));
        } else {
          const right = o.x + o.w;
          nw = Math.max(minSize, Math.min(right, o.w - dx));
          nx = right - nw;
        }
        let nh = Math.round(nw * aspect);
        if (imgDrag.mode === "ne" || imgDrag.mode === "nw") {
          const bottom = o.y + o.h;
          if (nh > bottom) {
            nh = bottom;
            nw = Math.max(minSize, Math.round(nh / aspect));
            if (imgDrag.mode === "nw") nx = o.x + o.w - nw;
          }
          ny = bottom - nh;
        } else if (o.y + nh > pageH) {
          nh = pageH - o.y;
          nw = Math.max(minSize, Math.round(nh / aspect));
          if (imgDrag.mode === "sw") nx = o.x + o.w - nw;
        }
        nextItem = {
          ...o,
          x: Math.round(Math.max(0, nx)),
          y: Math.round(Math.max(0, ny)),
          w: Math.round(nw),
          h: Math.round(nh),
        };
      }
      page.images = page.images.map((im) => (im.id === imgDrag.imageId ? nextItem : im));
      invalidatePageCache(page.id);
      redrawCommittedLayer();
      redrawLiveLayer();
      return;
    }

    const selDrag = selectionDragRef.current;
    if (selDrag && selectionRef.current) {
      e.preventDefault();
      const pt = clientToPagePoint(e.clientX, e.clientY, selDrag.pageIndex);
      if (!pt) return;
      const page = pagesRef.current[selDrag.pageIndex];
      if (!page) return;
      if (!selDrag.moved && Math.hypot(pt.x - selDrag.startX, pt.y - selDrag.startY) > 2) {
        pushPageUndo(selDrag.pageIndex);
        selDrag.moved = true;
      }
      if (!selDrag.moved) return;

      if (selDrag.mode === "move") {
        const dx = pt.x - selDrag.startX;
        const dy = pt.y - selDrag.startY;
        selectionRef.current.indices.forEach((strokeIdx, arrIdx) => {
          const orig = selDrag.origStrokes[arrIdx];
          if (orig) page.strokes[strokeIdx] = translateStroke(orig, dx, dy);
        });
      } else {
        const ob = selDrag.origBounds;
        const origW = Math.max(24, ob.maxX - ob.minX);
        const origH = Math.max(24, ob.maxY - ob.minY);
        const curW = Math.max(24, pt.x - ob.minX);
        const curH = Math.max(24, pt.y - ob.minY);
        const factor = Math.max(0.35, Math.min(3.5, Math.max(curW / origW, curH / origH)));
        selectionRef.current.indices.forEach((strokeIdx, arrIdx) => {
          const orig = selDrag.origStrokes[arrIdx];
          if (orig) page.strokes[strokeIdx] = scaleStroke(orig, ob.minX, ob.minY, factor, factor);
        });
      }
      invalidatePageCache(page.id);
      redrawCommittedLayer();
      redrawLiveLayer();
      return;
    }

    e.preventDefault();
    const nativeEvent = e.nativeEvent;
    const samples: PointerEvent[] =
      typeof nativeEvent.getCoalescedEvents === "function"
        ? nativeEvent.getCoalescedEvents()
        : [nativeEvent];
    const events = samples.length > 0 ? [...samples] : [nativeEvent];
    const lastSample = events[events.length - 1];
    if (
      lastSample &&
      (Math.abs(lastSample.clientX - nativeEvent.clientX) > 0.05 ||
        Math.abs(lastSample.clientY - nativeEvent.clientY) > 0.05)
    ) {
      events.push(nativeEvent);
    }

    if (erasingPointerRef.current) {
      const step = Math.max(6, eraserSizeRef.current * 0.55);
      let anyErased = false;
      for (const sample of events) {
        const hit = clientToPagePoint(
          sample.clientX,
          sample.clientY,
          activePageIndexRef.current
        );
        if (!hit) continue;
        const prev = lastErasePtRef.current;
        if (prev && prev.pageIndex === hit.pageIndex) {
          const dist = Math.hypot(hit.x - prev.x, hit.y - prev.y);
          if (dist < step * 0.5) {
            eraserCursorRef.current = { pageIndex: hit.pageIndex, x: hit.x, y: hit.y };
            continue;
          }
          if (dist > step) {
            const count = Math.min(12, Math.ceil(dist / step));
            for (let k = 1; k < count; k += 1) {
              const t = k / count;
              if (
                eraseAtPoint(
                  hit.pageIndex,
                  prev.x + (hit.x - prev.x) * t,
                  prev.y + (hit.y - prev.y) * t
                )
              ) {
                anyErased = true;
              }
            }
          }
        }
        if (eraseAtPoint(hit.pageIndex, hit.x, hit.y)) {
          anyErased = true;
        }
        lastErasePtRef.current = { pageIndex: hit.pageIndex, x: hit.x, y: hit.y };
        eraserCursorRef.current = { pageIndex: hit.pageIndex, x: hit.x, y: hit.y };
      }
      if (anyErased) {
        eraseNeedsCommittedRedrawRef.current = true;
      }
      if (rafDrawRef.current === 0) {
        rafDrawRef.current = requestAnimationFrame(() => {
          rafDrawRef.current = 0;
          if (eraseNeedsCommittedRedrawRef.current) {
            eraseNeedsCommittedRedrawRef.current = false;
            redrawCommittedLayer();
          }
          redrawLiveLayer();
        });
      }
      return;
    }

    const lasso = lassoPolygonRef.current;
    if (lasso) {
      for (const sample of events) {
        const hit = clientToPagePoint(sample.clientX, sample.clientY, lasso.pageIndex);
        if (!hit) continue;
        const last = lasso.points[lasso.points.length - 1];
        if (!last || Math.hypot(hit.x - last[0], hit.y - last[1]) >= 4) {
          lasso.points.push([hit.x, hit.y]);
        }
      }
      if (rafDrawRef.current === 0) {
        rafDrawRef.current = requestAnimationFrame(() => {
          rafDrawRef.current = 0;
          redrawLiveLayer();
        });
      }
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;

    active.maxClientMove = Math.max(
      active.maxClientMove,
      Math.hypot(e.clientX - active.downClientX, e.clientY - active.downClientY)
    );

    if (shapeSnappedForStrokeRef.current) {
      return;
    }

    let lastX = active.stroke.p[active.stroke.p.length - 1][0];
    let lastY = active.stroke.p[active.stroke.p.length - 1][1];
    const { effectiveScale, layouts: moveLayouts } = getScaleAndPan();
    const minSampleDist = Math.max(0.08, 0.55 / Math.max(0.5, effectiveScale));
    const minSampleDistSq = minSampleDist * minSampleDist;
    const lockedEdge = rulerEdgeLockRef.current;
    const activeLayout = moveLayouts[active.pageIndex];
    for (const sample of events) {
      const hit = clientToPagePoint(sample.clientX, sample.clientY, active.pageIndex);
      if (!hit) continue;
      let targetX = hit.x;
      let targetY = hit.y;
      if (lockedEdge !== null && rulerVisibleRef.current && activeLayout) {
        const halfThickDoc = (RULER_THICKNESS_PX * 0.5) / Math.max(0.25, effectiveScale);
        const snapped = snapPointToRulerEdge(
          activeLayout.left + hit.x,
          activeLayout.top + hit.y,
          rulerStateRef.current,
          halfThickDoc,
          9999
        );
        if (snapped.snapped) {
          targetX = snapped.x - activeLayout.left;
          targetY = snapped.y - activeLayout.top;
        }
      }
      const p = extractPressure(sample);
      const sl = streamlineRef.current;
      const sx = sl ? sl.x + (targetX - sl.x) * (lockedEdge !== null ? 0.9 : 0.62) : targetX;
      const sy = sl ? sl.y + (targetY - sl.y) * (lockedEdge !== null ? 0.9 : 0.62) : targetY;
      const sp = sl ? sl.p + (p - sl.p) * 0.45 : p;
      streamlineRef.current = { x: sx, y: sy, p: sp };
      const rx = Math.round(sx * 100) / 100;
      const ry = Math.round(sy * 100) / 100;
      const rp = Math.round(sp * 100) / 100;
      const last = active.stroke.p[active.stroke.p.length - 1];
      const dx = rx - last[0];
      const dy = ry - last[1];
      if (dx * dx + dy * dy >= minSampleDistSq) {
        active.stroke.p.push([rx, ry, rp]);
        lastX = rx;
        lastY = ry;
      }
    }

    // Disable predicted-point overshoot spikes that cause flickering straight-line glitches on Android WebView
    predictedPointsRef.current = [];

    if (lockedEdge === null) {
      scheduleShapeHoldCheck(lastX, lastY);
    }

    if (rafDrawRef.current === 0) {
      rafDrawRef.current = requestAnimationFrame(() => {
        rafDrawRef.current = 0;
        redrawLiveLayer();
      });
    }
  };

  const finishPointerStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const now = getMonotonicMs();
    const isCancelled = e.type === "pointercancel";
    const isPenEnd =
      e.pointerType === "pen" ||
      (e.pointerType === "touch" && activeStylusIdsRef.current.has(e.pointerId));
    if (isPenEnd || (e.pointerType as string) === "eraser") {
      activeStylusIdsRef.current.delete(e.pointerId);
      lastPenSeenAtRef.current = now;
    }
    if (isCancelled) {
      canvasTapRef.current = null;
    }

    if (e.pointerType === "touch" && activePointerIdRef.current !== e.pointerId && !isPenEnd) {
      const removed = activeTouchMapRef.current.get(e.pointerId);
      activeTouchMapRef.current.delete(e.pointerId);
      const gesture = touchGestureRef.current;

      if (activeTouchMapRef.current.size === 0 && multiTapRef.current) {
        const mt = multiTapRef.current;
        multiTapRef.current = null;
        if (!mt.invalid && !gesture?.committed && now - mt.startedAt < 280) {
          if (mt.maxCount === 2) {
            touchGestureRef.current = null;
            handleUndo();
            showToast("Undo", 900);
            return;
          }
          if (mt.maxCount === 3) {
            touchGestureRef.current = null;
            handleRedo();
            showToast("Redo", 900);
            return;
          }
        }
      }

      if (
        gesture &&
        !gesture.committed &&
        removed &&
        !removed.palm &&
        activeTouchMapRef.current.size === 0 &&
        (toolRef.current === "hand" || toolRef.current === "text" || penOnly || readOnlyMode)
      ) {
        const hit = clientToPagePoint(e.clientX, e.clientY);
        const page = hit ? pagesRef.current[hit.pageIndex] : undefined;
        const isCleanTouchTap =
          !isCancelled &&
          now - removed.downAt <= SINGLE_TAP_MAX_DURATION_MS &&
          Math.hypot(e.clientX - removed.startX, e.clientY - removed.startY) <= 10;

        if (isCleanTouchTap && hit && page && !readOnlyMode) {
          if (toggleCheckboxAtPoint(hit.pageIndex, hit.x, hit.y)) {
            canvasTapRef.current = null;
            touchGestureRef.current = null;
            return;
          }
          if (toolRef.current === "text") {
            const existing = findTextItemAtPoint(page, hit.x, hit.y);
            if (existing) {
              openTextBlockForEditing(hit.pageIndex, existing, false);
            } else if (editingTextRef.current) {
              commitEditingText({ keepTool: true });
            } else {
              const prefs = userPrefsRef.current;
              const pw = page.w ?? baseWidth;
              const startX = hit.x < 96 ? 52 : Math.min(hit.x, pw - 240);
              const fresh: SketchTextItem = {
                id: makeTextBlockId(),
                x: Math.max(24, Math.round(startX)),
                y: Math.max(24, Math.round(hit.y - 14)),
                w: Math.max(220, Math.min(pw - Math.max(24, Math.round(startX)) - 48, pw - 104)),
                text: "",
                fontSize: prefs.textFontSize,
                color: prefs.textColor,
                ...(prefs.textBold ? { bold: true } : {}),
                ...(prefs.textItalic ? { italic: true } : {}),
                ...(prefs.textUnderline ? { underline: true } : {}),
                ...(prefs.textAlign !== "left" ? { align: prefs.textAlign } : {}),
              };
              openTextBlockForEditing(hit.pageIndex, fresh, true);
            }
            canvasTapRef.current = null;
            touchGestureRef.current = null;
            return;
          }
        }

        const tappedImg =
          hit && !readOnlyMode
            ? findTappedImage(page, hit.x, hit.y)
            : undefined;
        if (tappedImg && hit) {
          canvasTapRef.current = null;
          const nextSelImg = { pageIndex: hit.pageIndex, imageId: tappedImg.id };
          selectedImageRef.current = nextSelImg;
          setSelectedImage(nextSelImg);
          redrawLiveLayer();
          showToast("Image selected. Drag corners to resize.", 1600);
        } else {
          let clearedAny = false;
          if (selectedImageRef.current) {
            selectedImageRef.current = null;
            setSelectedImage(null);
            clearedAny = true;
          }
          if (selectionRef.current) {
            selectionRef.current = null;
            setSelection(null);
            clearedAny = true;
          }
          if (clearedAny) redrawLiveLayer();

          let handledMemo = false;
          if (!clearedAny && hit && audioMemosRef.current.length > 0) {
            const tapped = page?.strokes.find(
              (st) =>
                st.aid &&
                typeof st.at === "number" &&
                hitTestStroke(hit.x, hit.y, st, 18)
            );
            if (tapped && tapped.aid && typeof tapped.at === "number") {
              handledMemo = true;
              canvasTapRef.current = null;
              setVoiceBarVisible(true);
              setActiveAudioId(tapped.aid);
              setSeekRequest({
                memoId: tapped.aid,
                ms: tapped.at,
                seq: getEpochMs(),
              });
              showToast("Jumped to voice memo timestamp", 1600);
            }
          }

          if (
            penDoubleTapEnabledRef.current &&
            !isCancelled &&
            !handledMemo &&
            toolRef.current === "hand" &&
            now - removed.downAt <= SINGLE_TAP_MAX_DURATION_MS &&
            Math.hypot(e.clientX - removed.startX, e.clientY - removed.startY) <=
              SINGLE_TAP_MAX_MOVE_PX
          ) {
            const prevTap = canvasTapRef.current;
            if (
              prevTap &&
              prevTap.pointerType === "touch" &&
              removed.downAt - prevTap.at <= DOUBLE_TAP_MAX_DELAY_MS &&
              Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) <=
                DOUBLE_TAP_MAX_DIST_PX
            ) {
              canvasTapRef.current = null;
              touchGestureRef.current = null;
              toggleHandModeFromDoubleTap();
              return;
            }
            canvasTapRef.current = {
              at: now,
              x: e.clientX,
              y: e.clientY,
              pointerType: "touch",
              pageIndex: null,
              hadMicroDotStroke: false,
            };
          }
        }
      }
      if (activeTouchMapRef.current.size < 2 && gesture?.mode === "pinch") {
        touchGestureRef.current = null;
      }
      if (activeTouchMapRef.current.size === 0) {
        const shouldFling =
          gesture?.mode === "scroll" &&
          gesture.committed &&
          !removed?.palm &&
          !isStylusProtecting(now) &&
          now - touchVelocityRef.current.lastT < 90;
        touchGestureRef.current = null;

        let launchedFling = false;
        if (shouldFling) {
          let vx = Math.max(-3.2, Math.min(3.2, touchVelocityRef.current.vx));
          let vy = Math.max(-4.5, Math.min(4.5, touchVelocityRef.current.vy));
          if (Math.hypot(vx, vy) > 0.12) {
            launchedFling = true;
            isFastGestureRef.current = true;
            cancelInertia();
            let prevTs = getMonotonicMs();
            const stepFling = (ts: number) => {
              const dt = Math.min(32, Math.max(4, ts - prevTs));
              prevTs = ts;
              const prevPanX = panXRef.current;
              const prevScrollY = scrollYRef.current;
              commitViewportNow(
                zoomRef.current,
                prevPanX + vx * dt,
                prevScrollY + vy * dt
              );
              const hitXEdge = Math.abs(panXRef.current - prevPanX) < 0.1;
              const hitYEdge = Math.abs(scrollYRef.current - prevScrollY) < 0.1;
              const decay = Math.pow(0.92, dt / 16.67);
              vx = hitXEdge ? 0 : vx * decay;
              vy = hitYEdge ? 0 : vy * decay;
              if (Math.hypot(vx, vy) > 0.03) {
                inertiaRafRef.current = requestAnimationFrame(stepFling);
              } else {
                inertiaRafRef.current = 0;
                isFastGestureRef.current = false;
                if (usedBitmapCacheInFrameRef.current) {
                  redrawCommittedLayer();
                }
              }
            };
            inertiaRafRef.current = requestAnimationFrame(stepFling);
          }
        }
        if (!launchedFling) {
          isFastGestureRef.current = false;
          if (usedBitmapCacheInFrameRef.current) {
            redrawCommittedLayer();
          }
        }
      }
    }

    if (shapeHoldTimerRef.current !== null) {
      window.clearTimeout(shapeHoldTimerRef.current);
      shapeHoldTimerRef.current = null;
    }

    if (handPanPointerRef.current && handPanPointerRef.current.pointerId === e.pointerId) {
      const panInfo = handPanPointerRef.current;
      handPanPointerRef.current = null;
      isFastGestureRef.current = false;
      if (usedBitmapCacheInFrameRef.current) {
        redrawCommittedLayer();
      }
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      if (!panInfo.moved) {
        const hit = clientToPagePoint(e.clientX, e.clientY);
        const page = hit ? pagesRef.current[hit.pageIndex] : undefined;
        if (hit && !readOnlyMode && toggleCheckboxAtPoint(hit.pageIndex, hit.x, hit.y)) {
          canvasTapRef.current = null;
          return;
        }
        const tappedImg =
          hit && !readOnlyMode
            ? findTappedImage(page, hit.x, hit.y)
            : undefined;
        if (tappedImg && hit) {
          canvasTapRef.current = null;
          const nextSelImg = { pageIndex: hit.pageIndex, imageId: tappedImg.id };
          selectedImageRef.current = nextSelImg;
          setSelectedImage(nextSelImg);
          redrawLiveLayer();
          showToast("Image selected. Drag corners to resize.", 1600);
        } else {
          let handledMemo = false;
          if (hit && audioMemosRef.current.length > 0) {
            const tapped = page?.strokes.find(
              (st) =>
                st.aid &&
                typeof st.at === "number" &&
                hitTestStroke(hit.x, hit.y, st, 18)
            );
            if (tapped && tapped.aid && typeof tapped.at === "number") {
              handledMemo = true;
              canvasTapRef.current = null;
              setVoiceBarVisible(true);
              setActiveAudioId(tapped.aid);
              setSeekRequest({
                memoId: tapped.aid,
                ms: tapped.at,
                seq: getEpochMs(),
              });
              showToast("Jumped to voice memo timestamp", 1600);
            }
          }
          if (
            penDoubleTapEnabledRef.current &&
            !isCancelled &&
            !handledMemo &&
            toolRef.current === "hand" &&
            now - panInfo.downAt <= SINGLE_TAP_MAX_DURATION_MS &&
            Math.hypot(e.clientX - panInfo.startX, e.clientY - panInfo.startY) <=
              SINGLE_TAP_MAX_MOVE_PX
          ) {
            const prevTap = canvasTapRef.current;
            if (
              prevTap &&
              prevTap.pointerType === e.pointerType &&
              panInfo.downAt - prevTap.at <= DOUBLE_TAP_MAX_DELAY_MS &&
              Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) <=
                DOUBLE_TAP_MAX_DIST_PX
            ) {
              canvasTapRef.current = null;
              toggleHandModeFromDoubleTap();
              return;
            }
            canvasTapRef.current = {
              at: now,
              x: e.clientX,
              y: e.clientY,
              pointerType: e.pointerType,
              pageIndex: null,
              hadMicroDotStroke: false,
            };
          }
        }
      } else {
        canvasTapRef.current = null;
      }
      return;
    }

    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (imageDragRef.current) {
      const dragged = imageDragRef.current;
      imageDragRef.current = null;
      if (dragged.moved) commitDocument();
      return;
    }

    if (selectionDragRef.current) {
      const dragged = selectionDragRef.current;
      selectionDragRef.current = null;
      if (dragged.moved) commitDocument();
      return;
    }

    if (erasingPointerRef.current) {
      erasingPointerRef.current = false;
      if (rafDrawRef.current !== 0) {
        cancelAnimationFrame(rafDrawRef.current);
        rafDrawRef.current = 0;
      }
      if (eraseNeedsCommittedRedrawRef.current) {
        eraseNeedsCommittedRedrawRef.current = false;
        redrawCommittedLayer();
      }
      lastErasePtRef.current = null;
      eraserCursorRef.current = null;
      redrawLiveLayer();
      if (erasedDirtyRef.current) {
        erasedDirtyRef.current = false;
        commitDocument();
      }
      return;
    }

    const lasso = lassoPolygonRef.current;
    if (lasso) {
      lassoPolygonRef.current = null;
      const page = pagesRef.current[lasso.pageIndex];
      const matched: number[] = [];
      if (page && lasso.points.length >= 3) {
        page.strokes.forEach((st, idx) => {
          if (strokeIntersectsLasso(st, lasso.points)) matched.push(idx);
        });
      }
      const nextSel =
        matched.length > 0 ? { pageIndex: lasso.pageIndex, indices: matched } : null;
      setSelection(nextSel);
      selectionRef.current = nextSel;
      redrawLiveLayer();
      return;
    }

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    streamlineRef.current = null;
    predictedPointsRef.current = [];
    rulerEdgeLockRef.current = null;
    if (rafDrawRef.current !== 0) {
      cancelAnimationFrame(rafDrawRef.current);
      rafDrawRef.current = 0;
    }
    redrawLiveLayer();

    if (finished && finished.stroke.p.length > 0) {
      if (!isCancelled && !shapeSnappedForStrokeRef.current) {
        const tailHit = clientToPagePoint(e.clientX, e.clientY, finished.pageIndex);
        if (tailHit) {
          const last = finished.stroke.p[finished.stroke.p.length - 1];
          const tdx = tailHit.x - last[0];
          const tdy = tailHit.y - last[1];
          if (tdx * tdx + tdy * tdy >= 0.04) {
            finished.stroke.p.push([tailHit.x, tailHit.y, extractPressure(e.nativeEvent)]);
          }
        }
      }
      let strokePathLen = 0;
      for (let i = 1; i < finished.stroke.p.length; i += 1) {
        strokePathLen += Math.hypot(
          finished.stroke.p[i][0] - finished.stroke.p[i - 1][0],
          finished.stroke.p[i][1] - finished.stroke.p[i - 1][1]
        );
      }
      const tapPage = pagesRef.current[finished.pageIndex];
      const lastTapPt = finished.stroke.p[finished.stroke.p.length - 1];
      const overTextOrImage = Boolean(
        tapPage &&
          lastTapPt &&
          (findTextItemAtPoint(tapPage, lastTapPt[0], lastTapPt[1]) ||
            findTappedImage(tapPage, lastTapPt[0], lastTapPt[1]))
      );
      const isWritingTool =
        finished.stroke.t === "pen" || finished.stroke.t === "hl";
      const isQuickTap =
        penDoubleTapEnabledRef.current &&
        !isCancelled &&
        !overTextOrImage &&
        isWritingTool &&
        (isPenEnd || e.pointerType === "mouse" || !penOnly) &&
        !readOnlyModeRef.current &&
        finished.stroke.p.length <= 6 &&
        strokePathLen <= SINGLE_TAP_MAX_PATH_LEN &&
        now - finished.downAt <= SINGLE_TAP_MAX_DURATION_MS &&
        finished.maxClientMove <= SINGLE_TAP_MAX_MOVE_PX &&
        Math.hypot(
          e.clientX - finished.downClientX,
          e.clientY - finished.downClientY
        ) <= SINGLE_TAP_MAX_MOVE_PX;

      if (isQuickTap) {
        const prevTap = canvasTapRef.current;
        if (
          prevTap &&
          prevTap.pointerType === e.pointerType &&
          finished.downAt - prevTap.at <= DOUBLE_TAP_MAX_DELAY_MS &&
          Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) <=
            DOUBLE_TAP_MAX_DIST_PX
        ) {
          canvasTapRef.current = null;
          if (prevTap.hadMicroDotStroke && prevTap.pageIndex !== null) {
            const topUndo = undoStackRef.current[undoStackRef.current.length - 1];
            const prevTargetPage = pagesRef.current[prevTap.pageIndex];
            if (
              topUndo &&
              topUndo.kind === "page" &&
              topUndo.pageIndex === prevTap.pageIndex &&
              prevTargetPage
            ) {
              undoStackRef.current.pop();
              pagesRef.current[prevTap.pageIndex] = shallowClonePage(topUndo.page);
              setUndoCount(undoStackRef.current.length);
              invalidatePageCache(prevTargetPage.id);
              redrawCommittedLayer();
              commitDocument();
            }
          }
          toggleHandModeFromDoubleTap();
          return;
        }
        canvasTapRef.current = {
          at: now,
          x: e.clientX,
          y: e.clientY,
          pointerType: e.pointerType,
          pageIndex: finished.pageIndex,
          hadMicroDotStroke: true,
        };
      } else {
        canvasTapRef.current = null;
      }

      let committedStroke = finished.stroke;
      if (
        shapeAssistEnabledRef.current &&
        !shapeSnappedForStrokeRef.current &&
        (committedStroke.t === "pen" || committedStroke.t === "hl") &&
        committedStroke.p.length >= 5
      ) {
        const snapped = detectAndSnapShape(committedStroke.p, {
          mode: committedStroke.t === "hl" ? "line-only" : "all",
        });
        if (snapped) {
          committedStroke = { ...committedStroke, p: snapped.points };
          showToast(SHAPE_TOAST_LABEL[snapped.kind], 1400);
        }
      }
      const targetPage = pagesRef.current[finished.pageIndex];
      if (targetPage) {
        pushPageUndo(finished.pageIndex);
        targetPage.strokes = [...targetPage.strokes, committedStroke];
        invalidatePageCache(targetPage.id);
        redrawCommittedLayer();
        commitDocument();
      }
    }
    if (pendingResizeRef.current && stageRef.current) {
      pendingResizeRef.current = false;
      const w = Math.max(240, stageRef.current.clientWidth);
      const h = Math.max(200, stageRef.current.clientHeight);
      stageSizeRef.current = { w, h };
      setStageSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      commitViewportNow(zoomRef.current, panXRef.current, scrollYRef.current);
    }
  };

  const handleStageWheel = (e: WheelEvent) => {
    cancelInertia();
    const stage = stageRef.current;
    if (e.ctrlKey && stage) {
      e.preventDefault();
      const rect = stage.getBoundingClientRect();
      const oldZoom = zoomRef.current;
      const factor = e.deltaY < 0 ? 1.12 : 0.9;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldZoom * factor));
      const oldM = getScaleAndPan(oldZoom);
      const ax = e.clientX - rect.left;
      const ay = e.clientY - rect.top;
      const docX = (ax - oldM.panX) / oldM.effectiveScale;
      const docY = (ay - oldM.offsetY + oldM.scrollY) / oldM.effectiveScale;
      const nextFit = Math.max(0.24, stageSizeRef.current.w / baseWidth);
      const nextScale = nextFit * nextZoom;
      const nextOffsetY =
        oldM.totalHeight * nextScale < stageSizeRef.current.h
          ? Math.round((stageSizeRef.current.h - oldM.totalHeight * nextScale) / 2)
          : 0;
      applyViewportTransform(
        nextZoom,
        ax - docX * nextScale,
        docY * nextScale - (ay - nextOffsetY)
      );
      return;
    }
    applyViewportTransform(
      zoomRef.current,
      panXRef.current - e.deltaX,
      scrollYRef.current + e.deltaY
    );
  };

  useEffect(() => {
    wheelHandlerRef.current = handleStageWheel;
  });

  const handleAddTag = () => {
    const clean = tagDraft.trim().replace(/^#+/, "");
    if (!clean) return;
    if (!note.tags.includes(clean)) {
      void onSaveNote(note.id, { tags: [...note.tags, clean] });
    }
    setTagDraft("");
  };

  const isLockedNote = Boolean(note.isLocked);
  const { layouts, totalWidth, totalHeight } = computePageLayouts(
    pagesState,
    scrollDirection
  );
  const fitBasisW =
    scrollDirection === "horizontal"
      ? layouts[activePageIndex]?.width ?? baseWidth
      : totalWidth;
  const effectiveScale = Math.max(0.18, stageSize.w / Math.max(320, fitBasisW)) * zoom;
  const docPixelW = totalWidth * effectiveScale;
  const renderMinPanX =
    docPixelW <= stageSize.w
      ? Math.round((stageSize.w - docPixelW) / 2)
      : Math.round(stageSize.w - docPixelW);
  const renderMaxPanX =
    docPixelW <= stageSize.w ? Math.round((stageSize.w - docPixelW) / 2) : 0;
  const renderPanX = Math.max(renderMinPanX, Math.min(renderMaxPanX, Math.round(panXState)));
  const maxScrollY = Math.max(0, Math.round(totalHeight * effectiveScale - stageSize.h));
  const renderOffsetY =
    totalHeight * effectiveScale < stageSize.h
      ? Math.round((stageSize.h - totalHeight * effectiveScale) / 2)
      : 0;
  const renderScrollY = Math.max(0, Math.min(maxScrollY, scrollY));
  const activeLayout = layouts[activePageIndex];
  const nearBottom =
    activeLayout &&
    maxScrollY - renderScrollY < 32 &&
    activeLayout.height < SKETCH_MAX_HEIGHT;

  const handleSpacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!spaceTool) return;
    e.preventDefault();
    e.stopPropagation();
    const pg = pagesRef.current[spaceTool.pageIndex];
    if (!pg) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    spaceDragRef.current = {
      pageIndex: spaceTool.pageIndex,
      startSplitY: spaceTool.splitY,
      startClientY: e.clientY,
      origPage: clonePages([pg])[0],
      undoPushed: false,
    };
  };

  const handleSpacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = spaceDragRef.current;
    if (!drag) return;
    e.preventDefault();
    e.stopPropagation();
    const deltaDoc = Math.round(
      (e.clientY - drag.startClientY) / Math.max(0.25, effectiveScale)
    );
    if (!drag.undoPushed && Math.abs(deltaDoc) > 2) {
      pushPageUndo(drag.pageIndex);
      drag.undoPushed = true;
    }
    if (!drag.undoPushed) return;
    const pg = pagesRef.current[drag.pageIndex];
    if (!pg) return;
    const splitY = drag.startSplitY;
    const clampedDelta = Math.max(-splitY + 40, deltaDoc);
    const orig = drag.origPage;
    pg.strokes = orig.strokes.map((st) => {
      let minY = Infinity;
      for (const pt of st.p) if (pt[1] < minY) minY = pt[1];
      return minY >= splitY
        ? { ...st, p: st.p.map(([x, y, pr]) => [x, Math.max(0, y + clampedDelta), pr]) }
        : st;
    });
    if (orig.images) {
      pg.images = orig.images.map((im) =>
        im.y >= splitY ? { ...im, y: Math.max(0, im.y + clampedDelta) } : im
      );
    }
    if (orig.texts) {
      pg.texts = orig.texts.map((tx) =>
        tx.y >= splitY ? { ...tx, y: Math.max(0, tx.y + clampedDelta) } : tx
      );
    }
    if (orig.stickies) {
      pg.stickies = orig.stickies.map((sn) =>
        sn.y >= splitY ? { ...sn, y: Math.max(0, sn.y + clampedDelta) } : sn
      );
    }
    pg.h = Math.min(SKETCH_MAX_HEIGHT, Math.max(orig.h, orig.h + Math.max(0, clampedDelta)));
    setSpaceTool({ pageIndex: drag.pageIndex, splitY: splitY + clampedDelta });
    invalidatePageCache(pg.id);
    redrawCommittedLayer();
  };

  const handleSpacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (spaceDragRef.current?.undoPushed) {
      commitDocument(undefined, { syncPagesState: true });
    }
    spaceDragRef.current = null;
  };

  const currentFolderName = note.folderId
    ? folders.find((f) => f.id === note.folderId)?.name ?? null
    : null;

  return (
    <div
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
      style={{ backgroundColor: "var(--pen-paper, var(--bg-canvas))" }}
    >
      {/* Compact Pen Note Header */}
      <header
        className={`relative z-40 flex shrink-0 items-center border-b ${
          compactFocusMode
            ? "min-h-[44px] gap-1 px-1.5 py-0.5"
            : "min-h-[52px] gap-1.5 px-2 py-1 sm:gap-2 sm:px-4"
        }`}
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-chrome)",
        }}
      >
        {!compactFocusMode && sidebarToggle}

        <button
          type="button"
          onClick={(e) => {
            spawnClickRipple(e);
            commitEditingText({ keepTool: true });
            void flushSave().then(() => onBack());
          }}
          aria-label="Back to workspace"
          className={`ui-press ui-ripple-host flex shrink-0 items-center gap-1 rounded-md border text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] ${
            compactFocusMode ? "h-10 w-10 justify-center px-0" : "h-11 px-2.5"
          }`}
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <ArrowLeftGlyph size={15} />
          {!compactFocusMode && <span className="hidden sm:inline">Back</span>}
        </button>

        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {!compactFocusMode && (
            <StylusPenGlyph size={15} className="hidden shrink-0 text-[var(--accent)] sm:inline" />
          )}
          <label htmlFor="pen-note-title" className="sr-only">
            Pen note title
          </label>
          <input
            id="pen-note-title"
            type="text"
            value={title}
            placeholder="Untitled Pen Note"
            onChange={(e) => {
              const next = e.target.value;
              setTitle(next);
              titleRef.current = next;
              scheduleSave();
            }}
            onBlur={() => void flushSave()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
            className="min-h-[40px] min-w-0 flex-1 truncate rounded-md bg-transparent px-2 text-[15px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] sm:text-[16px]"
          />
        </div>

        {!compactFocusMode && (
          <span
            className="hidden shrink-0 text-[12px] text-[var(--text-secondary)] sm:inline"
            aria-live="polite"
            title={saveError ?? undefined}
          >
            {saveState === "saving"
              ? "Saving..."
              : saveState === "unsaved"
                ? "Unsaved"
                : saveState === "error"
                  ? "Save failed"
                  : "Saved"}
          </span>
        )}

        {onToggleCompactFocus && userPrefs.showFocusBtn && (
          <button
            type="button"
            aria-pressed={compactFocusMode}
            aria-label={compactFocusMode ? "Exit split focus mode" : "Split focus mode"}
            title="Split Focus Mode"
            onClick={(e) => {
              spawnClickRipple(e);
              setOpenPopover(null);
              setNoteMenuOpen(false);
              onToggleCompactFocus();
            }}
            className={`ui-press ui-ripple-host hidden shrink-0 items-center justify-center gap-1.5 rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:flex ${
              compactFocusMode ? "h-10 w-10" : "h-11 w-11 md:w-auto md:px-2.5"
            }`}
            style={{
              borderColor: compactFocusMode ? "var(--accent)" : "var(--border-subtle)",
              backgroundColor: compactFocusMode ? "var(--surface-selected)" : undefined,
            }}
          >
            <EyeGlyph
              size={15}
              className={compactFocusMode ? "text-[var(--accent)]" : "text-[var(--text-primary)]"}
            />
            {!compactFocusMode && <span className="hidden text-[12px] font-medium md:inline">Focus</span>}
          </button>
        )}

        {userPrefs.showFloatBtn && (
        <button
          type="button"
          aria-pressed={floatingRefOpen}
          aria-label="Toggle floating reference window"
          title="Float Reference Note / Image / PDF"
          onClick={(e) => {
            spawnClickRipple(e);
            setOpenPopover(null);
            setNoteMenuOpen(false);
            setFloatingRefOpen((prev) => !prev);
          }}
          className={`ui-press ui-ripple-host hidden shrink-0 items-center justify-center gap-1.5 rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:flex ${
            compactFocusMode ? "h-10 w-10" : "h-11 w-11 md:w-auto md:px-2.5"
          }`}
          style={{
            borderColor: floatingRefOpen ? "var(--accent)" : "var(--border-subtle)",
            backgroundColor: floatingRefOpen ? "var(--surface-selected)" : undefined,
          }}
        >
          <FloatWindowGlyph
            size={16}
            className={floatingRefOpen ? "text-[var(--accent)]" : "text-[var(--text-primary)]"}
          />
          {!compactFocusMode && <span className="hidden text-[12px] font-medium md:inline">Float</span>}
        </button>
        )}

        <button
          ref={findToggleBtnRef}
          type="button"
          aria-expanded={findOpen}
          aria-label="Find in note"
          title="Find in note"
          onClick={(e) => {
            spawnClickRipple(e);
            setOpenPopover(null);
            setNoteMenuOpen(false);
            setFindOpen((prev) => !prev);
          }}
          className="ui-press ui-ripple-host flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          style={{
            borderColor: findOpen ? "var(--accent)" : "var(--border-subtle)",
            backgroundColor: findOpen ? "var(--surface-selected)" : undefined,
          }}
        >
          <SearchGlyph
            size={15}
            className={findOpen ? "text-[var(--accent)]" : "text-[var(--text-primary)]"}
          />
        </button>

        <button
          type="button"
          aria-pressed={note.isFavorite}
          aria-label={note.isFavorite ? "Remove from Favorites" : "Add to Favorites"}
          onClick={(e) => {
            spawnClickRipple(e);
            void onSaveNote(note.id, { isFavorite: !note.isFavorite });
          }}
          className="ui-press ui-ripple-host flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          style={{
            borderColor: note.isFavorite ? "var(--accent)" : "var(--border-subtle)",
            backgroundColor: note.isFavorite ? "var(--surface-selected)" : undefined,
          }}
        >
          <StarGlyph
            size={15}
            filled={note.isFavorite}
            className="text-[var(--accent)]"
          />
        </button>

        <div ref={noteMenuRef} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={noteMenuOpen}
            aria-label="Pen note options"
            onClick={(e) => {
              spawnClickRipple(e);
              setOpenPopover(null);
              setNoteMenuOpen((prev) => !prev);
            }}
            className="ui-press ui-ripple-host flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{
              borderColor: noteMenuOpen ? "var(--accent)" : "var(--border-subtle)",
              backgroundColor: noteMenuOpen ? "var(--surface-selected)" : undefined,
            }}
          >
            <MoreHorizontalGlyph size={17} />
          </button>

          {noteMenuOpen && (
            <>
              <div
                className="backdrop-fade fixed inset-0 z-40 bg-black/45 sm:bg-transparent"
                aria-hidden="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setNoteMenuOpen(false);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setNoteMenuOpen(false);
                }}
              />
              <div
                role="menu"
                aria-label="Pen note options"
                className="surface-pop theme-surface smooth-scroll-pane fixed inset-x-3 bottom-3 z-50 max-h-[78dvh] overflow-y-auto rounded-xl border p-2 sm:absolute sm:inset-auto sm:right-0 sm:top-[calc(100%+6px)] sm:z-50 sm:w-[256px] sm:p-1.5"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-elevated)",
                  boxShadow: "0 14px 32px rgba(0,0,0,0.28)",
                }}
              >
                <div
                  className="mb-1.5 flex items-center justify-between border-b px-1.5 pb-1.5 sm:hidden"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Pen Note Options
                  </span>
                  <button
                    type="button"
                    onClick={() => setNoteMenuOpen(false)}
                    aria-label="Close options"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)]"
                  >
                    <CloseGlyph size={15} />
                  </button>
                </div>

                {currentFolderName && (
                  <p className="px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)]">
                    Folder:{" "}
                    <span className="font-semibold text-[var(--text-primary)]">
                      {currentFolderName}
                    </span>
                  </p>
                )}

                <div
                  className="mb-1 border-b pb-1 sm:hidden"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setNoteMenuOpen(false);
                      setFloatingRefOpen((prev) => !prev);
                    }}
                    className="ui-press flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <FloatWindowGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                      <span>Float Reference Window</span>
                    </span>
                    <span
                      className="text-[11px] font-semibold"
                      style={{ color: floatingRefOpen ? "var(--accent)" : "var(--text-secondary)" }}
                    >
                      {floatingRefOpen ? "On" : "Off"}
                    </span>
                  </button>
                  {onToggleCompactFocus && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setNoteMenuOpen(false);
                        onToggleCompactFocus();
                      }}
                      className="ui-press flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                    >
                      <span className="flex items-center gap-2.5">
                        <EyeGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                        <span>Split Focus Mode</span>
                      </span>
                      <span
                        className="text-[11px] font-semibold"
                        style={{ color: compactFocusMode ? "var(--accent)" : "var(--text-secondary)" }}
                      >
                        {compactFocusMode ? "On" : "Off"}
                      </span>
                    </button>
                  )}
                </div>

                <div
                  className="mb-1 border-b pb-1"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {!readOnlyMode && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setNoteMenuOpen(false);
                        setSavedStickers(loadSavedStickers());
                        setStickersModalOpen(true);
                      }}
                      className="ui-press flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <PlusGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                      <span>Stickers</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setNoteMenuOpen(false);
                      setFindOpen(true);
                    }}
                    className="ui-press flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <SearchGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Find in Note</span>
                  </button>
                </div>

                <div className="px-2 py-1.5">
                  <div className="mb-1 flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--text-secondary)]">
                    <TagGlyph size={13} className="text-[var(--accent)]" />
                    <span>Tags</span>
                  </div>
                  {note.tags.length > 0 && (
                    <div className="mb-1.5 flex flex-wrap gap-1">
                      {note.tags.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() =>
                            void onSaveNote(note.id, {
                              tags: note.tags.filter((x) => x !== t),
                            })
                          }
                          aria-label={`Remove tag ${t}`}
                          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: "var(--surface-selected)",
                            color: "var(--accent)",
                          }}
                        >
                          <span>#{t}</span>
                          <CloseGlyph size={10} />
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onBlur={() => {
                        if (tagDraft.trim()) handleAddTag();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder="Add tag..."
                      aria-label="Add tag"
                      className="min-h-[34px] min-w-0 flex-1 rounded border px-2 text-[12px] text-[var(--text-primary)]"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-control)",
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddTag}
                      className="min-h-[34px] rounded border px-2.5 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      Add
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setNoteMenuOpen(false);
                    setOpenPopover(null);
                    setNoteStyleModalOpen(true);
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <PagesGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>Note style</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={exportingKind !== null}
                  aria-label="Export note"
                  onClick={() => {
                    setNoteMenuOpen(false);
                    setOpenPopover(null);
                    setExportModalOpen(true);
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-45"
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--accent)]" aria-hidden="true">
                    <path d="M12 3v12" />
                    <path d="m7 8 5-5 5 5" />
                    <path d="M5 17v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2" />
                  </svg>
                  <span>{exportingKind ? "Exporting..." : "Export"}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setNoteMenuOpen(false);
                    setOpenPopover(null);
                    handleExtendActivePage();
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <PagesGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>Extend Page Height</span>
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={readOnlyMode}
                  onClick={() => {
                    setNoteMenuOpen(false);
                    setOpenPopover(null);
                    const next = !readOnlyMode;
                    setReadOnlyMode(next);
                    if (next) {
                      setSelectedImage(null);
                      selectedImageRef.current = null;
                      setSelection(null);
                      selectionRef.current = null;
                      redrawLiveLayer();
                    }
                    showToast(next ? "Read Mode ON: Swipe safely to read" : "Write Mode ON");
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center justify-between gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <span className="flex items-center gap-2.5">
                    <EyeGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Read Mode</span>
                  </span>
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: readOnlyMode ? "var(--accent)" : "var(--text-secondary)" }}
                  >
                    {readOnlyMode ? "On" : "Off"}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setNoteMenuOpen(false);
                    void onSaveNote(note.id, { isPinned: !note.isPinned });
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <PinGlyph size={15} filled={note.isPinned} className="shrink-0 text-[var(--accent)]" />
                  <span>{note.isPinned ? "Unpin Note" : "Pin to Top"}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setNoteMenuOpen(false);
                    onMoveNote(note);
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <FolderMoveGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>Move to Folder</span>
                </button>

                {!isLockedNote ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setNoteMenuOpen(false);
                      onNoteLockAction(note, "set");
                    }}
                    className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <LockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Lock Note with Passcode</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setNoteMenuOpen(false);
                        onNoteLockAction(note, "lock-now");
                      }}
                      className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <LockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                      <span>Lock Now</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setNoteMenuOpen(false);
                        onNoteLockAction(note, "remove");
                      }}
                      className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <UnlockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                      <span>Remove Passcode</span>
                    </button>
                  </>
                )}

                <div
                  className="mt-1 border-t pt-1"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setNoteMenuOpen(false);
                      onDeleteNote(note);
                    }}
                    className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium hover:bg-[var(--danger-hover-bg)]"
                    style={{ color: "var(--danger)" }}
                  >
                    <TrashGlyph size={15} className="shrink-0" />
                    <span>Move to Trash</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </header>

      {/* In-Note Search Bar */}
      {findOpen && (
        <div
          role="search"
          aria-label="Find in this note"
          className="relative z-30 flex flex-wrap items-center gap-1.5 border-b px-2.5 py-2 sm:px-3"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="relative flex min-w-[160px] flex-1 items-center">
            <SearchGlyph
              size={14}
              className="pointer-events-none absolute left-2.5 text-[var(--text-secondary)]"
            />
            <input
              ref={findInputRef}
              type="search"
              value={findQuery}
              onChange={(e) => {
                setFindQuery(e.target.value);
                setActiveFindIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setFindOpen(false);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  jumpToFindMatch(safeFindIdx + (e.shiftKey ? -1 : 1));
                }
              }}
              placeholder="Find in this note..."
              aria-label="Search text, stickies, bookmarks, and voice transcripts"
              className="min-h-[44px] w-full rounded-lg border py-1.5 pl-8 pr-3 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
              }}
            />
          </div>

          <span
            role="status"
            aria-live="polite"
            className="min-w-[84px] text-center text-[12px] font-semibold tabular-nums text-[var(--text-secondary)]"
          >
            {findQuery.trim()
              ? findMatches.length > 0
                ? `${safeFindIdx + 1} / ${findMatches.length} (P${findMatches[safeFindIdx].pageIndex + 1})`
                : "No matches"
              : "Type to find"}
          </span>

          <button
            type="button"
            disabled={findMatches.length === 0}
            onClick={() => jumpToFindMatch(safeFindIdx - 1)}
            aria-label="Previous match"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
          >
            <ChevronLeftGlyph size={16} />
          </button>
          <button
            type="button"
            disabled={findMatches.length === 0}
            onClick={() => jumpToFindMatch(safeFindIdx + 1)}
            aria-label="Next match"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
            style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
          >
            <ChevronRightGlyph size={16} />
          </button>
          <button
            type="button"
            onClick={() => setFindOpen(false)}
            aria-label="Close find bar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <CloseGlyph size={15} />
          </button>

          {findMatches.length > 0 && findMatches[safeFindIdx] && (
            <p className="w-full truncate px-1 text-[11.5px] text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--accent)]">
                {findMatches[safeFindIdx].source}:
              </span>{" "}
              {findMatches[safeFindIdx].snippet}
            </p>
          )}
        </div>
      )}

      {/* ONE Single Straight-Line Stylus Toolbar: scrollable tools + pinned right actions */}
      <div
        className={`relative z-30 flex shrink-0 items-center border-b ${
          compactFocusMode ? "h-11" : "h-[52px]"
        }`}
        style={{
          backgroundColor: "var(--bg-chrome)",
          borderColor: "var(--border-subtle)",
        }}
      >
      <div className="relative min-w-0 flex-1">
      <div
        ref={toolbarScrollRef}
        onScroll={updateToolbarScrollCue}
        role="toolbar"
        aria-label="Pen tools"
        className={`no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto ${
          compactFocusMode ? "h-11 px-1.5" : "h-[52px] px-2 sm:px-3"
        }`}
      >
        <button
          ref={penBtnRef}
          type="button"
          aria-label="Pen brush options"
          title="Pen (tap again for brush & color)"
          aria-pressed={tool === "pen"}
          onClick={() => {
            if (tool === "pen") {
              toggleToolbarPopover("pen", penBtnRef.current);
            } else {
              switchTool("pen");
            }
          }}
          className="ui-press flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-md border transition-colors"
          style={{
            backgroundColor: tool === "pen" ? "var(--surface-selected)" : "transparent",
            borderColor: tool === "pen" ? "var(--accent)" : "transparent",
            color: tool === "pen" ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          {penBrush === "fountain" ? (
            <FountainPenGlyph size={15} />
          ) : penBrush === "pencil" ? (
            <PencilSketchGlyph size={15} />
          ) : (
            <StylusPenGlyph size={15} />
          )}
          <span
            className="mt-0.5 h-1 w-4 rounded-full"
            style={{ backgroundColor: getBrushColorCss(penColor) }}
          />
        </button>

        <button
          ref={hlBtnRef}
          type="button"
          aria-label="Highlighter options"
          title="Highlighter (tap again for color & size)"
          aria-pressed={tool === "hl"}
          onClick={() => {
            if (tool === "hl") {
              toggleToolbarPopover("hl", hlBtnRef.current);
            } else {
              switchTool("hl");
            }
          }}
          className="ui-press flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-md border transition-colors"
          style={{
            backgroundColor: tool === "hl" ? "var(--surface-selected)" : "transparent",
            borderColor: tool === "hl" ? "var(--accent)" : "transparent",
            color: tool === "hl" ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          <HighlightGlyph size={15} />
          <span
            className="mt-0.5 h-1 w-4 rounded-full opacity-75"
            style={{ backgroundColor: getBrushColorCss(hlColor) }}
          />
        </button>

        <button
          type="button"
          aria-label="Text tool (type with keyboard)"
          title="Type text with keyboard"
          aria-pressed={tool === "text"}
          onClick={() => {
            switchTool("text");
          }}
          className="ui-press flex h-11 w-11 shrink-0 items-center justify-center rounded-md border font-serif text-[16px] font-bold transition-colors"
          style={{
            backgroundColor: tool === "text" ? "var(--surface-selected)" : "transparent",
            borderColor: tool === "text" ? "var(--accent)" : "transparent",
            color: tool === "text" ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          T
        </button>

        <button
          ref={eraserBtnRef}
          type="button"
          aria-label="Eraser"
          title="Eraser (tap again for Area / Stroke & size)"
          aria-pressed={tool === "eraser"}
          onClick={() => {
            if (tool === "eraser") {
              toggleToolbarPopover("eraser", eraserBtnRef.current);
            } else {
              switchTool("eraser");
            }
          }}
          className="ui-press flex h-11 w-11 shrink-0 items-center justify-center rounded-md border transition-colors"
          style={{
            backgroundColor: tool === "eraser" ? "var(--surface-selected)" : "transparent",
            borderColor: tool === "eraser" ? "var(--accent)" : "transparent",
            color: tool === "eraser" ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          <EraserGlyph size={16} />
        </button>

        <button
          type="button"
          aria-label="Lasso select"
          title="Lasso Select"
          aria-pressed={tool === "lasso"}
          onClick={() => {
            switchTool("lasso");
          }}
          className="ui-press flex h-11 w-11 shrink-0 items-center justify-center rounded-md border transition-colors"
          style={{
            backgroundColor: tool === "lasso" ? "var(--surface-selected)" : "transparent",
            borderColor: tool === "lasso" ? "var(--accent)" : "transparent",
            color: tool === "lasso" ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          <LassoGlyph size={16} />
        </button>

        {userPrefs.showHandBtn && (
        <button
          type="button"
          aria-label="Hand pan and tap timestamps"
          title="Scroll / Pan"
          aria-pressed={tool === "hand"}
          onClick={() => {
            switchTool("hand");
          }}
          className="ui-press flex h-11 w-11 shrink-0 items-center justify-center rounded-md border transition-colors"
          style={{
            backgroundColor: tool === "hand" ? "var(--surface-selected)" : "transparent",
            borderColor: tool === "hand" ? "var(--accent)" : "transparent",
            color: tool === "hand" ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          <HandPanGlyph size={16} />
        </button>
        )}

        {userPrefs.showStraightenBtn && (
        <button
          type="button"
          aria-label="Straighten lines and shapes"
          title="Straighten lines & shapes"
          aria-pressed={shapeAssistEnabled}
          onClick={() => {
            const next = !shapeAssistEnabled;
            setShapeAssistEnabled(next);
            shapeAssistEnabledRef.current = next;
            setOpenPopover(null);
            showToast(
              next
                ? "Shape Assist ON: Line, Arrow, Angle, Rect, Diamond, Triangle, Pentagon, Hexagon, Star, Circle"
                : "Shape & line straighten OFF",
              next ? 2400 : 1400
            );
          }}
          className="ui-press flex h-11 w-11 shrink-0 items-center justify-center rounded-md border transition-colors"
          style={{
            backgroundColor: shapeAssistEnabled ? "var(--surface-selected)" : "transparent",
            borderColor: shapeAssistEnabled ? "var(--accent)" : "transparent",
            color: shapeAssistEnabled ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 19 11 5l4 8 5-4" />
            <rect x="13" y="13" width="7" height="7" rx="1" />
          </svg>
        </button>
        )}

        {userPrefs.showQuickColors && (
        <>
        <span
          aria-hidden="true"
          className="mx-0.5 h-5 w-px shrink-0"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />

        {/* 5 Independent Quick Color Circles (double-tap / double-click to customize) */}
        {(quickColorKind === "hl" ? hlQuickColors : penQuickColors).map((slotColor, idx) => {
          const activeToolColor = quickColorKind === "hl" ? hlColor : penColor;
          const isSelected =
            (tool === "pen" || tool === "hl") && activeToolColor === slotColor;
          const openQuickSlotPicker = (anchorEl: HTMLButtonElement) => {
            refreshPalette();
            const initial = cssColorToHex(
              isHexColor(slotColor)
                ? slotColor
                : paletteCacheRef.current[slotColor] ?? getBrushFallbackHex(slotColor)
            );
            const rect = anchorEl.getBoundingClientRect();
            editingQuickSlotRef.current = { kind: quickColorKind, idx };
            setColorPickerTargetKind(quickColorKind);
            setColorPickerInitialHex(initial);
            setColorPickerCoords({
              top: Math.max(
                52,
                Math.min(Math.round(rect.bottom + 6), Math.max(52, window.innerHeight - 460))
              ),
              left: Math.max(
                8,
                Math.min(Math.round(rect.left), Math.max(8, window.innerWidth - 316))
              ),
            });
            setColorPickerKey((k) => k + 1);
            setOpenPopover(null);
            setNoteMenuOpen(false);
            setColorPickerOpen(true);
          };
          return (
            <button
              key={`${quickColorKind}-${idx}`}
              type="button"
              onClick={(e) => {
                const now = performance.now();
                const prev = lastQuickColorTapRef.current;
                if (
                  prev &&
                  prev.kind === quickColorKind &&
                  prev.idx === idx &&
                  now - prev.at <= 420
                ) {
                  lastQuickColorTapRef.current = {
                    kind: quickColorKind,
                    idx,
                    at: 0,
                    openedAt: now,
                  };
                  openQuickSlotPicker(e.currentTarget);
                  return;
                }
                lastQuickColorTapRef.current = {
                  kind: quickColorKind,
                  idx,
                  at: now,
                  openedAt: 0,
                };
                if (toolRef.current !== quickColorKind) {
                  switchTool(quickColorKind);
                }
                setActiveInkColor(slotColor, quickColorKind);
                recordAndSyncRecentColor(slotColor);
                setOpenPopover(null);
              }}
              onDoubleClick={(e) => {
                const now = performance.now();
                const prev = lastQuickColorTapRef.current;
                if (prev && now - prev.openedAt < 180) return;
                lastQuickColorTapRef.current = {
                  kind: quickColorKind,
                  idx,
                  at: 0,
                  openedAt: now,
                };
                openQuickSlotPicker(e.currentTarget);
              }}
              aria-label={`${getSimpleColorName(slotColor)} ${quickColorKind === "hl" ? "highlighter" : "pen"}`}
              title={`${getSimpleColorName(slotColor)} (double-tap to change)`}
              className="ui-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-transform"
              style={{
                borderColor: isSelected ? "var(--accent)" : "var(--border-subtle)",
                backgroundColor: isSelected ? "var(--surface-selected)" : "transparent",
                boxShadow: isSelected ? "0 0 0 1.5px var(--accent)" : undefined,
              }}
            >
              <span
                className="h-[18px] w-[18px] rounded-full border border-black/20"
                style={{
                  backgroundColor: getBrushColorCss(slotColor),
                  opacity: quickColorKind === "hl" ? 0.72 : 1,
                }}
              />
            </button>
          );
        })}
        </>
        )}

        <input
          ref={imageFileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void insertImageFileToPage(f);
          }}
        />
      </div>
      {toolbarScrollCue.left && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-7"
          style={{
            background: "linear-gradient(to right, var(--bg-chrome), transparent)",
          }}
        />
      )}
      {toolbarScrollCue.right && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-8"
          style={{
            background: "linear-gradient(to left, var(--bg-chrome), transparent)",
          }}
        />
      )}
      </div>

      {/* Pinned right cluster: always reachable in portrait on phones and tablets */}
      <div
        className="flex shrink-0 items-center gap-0.5 border-l pl-1 pr-1 sm:gap-1 sm:pl-1.5 sm:pr-2"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <button
          type="button"
          onClick={handleUndo}
          disabled={undoCount === 0}
          aria-label="Undo stroke"
          title="Undo"
          className="ui-press flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
        >
          <UndoGlyph size={16} />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          disabled={redoCount === 0}
          aria-label="Redo stroke"
          title="Redo"
          className="ui-press flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
        >
          <RedoGlyph size={16} />
        </button>

        <button
          ref={toolsMoreBtnRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={openPopover === "tools"}
          onClick={() => toggleToolbarPopover("tools", toolsMoreBtnRef.current)}
          aria-label="More pen tools"
          title="Insert image, Pages, Voice memo, Palm lock"
          className="ui-press flex h-11 w-11 shrink-0 items-center justify-center rounded-md border transition-colors"
          style={{
            borderColor: openPopover === "tools" ? "var(--accent)" : "transparent",
            backgroundColor: openPopover === "tools" ? "var(--surface-selected)" : "transparent",
            color: openPopover === "tools" ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          <MoreHorizontalGlyph size={16} />
        </button>
      </div>
      </div>

      {/* Collapsible Voice Memo + Ink Sync Bar */}
      <PenVoiceBar
        visible={voiceBarVisible}
        memos={audioMemos}
        activeMemoId={activeAudioId}
        seekRequest={seekRequest}
        onSelectMemo={(id) => setActiveAudioId(id)}
        onRecordStateChange={(recording, startMs) => {
          const tempId = `__rec_${startMs}`;
          recordingStateRef.current = {
            active: recording,
            startMs,
            tempTakeId: tempId,
          };
        }}
        onUploadAudio={async (blob, filename, durationMs, transcript) => {
          if (!onUploadAttachment) return null;
          const file = new File([blob], filename, { type: blob.type || "audio/webm" });
          const att = await onUploadAttachment(note.id, file);
          const tempId = recordingStateRef.current.tempTakeId;
          if (tempId) {
            pagesRef.current = pagesRef.current.map((pg) => ({
              ...pg,
              strokes: pg.strokes.map((st) =>
                st.aid === tempId ? { ...st, aid: att.id } : st
              ),
            }));
          }
          const memo: SketchAudioMemo = {
            id: att.id,
            url: att.url,
            filename: att.filename,
            durationMs,
            createdAt: att.createdAt,
            ...(transcript ? { transcript } : {}),
          };
          const nextAudio = [...audioMemosRef.current, memo];
          audioMemosRef.current = nextAudio;
          setAudioMemos(nextAudio);
          setActiveAudioId(memo.id);
          commitDocument({ audio: nextAudio });
          redrawCommittedLayer();
          showToast(transcript ? "Voice memo + transcript saved" : "Voice memo synced to strokes");
          return memo;
        }}
        onUpdateMemoTranscript={(memoId, transcript) => {
          const nextAudio = audioMemosRef.current.map((m) =>
            m.id === memoId ? { ...m, transcript } : m
          );
          audioMemosRef.current = nextAudio;
          setAudioMemos(nextAudio);
          commitDocument({ audio: nextAudio });
        }}
        onInsertTranscriptOnPage={(transcript) => {
          insertTextBlockOnActivePage(transcript);
          showToast("Inserted transcript on page");
        }}
        onDeleteMemo={(id) => {
          const nextAudio = audioMemosRef.current.filter((m) => m.id !== id);
          audioMemosRef.current = nextAudio;
          setAudioMemos(nextAudio);
          if (activeAudioId === id) {
            setActiveAudioId(nextAudio[0]?.id ?? null);
          }
          commitDocument({ audio: nextAudio });
        }}
        onPlaybackChange={(playing, currentMs, memoId) => {
          const prevPlaying = playbackStateRef.current.playing;
          playbackStateRef.current = { playing, currentMs, memoId };
          if (playing || prevPlaying) {
            redrawCommittedLayer();
          }
        }}
      />

      {/* Popover Menus (bottom sheet in narrow portrait, anchored popover on tablet/landscape) */}
      {openPopover && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/45 sm:bg-transparent"
            aria-hidden="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              setOpenPopover(null);
            }}
            onClick={(e) => {
              e.stopPropagation();
              setOpenPopover(null);
            }}
          />
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Brush and Canvas Settings"
            data-sheet-mode={viewportOrientation.isNarrow ? "bottom-sheet" : "popover"}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="surface-pop smooth-scroll-pane fixed inset-x-2 bottom-2 z-50 w-auto touch-pan-y overflow-y-auto overscroll-contain rounded-2xl border p-3 pb-6 shadow-2xl sm:inset-auto sm:w-[294px] sm:max-w-[calc(100vw-16px)]"
            style={{
              ...(viewportOrientation.isNarrow
                ? { maxHeight: "76dvh" }
                : {
                    top: `${popoverCoords.top}px`,
                    left: `${popoverCoords.left}px`,
                    maxHeight: `${popoverCoords.maxHeight}px`,
                  }),
              WebkitOverflowScrolling: "touch",
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <div
              className="mb-2 flex items-center justify-between border-b pb-1.5 sm:hidden"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                {openPopover === "pen"
                  ? "Pen Options"
                  : openPopover === "hl"
                    ? "Highlighter Options"
                    : openPopover === "eraser"
                      ? "Eraser Options"
                      : "More Tools"}
              </span>
              <button
                type="button"
                onClick={() => setOpenPopover(null)}
                aria-label="Close tool sheet"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)]"
              >
                <CloseGlyph size={15} />
              </button>
            </div>
          {(openPopover === "pen" || openPopover === "hl") && (
            <div className="space-y-3">
              {/* Live Canvas Stroke Preview (renders actual selected brush physics) */}
              <div
                className="flex h-11 items-center justify-center rounded-lg border px-2"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-canvas)",
                }}
              >
                <canvas
                  ref={previewCanvasRef}
                  role="img"
                  aria-label="Brush stroke preview"
                  className="h-11 w-[240px] max-w-full"
                />
              </div>

              {openPopover === "pen" && (
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Pen Tip
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: "ballpoint", label: "Ballpoint" },
                        { id: "fountain", label: "Fountain" },
                        { id: "pencil", label: "Pencil" },
                        { id: "brush", label: "Marker" },
                      ] as const
                    ).map((b) => {
                      const active = penBrush === b.id;
                      const strokeTone = getBrushColorCss(penColor);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setPenBrush(b.id)}
                          aria-pressed={active}
                          className="flex min-h-[58px] flex-col items-center justify-end gap-1 rounded-lg border pt-1.5 pb-1 text-[10.5px] font-medium transition-colors"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor: active ? "var(--surface-selected)" : "transparent",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          <svg
                            viewBox="0 0 28 32"
                            className={`h-7 w-7 transition-transform ${active ? "-translate-y-0.5" : ""}`}
                            aria-hidden="true"
                          >
                            {b.id === "fountain" && (
                              <>
                                <path d="M14 2 L19 14 L17 20 L11 20 L9 14 Z" fill="none" stroke="currentColor" strokeWidth="1.6" />
                                <rect x="10" y="20" width="8" height="10" rx="1.5" fill={strokeTone} opacity="0.85" />
                                <line x1="14" y1="2" x2="14" y2="12" stroke="currentColor" strokeWidth="1.2" />
                              </>
                            )}
                            {b.id === "ballpoint" && (
                              <>
                                <polygon points="14,2 18,12 10,12" fill={strokeTone} />
                                <rect x="9.5" y="12" width="9" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
                              </>
                            )}
                            {b.id === "pencil" && (
                              <>
                                <polygon points="14,2 17,9 11,9" fill={strokeTone} />
                                <polygon points="11,9 17,9 18,14 10,14" fill="none" stroke="currentColor" strokeWidth="1.3" />
                                <rect x="10" y="14" width="8" height="16" rx="1" fill="none" stroke="currentColor" strokeWidth="1.6" />
                              </>
                            )}
                            {b.id === "brush" && (
                              <>
                                <polygon points="10.5,4 17.5,2.5 17.5,11 10.5,11" fill={strokeTone} />
                                <rect x="9.5" y="11" width="9" height="4" rx="0.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
                                <rect x="10" y="15" width="8" height="15" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                              </>
                            )}
                          </svg>
                          <span>{b.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Samsung-Style Pill Size Indicator Bar */}
              {(() => {
                const isHl = openPopover === "hl";
                const min = isHl ? 8 : 0.8;
                const max = isHl ? 40 : 18;
                const step = isHl ? 1 : 0.2;
                const cur = isHl ? hlSize : penSize;
                const frac = Math.max(0, Math.min(1, (cur - min) / (max - min)));
                const thumbDotPx = Math.round(3 + frac * 12);
                const applyVal = (nextRaw: number) => {
                  const snapped =
                    Math.round(Math.max(min, Math.min(max, nextRaw)) / step) * step;
                  const clean = Math.round(snapped * 10) / 10;
                  if (isHl) setHlSize(clean);
                  else setPenSize(clean);
                };
                const updateFromClientX = (clientX: number) => {
                  const el = sizeTrackRef.current;
                  if (!el) return;
                  const rect = el.getBoundingClientRect();
                  const innerPad = 14;
                  const usable = Math.max(1, rect.width - innerPad * 2);
                  const ratio = Math.max(
                    0,
                    Math.min(1, (clientX - rect.left - innerPad) / usable)
                  );
                  applyVal(min + ratio * (max - min));
                };
                return (
                  <div>
                    <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                      Size
                    </p>
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        aria-label="Decrease size"
                        onClick={() => applyVal(cur - (isHl ? 2 : 0.5))}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-base font-semibold hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        -
                      </button>

                      <div
                        ref={sizeTrackRef}
                        role="slider"
                        tabIndex={0}
                        aria-label="Stroke size slider"
                        aria-valuemin={min}
                        aria-valuemax={max}
                        aria-valuenow={cur}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                            e.preventDefault();
                            applyVal(cur - step);
                          } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                            e.preventDefault();
                            applyVal(cur + step);
                          }
                        }}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            // Synthetic or uncapturable pointer
                          }
                          sizeTrackDragRef.current = true;
                          updateFromClientX(e.clientX);
                        }}
                        onPointerMove={(e) => {
                          if (!sizeTrackDragRef.current) return;
                          updateFromClientX(e.clientX);
                        }}
                        onPointerUp={(e) => {
                          sizeTrackDragRef.current = false;
                          try {
                            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                              e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                          } catch {
                            // Ignore release errors
                          }
                        }}
                        onPointerCancel={() => {
                          sizeTrackDragRef.current = false;
                        }}
                        className="relative flex h-8 min-w-0 flex-1 cursor-pointer touch-none items-center rounded-full border px-3.5 select-none"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          borderColor: "var(--border-subtle)",
                        }}
                      >
                        <div className="pointer-events-none flex w-full items-center justify-between">
                          {Array.from({ length: 11 }, (_, idx) => {
                            const barH = 4 + Math.round((idx / 10) * 10);
                            return (
                              <span
                                key={idx}
                                aria-hidden="true"
                                className="w-[2px] rounded-full"
                                style={{
                                  height: `${barH}px`,
                                  backgroundColor: "var(--text-secondary)",
                                  opacity: idx / 10 <= frac ? 0.8 : 0.3,
                                }}
                              />
                            );
                          })}
                        </div>

                        <div className="pointer-events-none absolute inset-y-0 right-3.5 left-3.5">
                          <div
                            className="absolute top-1/2 flex h-[50px] w-8 -translate-x-1/2 -translate-y-[58%] flex-col items-center justify-between rounded-full border py-1.5 shadow-lg"
                            style={{
                              left: `${frac * 100}%`,
                              backgroundColor: "var(--bg-elevated)",
                              borderColor: "var(--accent)",
                            }}
                          >
                            <span
                              className="text-[10.5px] font-bold leading-none tabular-nums"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {Math.round(cur * 10) / 10}
                            </span>
                            <span
                              aria-hidden="true"
                              className="block rounded-full border border-black/15"
                              style={{
                                width: `${thumbDotPx}px`,
                                height: `${thumbDotPx}px`,
                                backgroundColor: getBrushColorCss(
                                  openPopover === "hl" ? hlColor : penColor
                                ),
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        aria-label="Increase size"
                        onClick={() => applyVal(cur + (isHl ? 2 : 0.5))}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-base font-semibold hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })()}

              {openPopover === "pen" && (
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Line Pattern
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "solid", label: "Solid", dash: undefined },
                        { id: "dashed", label: "Dashed", dash: "7 5" },
                        { id: "dotted", label: "Dotted", dash: "2 5" },
                      ] as const
                    ).map((pat) => {
                      const active = lineStyle === pat.id;
                      return (
                        <button
                          key={pat.id}
                          type="button"
                          aria-pressed={active}
                          aria-label={`${pat.label} line`}
                          onClick={() => setLineStyle(pat.id)}
                          className="flex min-h-[34px] flex-col items-center justify-center gap-0.5 rounded-md border px-1.5 text-[10.5px] font-medium"
                          style={{
                            borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor: active ? "var(--surface-selected)" : "transparent",
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          <svg viewBox="0 0 44 6" className="h-2 w-10" aria-hidden="true">
                            <line
                              x1="2"
                              y1="3"
                              x2="42"
                              y2="3"
                              stroke="currentColor"
                              strokeWidth="2.4"
                              strokeLinecap="round"
                              strokeDasharray={pat.dash}
                            />
                          </svg>
                          <span>{pat.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Favorite Pen Combos (1-tap brush + color + size presets) */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Favorite Pens
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveCurrentFavoritePen}
                    className="rounded-md border px-2 py-0.5 text-[10.5px] font-semibold hover:bg-[var(--surface-hover)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--accent)",
                    }}
                  >
                    + Save
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {favoritePens.map((slot, idx) => (
                    <div key={`fav-pen-${idx}`} className="group relative flex items-center">
                      <button
                        type="button"
                        onClick={() => handleApplyFavoritePen(slot)}
                        title={`${getPenBrushLabel(slot.brush)}, ${getSimpleColorName(slot.color)}`}
                        aria-label={`Apply ${getPenBrushLabel(slot.brush)} ${getSimpleColorName(slot.color)}`}
                        className="flex min-h-[34px] items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold hover:bg-[var(--surface-hover)]"
                        style={{
                          borderColor: "var(--border-subtle)",
                          backgroundColor: "var(--bg-canvas)",
                        }}
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-black/20"
                          style={{
                            backgroundColor: getBrushColorCss(slot.color),
                            opacity: slot.brush === "hl" ? 0.65 : 1,
                          }}
                        />
                        <span>{getPenBrushLabel(slot.brush)}</span>
                      </button>
                      {favoritePens.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Remove ${getSimpleColorName(slot.color)} favorite pen`}
                          onClick={() => handleRemoveFavoritePen(idx)}
                          className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-full text-[10px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--danger)]"
                        >
                          &times;
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick Color Swatches + Recent 3 Colors + Custom Picker */}
              <div className="space-y-2.5">
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Quick Colors
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(openPopover === "hl" ? hlQuickColors : penQuickColors).map((qc, idx) => {
                      const popoverColor = openPopover === "hl" ? hlColor : penColor;
                      const targetKind = openPopover === "hl" ? "hl" : "pen";
                      const selected = popoverColor === qc;
                      return (
                        <button
                          key={`${targetKind}-pop-${idx}`}
                          type="button"
                          aria-label={`${getSimpleColorName(qc)}`}
                          title={getSimpleColorName(qc)}
                          onClick={() => {
                            setActiveInkColor(qc, targetKind);
                            recordAndSyncRecentColor(qc);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-full border"
                          style={{
                            borderColor: selected ? "var(--accent)" : "var(--border-subtle)",
                            boxShadow: selected ? "0 0 0 2px var(--accent)" : undefined,
                          }}
                        >
                          <span
                            className="h-5.5 w-5.5 rounded-full border border-black/15"
                            style={{ backgroundColor: getBrushColorCss(qc) }}
                          />
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      aria-label="Custom color picker"
                      title="Swatches & Spectrum color picker"
                      onClick={() => {
                        const popoverColor = openPopover === "hl" ? hlColor : penColor;
                        const targetKind = openPopover === "hl" ? "hl" : "pen";
                        refreshPalette();
                        const initial = cssColorToHex(
                          isHexColor(popoverColor)
                            ? popoverColor
                            : paletteCacheRef.current[popoverColor] ??
                                getBrushFallbackHex(popoverColor)
                        );
                        editingQuickSlotRef.current = null;
                        setColorPickerTargetKind(targetKind);
                        setColorPickerInitialHex(initial);
                        setColorPickerCoords({
                          top: Math.max(
                            52,
                            Math.min(popoverCoords.top, Math.max(52, window.innerHeight - 460))
                          ),
                          left: Math.max(
                            8,
                            Math.min(popoverCoords.left, Math.max(8, window.innerWidth - 316))
                          ),
                        });
                        setColorPickerKey((k) => k + 1);
                        setOpenPopover(null);
                        setColorPickerOpen(true);
                      }}
                      className="relative flex h-8 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border"
                      style={{
                        borderColor: isHexColor(
                          openPopover === "hl" ? hlColor : penColor
                        )
                          ? "var(--accent)"
                          : "var(--border-subtle)",
                        boxShadow: isHexColor(
                          openPopover === "hl" ? hlColor : penColor
                        )
                          ? "0 0 0 2px var(--accent)"
                          : undefined,
                        background:
                          "conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ef4444)",
                      }}
                    />
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Recent
                  </p>
                  <div className="flex items-center gap-1.5">
                    {recentColors.slice(0, 3).map((rc, idx) => {
                      const popoverColor = openPopover === "hl" ? hlColor : penColor;
                      const targetKind = openPopover === "hl" ? "hl" : "pen";
                      const selected =
                        isHexColor(popoverColor) &&
                        popoverColor.toLowerCase() === rc.toLowerCase();
                      return (
                        <button
                          key={`${rc}-${idx}`}
                          type="button"
                          aria-label={`Recent color ${rc}`}
                          onClick={() => {
                            setActiveInkColor(rc, targetKind);
                            recordAndSyncRecentColor(rc);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-full border"
                          style={{
                            borderColor: selected ? "var(--accent)" : "var(--border-subtle)",
                            boxShadow: selected ? "0 0 0 2px var(--accent)" : undefined,
                          }}
                        >
                          <span
                            className="h-5.5 w-5.5 rounded-full border border-black/15"
                            style={{ backgroundColor: rc }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {openPopover === "eraser" && (
            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  Eraser Mode
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "area", label: "Area" },
                      { id: "stroke", label: "Stroke" },
                    ] as const
                  ).map((m) => {
                    const active = eraserMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setEraserMode(m.id)}
                        className="min-h-[38px] rounded-lg border text-[12.5px] font-semibold transition-colors"
                        style={{
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          backgroundColor: active ? "var(--surface-selected)" : "transparent",
                          color: active ? "var(--accent)" : "var(--text-primary)",
                        }}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  {eraserMode === "area"
                    ? "Erases parts of ink strokes along path"
                    : "Deletes entire touched stroke at once"}
                </p>
              </div>

              {(() => {
                const min = 8;
                const max = 60;
                const step = 2;
                const frac = Math.max(0, Math.min(1, (eraserSize - min) / (max - min)));
                const ringPx = Math.round(7 + frac * 11);
                const applyVal = (nextRaw: number) => {
                  const snapped =
                    Math.round(Math.max(min, Math.min(max, nextRaw)) / step) * step;
                  setEraserSize(Math.round(snapped));
                };
                const updateFromClientX = (clientX: number) => {
                  const el = eraserSizeTrackRef.current;
                  if (!el) return;
                  const rect = el.getBoundingClientRect();
                  const innerPad = 14;
                  const usable = Math.max(1, rect.width - innerPad * 2);
                  const ratio = Math.max(
                    0,
                    Math.min(1, (clientX - rect.left - innerPad) / usable)
                  );
                  applyVal(min + ratio * (max - min));
                };
                return (
                  <div>
                    <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                      Eraser Size
                    </p>
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        aria-label="Decrease eraser size"
                        onClick={() => applyVal(eraserSize - 4)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-base font-semibold hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        -
                      </button>

                      <div
                        ref={eraserSizeTrackRef}
                        role="slider"
                        tabIndex={0}
                        aria-label="Eraser size slider"
                        aria-valuemin={min}
                        aria-valuemax={max}
                        aria-valuenow={eraserSize}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                            e.preventDefault();
                            applyVal(eraserSize - step);
                          } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                            e.preventDefault();
                            applyVal(eraserSize + step);
                          }
                        }}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            // Synthetic or uncapturable pointer
                          }
                          eraserSizeDragRef.current = true;
                          updateFromClientX(e.clientX);
                        }}
                        onPointerMove={(e) => {
                          if (!eraserSizeDragRef.current) return;
                          updateFromClientX(e.clientX);
                        }}
                        onPointerUp={(e) => {
                          eraserSizeDragRef.current = false;
                          try {
                            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                              e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                          } catch {
                            // Ignore release errors
                          }
                        }}
                        onPointerCancel={() => {
                          eraserSizeDragRef.current = false;
                        }}
                        className="relative flex h-8 min-w-0 flex-1 cursor-pointer touch-none items-center rounded-full border px-3.5 select-none"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          borderColor: "var(--border-subtle)",
                        }}
                      >
                        <div className="pointer-events-none flex w-full items-center justify-between">
                          {Array.from({ length: 11 }, (_, idx) => {
                            const barH = 4 + Math.round((idx / 10) * 10);
                            return (
                              <span
                                key={idx}
                                aria-hidden="true"
                                className="w-[2px] rounded-full"
                                style={{
                                  height: `${barH}px`,
                                  backgroundColor: "var(--text-secondary)",
                                  opacity: idx / 10 <= frac ? 0.8 : 0.3,
                                }}
                              />
                            );
                          })}
                        </div>

                        <div className="pointer-events-none absolute inset-y-0 right-3.5 left-3.5">
                          <div
                            className="absolute top-1/2 flex h-[50px] w-8 -translate-x-1/2 -translate-y-[58%] flex-col items-center justify-between rounded-full border py-1.5 shadow-lg"
                            style={{
                              left: `${frac * 100}%`,
                              backgroundColor: "var(--bg-elevated)",
                              borderColor: "var(--accent)",
                            }}
                          >
                            <span
                              className="text-[10.5px] font-bold leading-none tabular-nums"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {eraserSize}
                            </span>
                            <span
                              aria-hidden="true"
                              className="block rounded-full border-2"
                              style={{
                                width: `${ringPx}px`,
                                height: `${ringPx}px`,
                                borderColor: "var(--text-primary)",
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        aria-label="Increase eraser size"
                        onClick={() => applyVal(eraserSize + 4)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-base font-semibold hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div
                className="border-t pt-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <button
                  type="button"
                  onClick={handleClearActivePage}
                  className="ui-press flex min-h-[40px] w-full items-center gap-2 rounded-md px-2 text-left text-[12.5px] font-medium hover:bg-[var(--danger-hover-bg)]"
                  style={{ color: "var(--danger)" }}
                >
                  <TrashGlyph size={14} className="shrink-0" />
                  <span>Clear Active Page</span>
                </button>
              </div>
            </div>
          )}

          {openPopover === "tools" && (
            <div className="space-y-2.5">
              {/* Insert & Canvas Tools */}
              <div className="space-y-0.5">
                <p className="mb-1 px-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  Insert
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    imageFileInputRef.current?.click();
                  }}
                  className="ui-press flex min-h-[40px] w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                >
                  <ImageGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>Insert Image</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    handleAddStickyNote();
                  }}
                  className="ui-press flex min-h-[40px] w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--accent)]" aria-hidden="true">
                    <path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z" />
                    <path d="M15 3v6h6" />
                  </svg>
                  <span>Add Sticky Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    setPageDrawerOpen(true);
                  }}
                  className="ui-press flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-md px-2 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                >
                  <span className="flex items-center gap-2.5">
                    <PagesGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Pages &amp; PDF Slides</span>
                  </span>
                  <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
                    {pagesState.length}
                  </span>
                </button>
              </div>

              {/* Study & Geometry Tools */}
              <div
                className="space-y-0.5 border-t pt-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <p className="mb-1 px-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  Study Tools
                </p>
                <button
                  type="button"
                  aria-pressed={rulerVisible}
                  onClick={() => {
                    setOpenPopover(null);
                    setRulerVisible((prev) => {
                      const next = !prev;
                      if (next) {
                        const { cssW, cssH, panX, offsetY, scrollY: sy, effectiveScale } =
                          getScaleAndPan();
                        setRulerState({
                          cx: (cssW * 0.5 - panX) / effectiveScale,
                          cy: (cssH * 0.45 - offsetY + sy) / effectiveScale,
                          angleDeg: 0,
                          length: 620,
                        });
                      }
                      return next;
                    });
                  }}
                  className="ui-press flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-md px-2 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                >
                  <span className="flex items-center gap-2.5">
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" className="shrink-0 text-[var(--accent)]" aria-hidden="true">
                      <rect x="2" y="7" width="20" height="10" rx="2" />
                      <path d="M6 7v4M10 7v3M14 7v4M18 7v3" />
                    </svg>
                    <span>Drafting Ruler</span>
                  </span>
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: rulerVisible ? "var(--accent)" : "var(--text-secondary)" }}
                  >
                    {rulerVisible ? "On" : "Off"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPopover(null);
                    const { cssH, offsetY, scrollY: sy, effectiveScale, layouts } =
                      getScaleAndPan();
                    const pgIdx = activePageIndexRef.current;
                    const lay = layouts[pgIdx];
                    const midDocY = lay
                      ? Math.max(
                          60,
                          Math.min(lay.height - 80, (cssH * 0.42 - offsetY + sy) / effectiveScale - lay.top)
                        )
                      : 300;
                    setSpaceTool({ pageIndex: pgIdx, splitY: Math.round(midDocY) });
                  }}
                  className="ui-press flex min-h-[40px] w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-[var(--accent)]" aria-hidden="true">
                    <path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4M4 12h16" />
                  </svg>
                  <span>Insert / Remove Space</span>
                </button>
                <button
                  type="button"
                  aria-pressed={voiceBarVisible}
                  onClick={() => {
                    setOpenPopover(null);
                    setVoiceBarVisible((prev) => !prev);
                  }}
                  className="ui-press flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-md px-2 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                >
                  <span className="flex items-center gap-2.5">
                    <MicGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Voice Memo + Transcript</span>
                  </span>
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: voiceBarVisible ? "var(--accent)" : "var(--text-secondary)" }}
                  >
                    {voiceBarVisible ? "On" : "Off"}
                  </span>
                </button>
              </div>

              {/* Page & Reading Layout */}
              <div
                className="space-y-1.5 border-t pt-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <p className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  Reading Layout
                </p>
                <div
                  className="grid grid-cols-3 gap-1 rounded-lg border p-0.5"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  {(
                    [
                      { id: "vertical", label: "Vertical" },
                      { id: "horizontal", label: "Pages" },
                      { id: "book", label: "Book 2p" },
                    ] as const
                  ).map((m) => {
                    const active = scrollDirection === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleChangeScrollDirection(m.id)}
                        className="min-h-[34px] rounded-md text-[11px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? "var(--surface-selected)"
                            : "transparent",
                          color: active ? "var(--accent)" : "var(--text-secondary)",
                        }}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Stylus Preferences */}
              <div
                className="space-y-0.5 border-t pt-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <p className="mb-1 px-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  Stylus
                </p>
                <button
                  type="button"
                  aria-pressed={pinFavBar}
                  onClick={() => {
                    const next = !pinFavBar;
                    setPinFavBar(next);
                    saveMobilePrefs({ showFavoritePensBar: next });
                    setOpenPopover(null);
                  }}
                  className="ui-press flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-md px-2 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                >
                  <span>Pin Favorite Pens Bar</span>
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: pinFavBar ? "var(--accent)" : "var(--text-secondary)" }}
                  >
                    {pinFavBar ? "On" : "Off"}
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={holdToStraighten}
                  onClick={() => {
                    const next = !holdToStraighten;
                    setHoldToStraighten(next);
                    saveMobilePrefs({ holdToStraighten: next });
                    setOpenPopover(null);
                    showToast(
                      next
                        ? "Hold-to-straighten ON: pause pen tip to snap shapes"
                        : "Hold-to-straighten OFF"
                    );
                  }}
                  className="ui-press flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-md px-2 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                >
                  <span>Hold to Straighten</span>
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: holdToStraighten ? "var(--accent)" : "var(--text-secondary)" }}
                  >
                    {holdToStraighten ? "On" : "Off"}
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={penOnly}
                  onClick={() => {
                    const next = !penOnly;
                    userExplicitPenOnlyRef.current = true;
                    savePenOnlyPref(next);
                    saveMobilePrefs({ penOnly: next });
                    setPenOnly(next);
                    manualTouchUnlockRef.current = !next;
                    setOpenPopover(null);
                    showToast(
                      next
                        ? "Palm lock ON: Stylus writes, 1 finger scrolls, 2 fingers zoom"
                        : "Touch + Pen enabled"
                    );
                  }}
                  className="ui-press flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-md px-2 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                >
                  <span className="flex items-center gap-2.5">
                    <PalmLockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Palm Lock</span>
                  </span>
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: penOnly ? "var(--accent)" : "var(--text-secondary)" }}
                  >
                    {penOnly ? "On" : "Off"}
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={penDoubleTapEnabled}
                  onClick={() => {
                    const next = !penDoubleTapEnabled;
                    setPenDoubleTapEnabled(next);
                    savePenDoubleTapPref(next);
                    saveMobilePrefs({ penDoubleTapEnabled: next });
                    setOpenPopover(null);
                    showToast(
                      next
                        ? "Double-tap to pan enabled (stationary taps only)"
                        : "Double-tap to pan disabled"
                    );
                  }}
                  className="ui-press flex min-h-[40px] w-full items-center justify-between gap-2.5 rounded-md px-2 text-left text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                >
                  <span className="flex items-center gap-2.5">
                    <HandPanGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Double-Tap to Pan</span>
                  </span>
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: penDoubleTapEnabled ? "var(--accent)" : "var(--text-secondary)" }}
                  >
                    {penDoubleTapEnabled ? "On" : "Off"}
                  </span>
                </button>
              </div>
            </div>
          )}
          </div>
        </>
      )}

      {/* Samsung-Style Full Color Picker Popover */}
      {colorPickerOpen && (
        <PenColorPickerPopover
          key={colorPickerKey}
          open
          initialHex={colorPickerInitialHex}
          coords={colorPickerCoords}
          presetColors={(colorPickerTargetKind === "hl"
            ? hlQuickColors
            : penQuickColors
          ).map(getBrushFallbackHex)}
          onCancel={() => {
            editingQuickSlotRef.current = null;
            setColorPickerOpen(false);
          }}
          onApply={(hex) => {
            const editSlot = editingQuickSlotRef.current;
            const targetKind = editSlot?.kind ?? colorPickerTargetKind;
            if (editSlot) {
              if (editSlot.kind === "hl") {
                setHlQuickColors((prev) => {
                  const next = prev.map((v, i) => (i === editSlot.idx ? hex : v));
                  saveQuickColors(HL_QUICK_COLORS_KEY, next);
                  return next;
                });
              } else {
                setPenQuickColors((prev) => {
                  const next = prev.map((v, i) => (i === editSlot.idx ? hex : v));
                  saveQuickColors(PEN_QUICK_COLORS_KEY, next);
                  return next;
                });
              }
              editingQuickSlotRef.current = null;
            }
            if (toolRef.current !== targetKind && (toolRef.current === "pen" || toolRef.current === "hl")) {
              switchTool(targetKind);
            }
            setActiveInkColor(hex, targetKind);
            setRecentColors(loadRecentColors());
            setColorPickerOpen(false);
          }}
          onStartEyedropper={() => {
            eyedropperTargetKindRef.current =
              editingQuickSlotRef.current?.kind ?? colorPickerTargetKind;
            setColorPickerOpen(false);
            setEyedropperActive(true);
            eyedropperActiveRef.current = true;
            showToast("Tap anywhere on the page to pick a color");
          }}
        />
      )}

      {/* Full-Viewport Multi-Page Palm-Rejected Pen Canvas */}
      <div
        ref={stageRef}
        onDragOver={(e) => {
          if (e.dataTransfer?.types?.includes("Files")) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            if (!isFileDragOver) setIsFileDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsFileDragOver(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsFileDragOver(false);
          const files = Array.from(e.dataTransfer?.files ?? []);
          const dropPt = { x: e.clientX, y: e.clientY };
          for (const f of files) {
            if (f.type.startsWith("image/")) {
              void insertImageFileToPage(f, dropPt);
            } else if (f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")) {
              void handleImportPdfFile(f);
            }
          }
        }}
        className="relative min-h-0 flex-1 overflow-hidden select-none"
        style={{
          touchAction: "none",
          overscrollBehavior: "none",
        }}
      >
        <canvas
          ref={baseCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
        <canvas
          ref={liveCanvasRef}
          role="img"
          aria-label="Full-page handwritten pen note canvas"
          data-pen-only={penOnly ? "true" : "false"}
          data-tool={tool}
          onPointerEnter={handlePointerEnterOrHover}
          onPointerLeave={handlePointerLeave}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointerStroke}
          onPointerCancel={finishPointerStroke}
          onLostPointerCapture={finishPointerStroke}
          className={`relative z-10 block h-full w-full ${
            tool === "hand" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"
          }`}
          style={{
            touchAction: "none",
          }}
        />

        {/* In-Note Sticky Notes Layer, Drafting Ruler & Space Inserter */}
        <PenStickyNotesLayer
          pages={pagesState}
          layouts={layouts}
          effectiveScale={effectiveScale}
          panX={renderPanX}
          offsetY={renderOffsetY}
          scrollY={renderScrollY}
          readOnly={readOnlyMode}
          autoEditStickyId={autoEditStickyId}
          onAutoEditConsumed={() => setAutoEditStickyId(null)}
          onDefaultColorChange={(color) => {
            saveMobilePrefs({ defaultStickyColor: color });
          }}
          onUpdateSticky={handleUpdateStickyNote}
          onDeleteSticky={handleDeleteStickyNote}
        />
        {rulerVisible && (
          <PenRulerOverlay
            ruler={rulerState}
            effectiveScale={effectiveScale}
            panX={renderPanX}
            offsetY={renderOffsetY}
            scrollY={renderScrollY}
            onChange={setRulerState}
            onClose={() => setRulerVisible(false)}
          />
        )}
        {spaceTool && layouts[spaceTool.pageIndex] && (
          <div
            role="region"
            aria-label="Insert or remove vertical space"
            className="absolute inset-x-0 z-30 flex -translate-y-1/2 touch-none items-center justify-center"
            style={{
              top: `${
                renderOffsetY +
                (layouts[spaceTool.pageIndex].top + spaceTool.splitY) * effectiveScale -
                renderScrollY
              }px`,
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="h-[2px] flex-1" style={{ backgroundColor: "var(--accent)" }} />
            <div
              onPointerDown={handleSpacePointerDown}
              onPointerMove={handleSpacePointerMove}
              onPointerUp={handleSpacePointerUp}
              className="flex min-h-[38px] cursor-ns-resize items-center gap-2 rounded-full border px-3 text-xs font-semibold shadow-lg"
              style={{
                backgroundColor: "var(--accent)",
                borderColor: "var(--accent)",
                color: "#ffffff",
              }}
            >
              <span>Drag to shift space</span>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setSpaceTool(null)}
                className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold hover:bg-white/30"
              >
                Done
              </button>
            </div>
            <div className="h-[2px] flex-1" style={{ backgroundColor: "var(--accent)" }} />
          </div>
        )}

        {/* Optional Pinned Favorite Pens Quick Strip */}
        {pinFavBar && favoritePens.length > 0 && (
          <div
            role="toolbar"
            aria-label="Favorite pens"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="absolute top-3 left-3 z-20 flex flex-col gap-1.5 rounded-2xl border p-1.5 shadow-lg"
            style={{
              backgroundColor: "color-mix(in srgb, var(--bg-elevated) 92%, transparent)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {favoritePens.map((slot, idx) => (
              <button
                key={`pinned-fav-${idx}`}
                type="button"
                onClick={() => handleApplyFavoritePen(slot)}
                title={`${getPenBrushLabel(slot.brush)} ${getSimpleColorName(slot.color)}`}
                aria-label={`${getPenBrushLabel(slot.brush)} ${getSimpleColorName(slot.color)}`}
                className="flex h-10 w-10 items-center justify-center rounded-xl border transition-transform active:scale-95"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-canvas)",
                }}
              >
                <span
                  className="rounded-full border border-black/20"
                  style={{
                    width: `${Math.max(8, Math.min(22, Math.round(slot.size * 1.4 + 6)))}px`,
                    height: `${Math.max(8, Math.min(22, Math.round(slot.size * 1.4 + 6)))}px`,
                    backgroundColor: getBrushColorCss(slot.color),
                    opacity: slot.brush === "hl" ? 0.65 : 1,
                  }}
                />
              </button>
            ))}
          </div>
        )}

        {/* Horizontal / Book Mode Page Turn Bar */}
        {scrollDirection !== "vertical" && pagesState.length > 1 && !selection && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="absolute bottom-3 left-3 z-20 flex items-center gap-1 rounded-full border px-1.5 py-1 shadow-lg"
            style={{
              backgroundColor: "color-mix(in srgb, var(--bg-elevated) 94%, transparent)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <button
              type="button"
              disabled={activePageIndex <= 0}
              onClick={() =>
                scrollToPage(
                  Math.max(0, activePageIndex - (scrollDirection === "book" ? 2 : 1))
                )
              }
              className="min-h-[34px] rounded-full px-2.5 text-xs font-semibold disabled:opacity-35"
            >
              Prev
            </button>
            <span className="px-1 text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
              {activePageIndex + 1} / {pagesState.length}
            </span>
            <button
              type="button"
              disabled={activePageIndex >= pagesState.length - 1}
              onClick={() =>
                scrollToPage(
                  Math.min(
                    pagesState.length - 1,
                    activePageIndex + (scrollDirection === "book" ? 2 : 1)
                  )
                )
              }
              className="min-h-[34px] rounded-full px-2.5 text-xs font-semibold disabled:opacity-35"
            >
              Next
            </button>
          </div>
        )}

        {/* Direct-DOM Scroll position thumb (zero React re-renders during scroll) */}
        <div
          ref={scrollThumbRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-1.5 z-20 w-1.5 rounded-full transition-opacity duration-200"
          style={{
            display: "none",
            height: "48px",
            opacity: 0.25,
            backgroundColor: "var(--accent)",
          }}
        />

        {/* Inline Keyboard Text Block Overlay (transparent over ruled/grid paper) */}
        {editingText && (
          <div
            ref={textOverlayWrapRef}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="group/textwrap absolute z-30 rounded-sm border border-dashed"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "color-mix(in srgb, var(--bg-canvas) 35%, transparent)",
            }}
          >
            <button
              type="button"
              aria-label="Move text block"
              title="Drag to move text"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                const cur = editingTextRef.current;
                if (!cur) return;
                textDragRef.current = {
                  mode: "move",
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origX: cur.item.x,
                  origY: cur.item.y,
                  origW: cur.item.w,
                };
              }}
              onPointerMove={(e) => {
                const drag = textDragRef.current;
                if (!drag || drag.mode !== "move") return;
                const { effectiveScale } = getScaleAndPan();
                const dx = (e.clientX - drag.startClientX) / Math.max(0.25, effectiveScale);
                const dy = (e.clientY - drag.startClientY) / Math.max(0.25, effectiveScale);
                const cur = editingTextRef.current;
                const pg = cur ? pagesRef.current[cur.pageIndex] : null;
                const pw = pg?.w ?? baseWidth;
                const ph = pg?.h ?? PEN_NOTE_DEFAULT_HEIGHT;
                updateEditingTextItem((prev) => ({
                  ...prev,
                  x: Math.max(8, Math.min(pw - prev.w - 8, Math.round(drag.origX + dx))),
                  y: Math.max(8, Math.min(ph - 48, Math.round(drag.origY + dy))),
                }));
              }}
              onPointerUp={(e) => {
                textDragRef.current = null;
                try {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // Ignore
                }
              }}
              onPointerCancel={() => {
                textDragRef.current = null;
              }}
              className="absolute left-0 flex h-8 min-w-[60px] cursor-move touch-none items-center justify-center px-3 text-[11px] font-semibold -top-8 rounded-t group-data-[flip-move=bottom]/textwrap:top-full group-data-[flip-move=bottom]/textwrap:rounded-t-none group-data-[flip-move=bottom]/textwrap:rounded-b"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              Move
            </button>

            <textarea
              ref={textAreaRef}
              aria-label="Note text editor"
              data-testid="pen-text-editor-input"
              value={editingText.item.text}
              placeholder="Start typing..."
              onChange={(e) => {
                const nextVal = e.target.value;
                updateEditingTextItem((prev) => ({ ...prev, text: nextVal }));
              }}
              onBlur={(e) => {
                const next = e.relatedTarget as HTMLElement | null;
                if (
                  next &&
                  (textOverlayWrapRef.current?.contains(next) ||
                    next.closest('[data-testid="pen-text-formatting-bar"]'))
                ) {
                  return;
                }
                commitEditingText({ keepTool: true });
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  commitEditingText({ keepTool: true });
                  return;
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  const ta = e.currentTarget;
                  const val = ta.value;
                  const start = ta.selectionStart ?? val.length;
                  const end = ta.selectionEnd ?? start;
                  const lineStart = val.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
                  const currentLine = val.slice(lineStart, start);
                  const matchedPrefix = currentLine.startsWith("• ")
                    ? "• "
                    : currentLine.startsWith("☐ ")
                      ? "☐ "
                      : currentLine.startsWith("☑ ")
                        ? "☑ "
                        : null;
                  if (matchedPrefix) {
                    e.preventDefault();
                    if (currentLine === matchedPrefix && end === start) {
                      const nextVal = val.slice(0, lineStart) + val.slice(end);
                      updateEditingTextItem((prev) => ({ ...prev, text: nextVal }));
                      requestAnimationFrame(() => {
                        if (textAreaRef.current) {
                          textAreaRef.current.setSelectionRange(lineStart, lineStart);
                        }
                      });
                    } else {
                      const nextPrefix = matchedPrefix === "☑ " ? "☐ " : matchedPrefix;
                      const insert = `\n${nextPrefix}`;
                      const nextVal = val.slice(0, start) + insert + val.slice(end);
                      const nextPos = start + insert.length;
                      updateEditingTextItem((prev) => ({ ...prev, text: nextVal }));
                      requestAnimationFrame(() => {
                        if (textAreaRef.current) {
                          textAreaRef.current.setSelectionRange(nextPos, nextPos);
                        }
                      });
                    }
                  }
                }
              }}
              className="block w-full resize-none overflow-hidden bg-transparent p-1 outline-none placeholder:opacity-55"
              style={{
                fontFamily: '"IBM Plex Sans", system-ui, -apple-system, sans-serif',
                color: getBrushColorCss(editingText.item.color ?? "ink"),
                fontWeight: editingText.item.bold ? 700 : 400,
                fontStyle: editingText.item.italic ? "italic" : "normal",
                textDecoration: editingText.item.underline ? "underline" : "none",
                textAlign: editingText.item.align ?? "left",
                backgroundColor: editingText.item.highlight || "transparent",
                lineHeight: 1.42,
              }}
            />

            <button
              type="button"
              aria-label="Resize text width"
              title="Drag to resize width"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                const cur = editingTextRef.current;
                if (!cur) return;
                textDragRef.current = {
                  mode: "resize",
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origX: cur.item.x,
                  origY: cur.item.y,
                  origW: cur.item.w,
                };
              }}
              onPointerMove={(e) => {
                const drag = textDragRef.current;
                if (!drag || drag.mode !== "resize") return;
                const { effectiveScale } = getScaleAndPan();
                const dx = (e.clientX - drag.startClientX) / Math.max(0.25, effectiveScale);
                const cur = editingTextRef.current;
                const pg = cur ? pagesRef.current[cur.pageIndex] : null;
                const pw = pg?.w ?? baseWidth;
                updateEditingTextItem((prev) => ({
                  ...prev,
                  w: Math.max(140, Math.min(pw - prev.x - 16, Math.round(drag.origW + dx))),
                }));
              }}
              onPointerUp={(e) => {
                textDragRef.current = null;
                try {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // Ignore
                }
              }}
              onPointerCancel={() => {
                textDragRef.current = null;
              }}
              className="absolute top-1/2 -right-3 flex h-11 w-6 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center"
            >
              <span
                className="h-8 w-2.5 rounded-full border shadow-sm"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--accent)",
                }}
              />
            </button>
          </div>
        )}

        {/* Eyedropper Mode Banner */}
        {eyedropperActive && (
          <div
            role="status"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="surface-pop absolute top-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-lg"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
              color: "var(--text-primary)",
            }}
          >
            <span>Tap anywhere on page to pick color</span>
            <button
              type="button"
              onClick={() => {
                setEyedropperActive(false);
                eyedropperActiveRef.current = false;
              }}
              className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: "var(--surface-selected)",
                color: "var(--accent)",
              }}
            >
              Cancel
            </button>
          </div>
        )}

        {/* Zoom / Pan Controls Pill */}
        {isTransformActive && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="ui-press absolute right-3 bottom-3 z-30 flex min-h-[40px] items-center gap-1 rounded-full border px-1.5 text-xs font-semibold shadow-md"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
              color: "var(--text-primary)",
            }}
          >
            <button
              type="button"
              aria-label="Zoom out page"
              onClick={() => stepZoomBy(0.84)}
              className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--surface-hover)]"
            >
              -
            </button>
            <button
              type="button"
              aria-label="Reset page zoom"
              onClick={resetViewportView}
              className="flex h-8 items-center rounded-full px-2.5 hover:bg-[var(--surface-hover)]"
            >
              <span className="tabular-nums">{Math.round(zoom * 100)}%</span>
            </button>
            <button
              type="button"
              aria-label="Zoom in page"
              onClick={() => stepZoomBy(1.18)}
              className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--surface-hover)]"
            >
              +
            </button>
          </div>
        )}

        {/* Drop file indicator */}
        {isFileDragOver && (
          <div
            className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed text-sm font-semibold"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "color-mix(in srgb, var(--bg-elevated) 82%, transparent)",
              color: "var(--accent)",
            }}
          >
            Drop image or PDF onto page
          </div>
        )}

        {/* Embedded Image Adjustment Bar */}
        {selectedImage && (
          <div
            role="region"
            aria-label="Selected image actions"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="surface-pop absolute bottom-3 left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-2xl border px-2.5 py-2 shadow-2xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
            }}
          >
            <button
              type="button"
              onClick={() =>
                mutateSelectedImage((im, pw, ph) => {
                  const cx = im.x + im.w / 2;
                  const cy = im.y + im.h / 2;
                  let nextW = im.h;
                  let nextH = im.w;
                  const maxAllowedW = Math.max(48, pw - 24);
                  const maxAllowedH = Math.max(48, ph - 24);
                  if (nextW > maxAllowedW || nextH > maxAllowedH) {
                    const shrink = Math.min(maxAllowedW / nextW, maxAllowedH / nextH);
                    nextW = Math.max(48, Math.round(nextW * shrink));
                    nextH = Math.max(48, Math.round(nextH * shrink));
                  }
                  return {
                    ...im,
                    x: Math.round(Math.max(0, Math.min(pw - nextW, cx - nextW / 2))),
                    y: Math.round(Math.max(0, Math.min(ph - nextH, cy - nextH / 2))),
                    w: nextW,
                    h: nextH,
                    r: ((im.r ?? 0) + 90) % 360 || undefined,
                  };
                })
              }
              className="flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              <span>Rotate 90 deg</span>
            </button>

            {(() => {
              const activeItem = pagesState[selectedImage.pageIndex]?.images?.find(
                (im) => im.id === selectedImage.imageId
              );
              const isFront = activeItem?.layer === "front";
              return (
                <button
                  type="button"
                  aria-label={isFront ? "Send image behind ink" : "Bring image in front of ink"}
                  onClick={() =>
                    mutateSelectedImage((im) => ({
                      ...im,
                      layer: im.layer === "front" ? undefined : "front",
                    }))
                  }
                  className="flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
                  style={{
                    borderColor: isFront ? "var(--accent)" : "var(--border-subtle)",
                    backgroundColor: isFront ? "var(--surface-selected)" : "transparent",
                    color: isFront ? "var(--accent)" : "var(--text-primary)",
                  }}
                >
                  <span>{isFront ? "Send backward" : "Bring to front"}</span>
                </button>
              );
            })()}

            <button
              type="button"
              onClick={handleDuplicateSelectedImage}
              aria-label="Duplicate selected image"
              className="flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              <CopyGlyph size={13} />
              <span>Clone</span>
            </button>

            <button
              type="button"
              onClick={() => mutateSelectedImage(() => null)}
              aria-label="Delete selected image"
              className="flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--danger)",
              }}
            >
              <TrashGlyph size={13} />
              <span>Delete</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedImage(null);
                selectedImageRef.current = null;
                redrawLiveLayer();
              }}
              className="min-h-[38px] rounded-lg px-2.5 text-xs font-semibold"
              style={{
                backgroundColor: "var(--accent)",
                color: "#ffffff",
              }}
            >
              Done
            </button>
          </div>
        )}

        {/* Lasso Selection Floating Action Bar */}
        {selection && selection.indices.length > 0 && (
          <div
            role="region"
            aria-label="Lasso selection actions"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="surface-pop absolute bottom-3 left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-2xl border px-2.5 py-2 shadow-2xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
            }}
          >
            {penQuickColors.map((qc, idx) => (
              <button
                key={`lasso-color-${idx}`}
                type="button"
                aria-label={`Recolor selection color ${idx + 1}`}
                onClick={() => mutateSelectionStrokes((st) => ({ ...st, c: qc }))}
                className="flex h-11 w-11 items-center justify-center rounded-full"
              >
                <span
                  className="h-7 w-7 rounded-full border border-black/15"
                  style={{ backgroundColor: getBrushColorCss(qc) }}
                />
              </button>
            ))}

            <button
              type="button"
              onClick={handleDuplicateSelection}
              aria-label="Duplicate selected strokes"
              className="flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              <CopyGlyph size={13} />
              <span>Clone</span>
            </button>

            <button
              type="button"
              onClick={handleCopySelection}
              aria-label="Copy selected strokes across pages or notes"
              className="flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              <CopyGlyph size={13} />
              <span>Copy</span>
            </button>

            <button
              type="button"
              onClick={handleCutSelection}
              aria-label="Cut selected strokes"
              className="flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              <span>Cut</span>
            </button>

            <button
              type="button"
              onClick={handleRotateSelection}
              aria-label="Rotate selected strokes 90 degrees"
              className="flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            >
              <span>Rotate</span>
            </button>

            <button
              type="button"
              onClick={handleSaveSelectionAsSticker}
              aria-label="Save selection as reusable sticker"
              className="flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--accent)",
              }}
            >
              <PlusGlyph size={12} />
              <span>Sticker</span>
            </button>

            <button
              type="button"
              onClick={() => mutateSelectionStrokes(() => null)}
              aria-label="Delete selected strokes"
              className="flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--danger)",
              }}
            >
              <TrashGlyph size={13} />
              <span>Delete</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelection(null);
                selectionRef.current = null;
                redrawLiveLayer();
              }}
              className="min-h-[44px] rounded-lg px-3 text-xs font-semibold"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              Done
            </button>
          </div>
        )}

        {/* Cross-Page / Cross-Note Paste Pill */}
        {clipboardHasData && !readOnlyMode && !editingText && !selection && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="surface-pop fixed right-4 bottom-20 z-30 flex items-center gap-1 rounded-full border pl-1 pr-1 py-1 shadow-xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
            }}
          >
            <button
              type="button"
              onClick={handlePasteClipboard}
              aria-label="Paste copied strokes on current page"
              className="flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              <CopyGlyph size={13} />
              <span>Paste</span>
            </button>
            <button
              type="button"
              onClick={() => {
                clearLassoClipboard();
                setClipboardHasData(false);
              }}
              aria-label="Clear clipboard"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            >
              <CloseGlyph size={13} />
            </button>
          </div>
        )}

        {/* Extend bottom page button */}
        {nearBottom && !selection && zoom <= 1.03 && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={handleAddBlankPage}
            className="ui-press absolute bottom-3 left-1/2 z-20 flex min-h-[38px] -translate-x-1/2 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-medium shadow-sm"
            style={{
              backgroundColor: "color-mix(in srgb, var(--bg-elevated) 92%, transparent)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            <PlusGlyph size={12} className="text-[var(--accent)]" />
            <span>Add Next Page</span>
          </button>
        )}

        {/* Quiet status toast */}
        {statusToast && (
          <div
            role="status"
            aria-live="polite"
            className="surface-pop pointer-events-none absolute top-3 left-1/2 z-30 max-w-[calc(100vw-32px)] -translate-x-1/2 rounded-full border px-3.5 py-1.5 text-center text-[12px] font-medium shadow-md"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            {statusToast}
          </div>
        )}
      </div>

      {/* Multi-Page Navigator & PDF Importer Drawer */}
      <PenPageDrawer
        open={pageDrawerOpen}
        pages={pagesState}
        activePageIndex={activePageIndex}
        pdfImporting={pdfImporting}
        pdfProgressLabel={pdfProgressLabel}
        onClose={() => setPageDrawerOpen(false)}
        onSelectPage={scrollToPage}
        onAddPage={handleAddBlankPage}
        onDuplicatePage={handleDuplicatePage}
        onDeletePage={handleDeletePage}
        onMovePage={handleMovePage}
        onToggleBookmark={handleTogglePageBookmark}
        onImportPdfFile={handleImportPdfFile}
      />

      {/* Visual Note Style Picker Modal */}
      {noteStyleModalOpen && (
        <PenNoteStyleModal
          open
          currentBg={pagesState[activePageIndex]?.bg ?? paperBg}
          currentCover={noteCover}
          currentOrientation={pageOrientation}
          currentPaperColor={pagesState[activePageIndex]?.paperColor ?? docPaperColor}
          currentInvertPdfDark={invertPdfDark}
          defaultScope={userPrefs.defaultNoteStyleScope}
          pageCount={pagesState.length}
          onUploadCover={onUploadAttachment ? handleUploadCustomCover : undefined}
          onCancel={() => setNoteStyleModalOpen(false)}
          onApply={handleApplyNoteStyle}
        />
      )}

      {/* Clear Active Page Confirmation Modal (no backdrop-blur for tablet speed) */}
      {clearPageConfirmOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setClearPageConfirmOpen(false);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setClearPageConfirmOpen(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={`Clear Page ${activePageIndex + 1}?`}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="surface-pop w-[340px] max-w-[calc(100vw-24px)] rounded-2xl border p-4 shadow-2xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <h2 className="text-[16px] font-semibold">
              Clear Page {activePageIndex + 1}?
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
              This removes all strokes, text, and images on this page. You can still Undo right after.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setClearPageConfirmOpen(false)}
                className="ui-press min-h-[44px] rounded-xl border px-4 text-[13px] font-medium hover:bg-[var(--surface-hover)]"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-chrome)",
                  color: "var(--text-primary)",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmClearActivePage}
                className="ui-press min-h-[44px] rounded-xl px-4 text-[13px] font-semibold"
                style={{
                  backgroundColor: "var(--danger)",
                  color: "#ffffff",
                }}
              >
                Clear Page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Export Format Picker Modal */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setExportModalOpen(false);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setExportModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Export note format"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="surface-pop w-[340px] max-w-[calc(100vw-24px)] rounded-3xl border p-4 shadow-2xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[16px] font-semibold">Export note</h2>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                aria-label="Close export modal"
                className="flex h-11 w-11 items-center justify-center rounded-full border hover:bg-[var(--surface-hover)]"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                <CloseGlyph size={14} />
              </button>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                disabled={exportingKind !== null}
                onClick={() => void handleExportPenNote("pdf")}
                className="ui-press flex min-h-[48px] w-full items-center justify-between rounded-2xl border px-3.5 text-left transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-chrome)",
                }}
              >
                <div>
                  <span className="block text-[13.5px] font-semibold">PDF Document (.pdf)</span>
                  <span className="block text-[11.5px] text-[var(--text-secondary)]">
                    All pages as printable vector/image document
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-[var(--accent)]">PDF</span>
              </button>
              <button
                type="button"
                disabled={exportingKind !== null}
                onClick={() => void handleExportPenNote("png")}
                className="ui-press flex min-h-[48px] w-full items-center justify-between rounded-2xl border px-3.5 text-left transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-chrome)",
                }}
              >
                <div>
                  <span className="block text-[13.5px] font-semibold">PNG Image (.png)</span>
                  <span className="block text-[11.5px] text-[var(--text-secondary)]">
                    Current page as high-resolution image
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-[var(--accent)]">PNG</span>
              </button>
              <button
                type="button"
                disabled={exportingKind !== null}
                onClick={() => void handleExportPenNote("md")}
                className="ui-press flex min-h-[48px] w-full items-center justify-between rounded-2xl border px-3.5 text-left transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-chrome)",
                }}
              >
                <div>
                  <span className="block text-[13.5px] font-semibold">Markdown (.md)</span>
                  <span className="block text-[11.5px] text-[var(--text-secondary)]">
                    Title and recognized OCR handwriting text
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-[var(--accent)]">MD</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stickers Drawer */}
      {stickersModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(10, 12, 16, 0.56)" }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setStickersModalOpen(false);
          }}
        >
          <div
            ref={stickersModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="stickers-modal-title"
            className="max-h-[82dvh] w-full max-w-md overflow-y-auto rounded-2xl border p-4 shadow-2xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 id="stickers-modal-title" className="text-[15.5px] font-bold">
                Stickers
              </h2>
              <button
                type="button"
                onClick={() => setStickersModalOpen(false)}
                aria-label="Close stickers"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
              >
                <CloseGlyph size={16} />
              </button>
            </div>
            <p className="mb-3 text-xs text-[var(--text-secondary)]">
              Tap a sticker to stamp it onto the current page. Use Lasso then Sticker to save your own drawings.
            </p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {[...savedStickers, ...BUILT_IN_STICKERS].map((stk) => {
                const paths = stk.strokes.map((st, sIdx) => {
                  const d = st.p
                    .map(([x, y], pIdx) => `${pIdx === 0 ? "M" : "L"}${x} ${y}`)
                    .join(" ");
                  const color = isHexColor(st.c)
                    ? st.c
                    : (SKETCH_COLORS.find((c) => c.id === st.c)?.fallback ?? "#1c1b1a");
                  return (
                    <path
                      key={sIdx}
                      d={st.p.length === 1 ? `${d} l0.1 0.1` : d}
                      fill="none"
                      stroke={color}
                      strokeWidth={Math.max(2, st.s)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={st.t === "hl" ? 0.35 : 0.95}
                    />
                  );
                });
                return (
                  <div
                    key={stk.id}
                    className="flex flex-col rounded-xl border p-2"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <button
                      type="button"
                      disabled={readOnlyMode}
                      onClick={() => {
                        setStickersModalOpen(false);
                        stampNormalizedStrokesOnActivePage(
                          stk.strokes,
                          stk.width,
                          stk.height,
                          `Added ${stk.name}`
                        );
                      }}
                      className="flex min-h-[72px] w-full flex-col items-center justify-center rounded-lg disabled:opacity-50"
                    >
                      <div
                        className="flex h-16 w-full items-center justify-center rounded-md p-1.5"
                        style={{
                          backgroundImage:
                            "linear-gradient(45deg, rgba(160,160,168,0.22) 25%, transparent 25%), linear-gradient(-45deg, rgba(160,160,168,0.22) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(160,160,168,0.22) 75%), linear-gradient(-45deg, transparent 75%, rgba(160,160,168,0.22) 75%)",
                          backgroundSize: "12px 12px",
                          backgroundPosition: "0 0, 0 6px, 6px -6px, -6px 0",
                          backgroundColor: "#f3f1ed",
                        }}
                      >
                        <svg
                          viewBox={`-6 -6 ${stk.width + 12} ${stk.height + 12}`}
                          className="h-full w-full"
                          aria-hidden="true"
                        >
                          {paths}
                        </svg>
                      </div>
                    </button>
                    <div className="mt-1 flex items-center justify-between gap-1">
                      <span className="min-w-0 flex-1 truncate px-0.5 text-[11.5px] font-medium">
                        {stk.name}
                      </span>
                      {!stk.builtIn && (
                        <button
                          type="button"
                          onClick={() => setSavedStickers(deleteCustomSticker(stk.id))}
                          aria-label={`Delete sticker ${stk.name}`}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--danger)] hover:bg-[var(--surface-hover)]"
                        >
                          <TrashGlyph size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Floating Reference Overlay (note / image / PDF) */}
      <FloatingReferenceWindow
        open={floatingRefOpen}
        allNotes={allNotes}
        currentNoteId={note.id}
        onClose={() => setFloatingRefOpen(false)}
      />

      {/* Bottom-Docked Keyboard Text Formatting Bar (sits above soft keyboard, never over text) */}
      {editingText && (
        <div
          role="toolbar"
          aria-label="Text formatting toolbar"
          data-testid="pen-text-formatting-bar"
          data-placement="bottom"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.preventDefault()}
          className="surface-pop no-scrollbar fixed left-1/2 z-50 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-xl border px-2 py-1.5 shadow-2xl"
          style={{
            bottom: `${keyboardInset + 10}px`,
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-control)",
          }}
        >
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              aria-label="Decrease font size"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                updateEditingTextItem((prev) => {
                  const next = Math.max(14, (prev.fontSize ?? 22) - 2);
                  saveMobilePrefs({ textFontSize: next });
                  return { ...prev, fontSize: next };
                })
              }
              className="flex h-11 w-11 items-center justify-center rounded text-[15px] font-semibold hover:bg-[var(--surface-hover)]"
            >
              -
            </button>
            <span className="min-w-[24px] text-center text-[11.5px] font-semibold tabular-nums text-[var(--text-primary)]">
              {editingText.item.fontSize ?? 22}
            </span>
            <button
              type="button"
              aria-label="Increase font size"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                updateEditingTextItem((prev) => {
                  const next = Math.min(56, (prev.fontSize ?? 22) + 2);
                  saveMobilePrefs({ textFontSize: next });
                  return { ...prev, fontSize: next };
                })
              }
              className="flex h-11 w-11 items-center justify-center rounded text-[15px] font-semibold hover:bg-[var(--surface-hover)]"
            >
              +
            </button>
          </div>

          <span
            aria-hidden="true"
            className="mx-0.5 h-5 w-px shrink-0"
            style={{ backgroundColor: "var(--border-subtle)" }}
          />

          <button
            type="button"
            aria-label="Text bold"
            aria-pressed={Boolean(editingText.item.bold)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              updateEditingTextItem((prev) => {
                const next = !prev.bold;
                saveMobilePrefs({ textBold: next });
                return { ...prev, bold: next };
              })
            }
            className="ui-press h-11 min-w-[44px] shrink-0 rounded px-1.5 text-[14px] font-bold hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editingText.item.bold
                ? "var(--surface-selected)"
                : "transparent",
              color: editingText.item.bold ? "var(--accent)" : "var(--text-primary)",
            }}
          >
            B
          </button>

          <button
            type="button"
            aria-label="Text italic"
            aria-pressed={Boolean(editingText.item.italic)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              updateEditingTextItem((prev) => {
                const next = !prev.italic;
                saveMobilePrefs({ textItalic: next });
                return { ...prev, italic: next };
              })
            }
            className="ui-press h-11 min-w-[44px] shrink-0 rounded px-1.5 font-serif text-[14px] italic hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editingText.item.italic
                ? "var(--surface-selected)"
                : "transparent",
              color: editingText.item.italic ? "var(--accent)" : "var(--text-primary)",
            }}
          >
            I
          </button>

          <button
            type="button"
            aria-label="Text underline"
            aria-pressed={Boolean(editingText.item.underline)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              updateEditingTextItem((prev) => {
                const next = !prev.underline;
                saveMobilePrefs({ textUnderline: next });
                return { ...prev, underline: next };
              })
            }
            className="ui-press h-11 min-w-[44px] shrink-0 rounded px-1.5 text-[13.5px] font-semibold underline hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editingText.item.underline
                ? "var(--surface-selected)"
                : "transparent",
              color: editingText.item.underline
                ? "var(--accent)"
                : "var(--text-primary)",
            }}
          >
            U
          </button>

          <button
            type="button"
            aria-label="Text highlight"
            aria-pressed={Boolean(editingText.item.highlight)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              updateEditingTextItem((prev) => ({
                ...prev,
                highlight: prev.highlight ? undefined : "rgba(250, 204, 21, 0.34)",
              }))
            }
            className="ui-press flex h-11 min-w-[44px] shrink-0 items-center justify-center rounded px-1 hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editingText.item.highlight
                ? "var(--surface-selected)"
                : "transparent",
              color: editingText.item.highlight
                ? "var(--accent)"
                : "var(--text-primary)",
            }}
          >
            <HighlightGlyph size={14} />
          </button>

          <button
            type="button"
            aria-label="Cycle text alignment"
            title={`Align: ${editingText.item.align ?? "left"}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              updateEditingTextItem((prev) => {
                const next =
                  prev.align === "center"
                    ? "right"
                    : prev.align === "right"
                      ? "left"
                      : "center";
                saveMobilePrefs({ textAlign: next });
                return { ...prev, align: next === "left" ? undefined : next };
              })
            }
            className="ui-press h-11 min-w-[44px] shrink-0 rounded border px-1.5 text-[12px] font-semibold uppercase hover:bg-[var(--surface-hover)]"
            style={{
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            {(editingText.item.align ?? "left")[0].toUpperCase()}
          </button>

          <span
            aria-hidden="true"
            className="mx-0.5 h-5 w-px shrink-0"
            style={{ backgroundColor: "var(--border-subtle)" }}
          />

          <button
            type="button"
            aria-label="Toggle bullet prefix"
            title="Bullet item"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleInsertLinePrefixInText("• ")}
            className="ui-press h-11 min-w-[44px] shrink-0 rounded px-1 text-[15px] font-semibold hover:bg-[var(--surface-hover)]"
          >
            •
          </button>
          <button
            type="button"
            aria-label="Toggle checklist prefix"
            title="Checklist item"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleInsertLinePrefixInText("☐ ")}
            className="ui-press h-11 min-w-[44px] shrink-0 rounded px-1 text-[15px] hover:bg-[var(--surface-hover)]"
          >
            ☐
          </button>

          <span
            aria-hidden="true"
            className="mx-0.5 h-5 w-px shrink-0"
            style={{ backgroundColor: "var(--border-subtle)" }}
          />

          <div className="flex shrink-0 items-center gap-1">
            {penQuickColors.map((qc, idx) => {
              const active = (editingText.item.color ?? "ink") === qc;
              return (
                <button
                  key={`txt-col-${idx}`}
                  type="button"
                  aria-label={`${getSimpleColorName(qc)} text color`}
                  title={getSimpleColorName(qc)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    saveMobilePrefs({ textColor: qc });
                    updateEditingTextItem((prev) => ({ ...prev, color: qc }));
                  }}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border"
                  style={{
                    borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                    boxShadow: active ? "0 0 0 1.5px var(--accent)" : undefined,
                  }}
                >
                  <span
                    className="h-4 w-4 rounded-full border border-black/20"
                    style={{ backgroundColor: getBrushColorCss(qc) }}
                  />
                </button>
              );
            })}
          </div>

          <span
            aria-hidden="true"
            className="mx-0.5 h-5 w-px shrink-0"
            style={{ backgroundColor: "var(--border-subtle)" }}
          />

          <button
            type="button"
            aria-label="Delete text block"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleDeleteEditingText}
            className="ui-press flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-[var(--danger-hover-bg)]"
            style={{ color: "var(--danger)" }}
          >
            <TrashGlyph size={15} />
          </button>

          <button
            type="button"
            aria-label="Done editing text"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => commitEditingText({ keepTool: true })}
            className="ui-press h-11 shrink-0 rounded-md px-3.5 text-[13px] font-semibold"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}
