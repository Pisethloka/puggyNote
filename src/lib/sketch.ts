export type SketchColorId =
  | "ink"
  | "burgundy"
  | "blue"
  | "green"
  | "amber"
  | "plum";

export type SketchTool = "pen" | "hl" | "eraser";
export type SketchPaperBg = "plain" | "ruled" | "grid";

export interface SketchStroke {
  /** 'pen' = opaque ink, 'hl' = translucent highlighter */
  t: "pen" | "hl";
  c: SketchColorId;
  /** base stroke width in logical px */
  s: number;
  /** points: [x, y, pressure] */
  p: Array<[number, number, number]>;
}

export interface SketchDocument {
  v: 1;
  h: number;
  bg: SketchPaperBg;
  strokes: SketchStroke[];
}

export const SKETCH_COLORS: Array<{
  id: SketchColorId;
  label: string;
  cssVar: string;
  fallback: string;
}> = [
  { id: "ink", label: "Ink", cssVar: "--text-primary", fallback: "#1c1b1a" },
  {
    id: "burgundy",
    label: "Burgundy",
    cssVar: "--ink-burgundy",
    fallback: "#9b3347",
  },
  { id: "blue", label: "Blue", cssVar: "--ink-blue", fallback: "#2f6b9e" },
  { id: "green", label: "Green", cssVar: "--ink-green", fallback: "#2f7a53" },
  { id: "amber", label: "Amber", cssVar: "--ink-amber", fallback: "#b26a1b" },
  { id: "plum", label: "Plum", cssVar: "--ink-plum", fallback: "#6e4d94" },
];

export const SKETCH_MIN_HEIGHT = 240;
export const SKETCH_MAX_HEIGHT = 720;
export const SKETCH_DEFAULT_HEIGHT = 340;

const VALID_COLORS = new Set<SketchColorId>(SKETCH_COLORS.map((c) => c.id));

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function clampHeight(h: unknown): number {
  const num = Number(h);
  if (!Number.isFinite(num)) return SKETCH_DEFAULT_HEIGHT;
  return Math.min(SKETCH_MAX_HEIGHT, Math.max(SKETCH_MIN_HEIGHT, Math.round(num)));
}

export function createEmptySketchDocument(): SketchDocument {
  return {
    v: 1,
    h: SKETCH_DEFAULT_HEIGHT,
    bg: "plain",
    strokes: [],
  };
}

export function parseSketchPayload(raw: string): SketchDocument {
  const fallback = createEmptySketchDocument();
  if (!raw || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<SketchDocument>;
    const bg: SketchPaperBg =
      parsed.bg === "ruled" || parsed.bg === "grid" ? parsed.bg : "plain";
    const h = clampHeight(parsed.h);
    const rawStrokes = Array.isArray(parsed.strokes) ? parsed.strokes : [];
    const strokes: SketchStroke[] = [];
    for (const st of rawStrokes) {
      if (!st || !Array.isArray(st.p) || st.p.length === 0) continue;
      const t: "pen" | "hl" = st.t === "hl" ? "hl" : "pen";
      const c: SketchColorId = VALID_COLORS.has(st.c as SketchColorId)
        ? (st.c as SketchColorId)
        : "ink";
      const s = Number.isFinite(Number(st.s))
        ? Math.min(28, Math.max(1, round1(Number(st.s))))
        : t === "hl"
          ? 14
          : 2.5;
      const points: Array<[number, number, number]> = [];
      for (const pt of st.p) {
        if (!Array.isArray(pt) || pt.length < 2) continue;
        const x = Number(pt[0]);
        const y = Number(pt[1]);
        const pRaw = pt.length >= 3 ? Number(pt[2]) : 0.5;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const p =
          Number.isFinite(pRaw) && pRaw > 0
            ? Math.min(1, Math.max(0.1, round1(pRaw)))
            : 0.5;
        points.push([round1(x), round1(y), p]);
      }
      if (points.length > 0) {
        strokes.push({ t, c, s, p: points });
      }
    }
    return { v: 1, h, bg, strokes };
  } catch {
    return fallback;
  }
}

export function serializeSketchPayload(doc: SketchDocument): string {
  const clean: SketchDocument = {
    v: 1,
    h: clampHeight(doc.h),
    bg: doc.bg === "ruled" || doc.bg === "grid" ? doc.bg : "plain",
    strokes: doc.strokes.map((st) => ({
      t: st.t === "hl" ? "hl" : "pen",
      c: VALID_COLORS.has(st.c) ? st.c : "ink",
      s: Math.min(28, Math.max(1, round1(st.s))),
      p: st.p.map(([x, y, p]) => [
        round1(x),
        round1(y),
        Math.min(1, Math.max(0.1, round1(p > 0 ? p : 0.5))),
      ]),
    })),
  };
  return JSON.stringify(clean);
}

export function hitTestStroke(
  px: number,
  py: number,
  stroke: SketchStroke,
  eraserRadius = 12
): boolean {
  const threshold = eraserRadius + (stroke.t === "hl" ? stroke.s * 0.45 : stroke.s * 0.5);
  const thresholdSq = threshold * threshold;
  const pts = stroke.p;
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    const dx = px - pts[0][0];
    const dy = py - pts[0][1];
    return dx * dx + dy * dy <= thresholdSq;
  }
  for (let i = 1; i < pts.length; i += 1) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0.0001) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    }
    const cx = ax + dx * t;
    const cy = ay + dy * t;
    const distSq = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (distSq <= thresholdSq) {
      return true;
    }
  }
  return false;
}

export function renderStrokeToCanvas(
  ctx: CanvasRenderingContext2D,
  stroke: SketchStroke,
  resolvedColor: string
): void {
  const pts = stroke.p;
  if (pts.length === 0) return;

  ctx.save();
  ctx.strokeStyle = resolvedColor;
  ctx.fillStyle = resolvedColor;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = stroke.t === "hl" ? 0.32 : 1;

  if (pts.length === 1) {
    const [x, y, pr] = pts[0];
    const radius = Math.max(
      0.8,
      (stroke.s * (stroke.t === "hl" ? 1 : 0.65 + pr * 0.65)) / 2
    );
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (stroke.t === "hl") {
    ctx.lineWidth = stroke.s;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const midX = (prev[0] + cur[0]) / 2;
      const midY = (prev[1] + cur[1]) / 2;
      ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Smooth variable-pressure pen segments using quadratic midpoints
  let prevMidX = pts[0][0];
  let prevMidY = pts[0][1];
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const midX = (prev[0] + cur[0]) / 2;
    const midY = (prev[1] + cur[1]) / 2;
    const pressure = cur[2] > 0 ? cur[2] : 0.5;
    ctx.lineWidth = Math.max(0.9, stroke.s * (0.55 + pressure * 0.85));
    ctx.beginPath();
    ctx.moveTo(prevMidX, prevMidY);
    ctx.quadraticCurveTo(prev[0], prev[1], midX, midY);
    ctx.stroke();
    prevMidX = midX;
    prevMidY = midY;
  }
  const tail = pts[pts.length - 1];
  ctx.lineWidth = Math.max(0.9, stroke.s * (0.55 + (tail[2] > 0 ? tail[2] : 0.5) * 0.85));
  ctx.beginPath();
  ctx.moveTo(prevMidX, prevMidY);
  ctx.lineTo(tail[0], tail[1]);
  ctx.stroke();
  ctx.restore();
}
