import {
  normalizeStrokesToOrigin,
  type SketchStroke,
} from "@/lib/sketch";

export interface SavedSticker {
  id: string;
  name: string;
  width: number;
  height: number;
  strokes: SketchStroke[];
  builtIn?: boolean;
  createdAt: string;
}

export interface SaveStickerResult {
  stickers: SavedSticker[];
  saved: boolean;
}

export interface LassoClipboardData {
  width: number;
  height: number;
  strokes: SketchStroke[];
  copiedAt: number;
}

const STICKERS_STORAGE_KEY = "puggy-stickers-v1";
const LASSO_CLIPBOARD_KEY = "puggy-lasso-clipboard-v1";
const MAX_CUSTOM_STICKERS = 32;
const MAX_STROKE_DIMENSION = 4096;

type StrokeBrushStyle = NonNullable<SketchStroke["b"]>;
const VALID_STROKE_TOOLS = new Set<SketchStroke["t"]>(["pen", "hl"]);
const VALID_STROKE_BRUSHES = new Set<StrokeBrushStyle>([
  "ballpoint",
  "fountain",
  "pencil",
  "brush",
]);

let memoryClipboard: LassoClipboardData | null = null;

function isPositiveFinite(value: unknown, max = MAX_STROKE_DIMENSION): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= max;
}

function isValidPoint(pt: unknown): pt is [number, number, number] {
  return (
    Array.isArray(pt) &&
    pt.length >= 2 &&
    typeof pt[0] === "number" &&
    Number.isFinite(pt[0]) &&
    typeof pt[1] === "number" &&
    Number.isFinite(pt[1]) &&
    (pt[2] === undefined || (typeof pt[2] === "number" && Number.isFinite(pt[2])))
  );
}

function sanitizeStroke(raw: unknown): SketchStroke | null {
  if (!raw || typeof raw !== "object") return null;
  const st = raw as Partial<SketchStroke>;
  const tool: SketchStroke["t"] = VALID_STROKE_TOOLS.has(st.t as SketchStroke["t"])
    ? (st.t as SketchStroke["t"])
    : "pen";
  const brush: StrokeBrushStyle | undefined = VALID_STROKE_BRUSHES.has(
    st.b as StrokeBrushStyle
  )
    ? (st.b as StrokeBrushStyle)
    : undefined;
  if (typeof st.c !== "string" || !st.c.trim()) return null;
  if (!isPositiveFinite(st.s, 160)) return null;
  if (!Array.isArray(st.p) || st.p.length === 0) return null;
  const cleanPoints: [number, number, number][] = [];
  for (const pt of st.p) {
    if (!isValidPoint(pt)) return null;
    cleanPoints.push([pt[0], pt[1], typeof pt[2] === "number" ? pt[2] : 0.5]);
  }
  return {
    t: tool,
    ...(brush ? { b: brush } : {}),
    c: st.c,
    s: st.s,
    p: cleanPoints,
  };
}

function sanitizeStrokes(raw: unknown): SketchStroke[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const clean: SketchStroke[] = [];
  for (const item of raw) {
    const valid = sanitizeStroke(item);
    if (!valid) return null;
    clean.push(valid);
  }
  return clean;
}

function cloneStrokes(strokes: SketchStroke[]): SketchStroke[] {
  return strokes.map((st) => ({
    ...st,
    p: st.p.map(([x, y, pr]) => [x, y, pr] as [number, number, number]),
  }));
}

export const BUILT_IN_STICKERS: SavedSticker[] = [
  {
    id: "builtin-xy-axes",
    name: "X-Y Axes",
    width: 140,
    height: 140,
    builtIn: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    strokes: [
      { t: "pen", b: "ballpoint", c: "ink", s: 3, p: [[70, 128, 0.5], [70, 14, 0.5]] },
      { t: "pen", b: "ballpoint", c: "ink", s: 3, p: [[62, 24, 0.5], [70, 12, 0.5], [78, 24, 0.5]] },
      { t: "pen", b: "ballpoint", c: "ink", s: 3, p: [[12, 70, 0.5], [126, 70, 0.5]] },
      { t: "pen", b: "ballpoint", c: "ink", s: 3, p: [[116, 62, 0.5], [128, 70, 0.5], [116, 78, 0.5]] },
      { t: "pen", b: "ballpoint", c: "ink", s: 2, p: [[36, 65, 0.5], [36, 75, 0.5]] },
      { t: "pen", b: "ballpoint", c: "ink", s: 2, p: [[104, 65, 0.5], [104, 75, 0.5]] },
      { t: "pen", b: "ballpoint", c: "ink", s: 2, p: [[65, 36, 0.5], [75, 36, 0.5]] },
      { t: "pen", b: "ballpoint", c: "ink", s: 2, p: [[65, 104, 0.5], [75, 104, 0.5]] },
    ],
  },
  {
    id: "builtin-checkbox",
    name: "Check Box",
    width: 96,
    height: 96,
    builtIn: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    strokes: [
      {
        t: "pen",
        b: "ballpoint",
        c: "ink",
        s: 3.5,
        p: [
          [16, 16, 0.5],
          [80, 16, 0.5],
          [80, 80, 0.5],
          [16, 80, 0.5],
          [16, 16, 0.5],
        ],
      },
      {
        t: "pen",
        b: "ballpoint",
        c: "green",
        s: 4.5,
        p: [
          [28, 50, 0.5],
          [44, 66, 0.5],
          [72, 30, 0.5],
        ],
      },
    ],
  },
  {
    id: "builtin-star",
    name: "Star",
    width: 112,
    height: 112,
    builtIn: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    strokes: [
      {
        t: "pen",
        b: "ballpoint",
        c: "amber",
        s: 3.5,
        p: [
          [56, 10, 0.5],
          [69, 41, 0.5],
          [102, 44, 0.5],
          [77, 66, 0.5],
          [85, 99, 0.5],
          [56, 81, 0.5],
          [27, 99, 0.5],
          [35, 66, 0.5],
          [10, 44, 0.5],
          [43, 41, 0.5],
          [56, 10, 0.5],
        ],
      },
    ],
  },
  {
    id: "builtin-arrow",
    name: "Arrow",
    width: 140,
    height: 64,
    builtIn: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    strokes: [
      { t: "pen", b: "ballpoint", c: "burgundy", s: 4, p: [[12, 32, 0.5], [122, 32, 0.5]] },
      { t: "pen", b: "ballpoint", c: "burgundy", s: 4, p: [[98, 12, 0.5], [126, 32, 0.5], [98, 52, 0.5]] },
    ],
  },
];

export function loadSavedStickers(): SavedSticker[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STICKERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: SavedSticker[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const s = item as Partial<SavedSticker>;
      if (typeof s.id !== "string" || !s.id.trim()) continue;
      if (typeof s.name !== "string" || !s.name.trim()) continue;
      if (!isPositiveFinite(s.width) || !isPositiveFinite(s.height)) continue;
      const cleanStrokes = sanitizeStrokes(s.strokes);
      if (!cleanStrokes) continue;
      valid.push({
        id: s.id,
        name: s.name.slice(0, 28),
        width: Math.max(12, s.width),
        height: Math.max(12, s.height),
        strokes: cleanStrokes,
        builtIn: false,
        createdAt: typeof s.createdAt === "string" ? s.createdAt : new Date(0).toISOString(),
      });
      if (valid.length >= MAX_CUSTOM_STICKERS) break;
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveCustomSticker(
  name: string,
  strokes: SketchStroke[]
): SaveStickerResult {
  const existing = loadSavedStickers();
  const norm = normalizeStrokesToOrigin(cloneStrokes(strokes));
  if (norm.strokes.length === 0) return { stickers: existing, saved: false };
  const cleanName = name.trim().slice(0, 28) || "Sticker";
  const nextItem: SavedSticker = {
    id: `stk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    width: norm.width,
    height: norm.height,
    strokes: norm.strokes,
    builtIn: false,
    createdAt: new Date().toISOString(),
  };
  const next = [nextItem, ...existing].slice(0, MAX_CUSTOM_STICKERS);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STICKERS_STORAGE_KEY, JSON.stringify(next));
      return { stickers: next, saved: true };
    } catch {
      return { stickers: existing, saved: false };
    }
  }
  return { stickers: existing, saved: false };
}

export function deleteCustomSticker(id: string): SavedSticker[] {
  const existing = loadSavedStickers();
  const next = existing.filter((s) => s.id !== id);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STICKERS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return existing;
    }
  }
  return next;
}

export function saveLassoClipboard(strokes: SketchStroke[]): LassoClipboardData | null {
  const norm = normalizeStrokesToOrigin(cloneStrokes(strokes));
  if (norm.strokes.length === 0) return null;
  const payload: LassoClipboardData = {
    width: norm.width,
    height: norm.height,
    strokes: norm.strokes,
    copiedAt: Date.now(),
  };
  memoryClipboard = payload;
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem(LASSO_CLIPBOARD_KEY, JSON.stringify(payload));
    } catch {
      try {
        sessionStorage.removeItem(LASSO_CLIPBOARD_KEY);
      } catch {
        // Ignore storage removal errors
      }
    }
  }
  return payload;
}

export function loadLassoClipboard(): LassoClipboardData | null {
  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(LASSO_CLIPBOARD_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LassoClipboardData>;
        if (
          parsed &&
          isPositiveFinite(parsed.width) &&
          isPositiveFinite(parsed.height)
        ) {
          const cleanStrokes = sanitizeStrokes(parsed.strokes);
          const copiedAt =
            typeof parsed.copiedAt === "number" && Number.isFinite(parsed.copiedAt)
              ? parsed.copiedAt
              : 0;
          if (cleanStrokes && (!memoryClipboard || copiedAt >= memoryClipboard.copiedAt)) {
            const data: LassoClipboardData = {
              width: Math.max(12, parsed.width),
              height: Math.max(12, parsed.height),
              strokes: cleanStrokes,
              copiedAt: copiedAt || Date.now(),
            };
            memoryClipboard = data;
            return { ...data, strokes: cloneStrokes(data.strokes) };
          }
        }
      }
    } catch {
      // Fall back to in-memory clipboard
    }
  }
  return memoryClipboard
    ? { ...memoryClipboard, strokes: cloneStrokes(memoryClipboard.strokes) }
    : null;
}

export function clearLassoClipboard(): void {
  memoryClipboard = null;
  if (typeof window !== "undefined") {
    try {
      sessionStorage.removeItem(LASSO_CLIPBOARD_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}
