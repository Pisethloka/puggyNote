"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SKETCH_COLORS,
  SKETCH_MAX_HEIGHT,
  SKETCH_MIN_HEIGHT,
  hitTestStroke,
  parseSketchPayload,
  renderStrokeToCanvas,
  serializeSketchPayload,
  type SketchColorId,
  type SketchPaperBg,
  type SketchStroke,
  type SketchTool,
} from "@/lib/sketch";
import { StylusPenGlyph, TrashGlyph } from "@/components/icons/UiGlyphs";

interface SketchCanvasProps {
  rawPayload: string;
  selected: boolean;
  onChangePayload: (nextJson: string) => void;
  onDeleteBlock: () => void;
}

const PEN_WIDTHS = [
  { id: "thin", label: "Fine", size: 2 },
  { id: "med", label: "Med", size: 3.5 },
  { id: "bold", label: "Bold", size: 6 },
];

export function SketchCanvas({
  rawPayload,
  selected,
  onChangePayload,
  onDeleteBlock,
}: SketchCanvasProps) {
  const initialDoc = useMemo(() => parseSketchPayload(rawPayload), [rawPayload]);

  const [tool, setTool] = useState<SketchTool>("pen");
  const [color, setColor] = useState<SketchColorId>("ink");
  const [penSize, setPenSize] = useState<number>(3.5);
  const [paperBg, setPaperBg] = useState<SketchPaperBg>(initialDoc.bg);
  const [height, setHeight] = useState<number>(initialDoc.h);
  const [penOnly, setPenOnly] = useState<boolean>(false);
  const [stylusDetected, setStylusDetected] = useState<boolean>(false);
  const [undoCount, setUndoCount] = useState<number>(0);
  const [redoCount, setRedoCount] = useState<number>(0);

  const stageRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);

  const strokesRef = useRef<SketchStroke[]>(initialDoc.strokes);
  const undoStackRef = useRef<SketchStroke[][]>([]);
  const redoStackRef = useRef<SketchStroke[][]>([]);
  const activeStrokeRef = useRef<SketchStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const erasingPointerRef = useRef<boolean>(false);
  const erasedDirtyRef = useRef<boolean>(false);
  const rafDrawRef = useRef<number>(0);
  const lastCommittedJsonRef = useRef<string>(rawPayload);
  const paletteCacheRef = useRef<Record<SketchColorId, string>>({
    ink: "#1c1b1a",
    burgundy: "#9b3347",
    blue: "#2f6b9e",
    green: "#2f7a53",
    amber: "#b26a1b",
    plum: "#6e4d94",
  });

  const refreshPalette = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    const styles = getComputedStyle(el);
    const next: Record<SketchColorId, string> = {
      ink: styles.getPropertyValue("--text-primary").trim() || "#1c1b1a",
      burgundy: styles.getPropertyValue("--ink-burgundy").trim() || "#9b3347",
      blue: styles.getPropertyValue("--ink-blue").trim() || "#2f6b9e",
      green: styles.getPropertyValue("--ink-green").trim() || "#2f7a53",
      amber: styles.getPropertyValue("--ink-amber").trim() || "#b26a1b",
      plum: styles.getPropertyValue("--ink-plum").trim() || "#6e4d94",
    };
    paletteCacheRef.current = next;
  }, []);

  const drawBackground = useCallback(
    (ctx: CanvasRenderingContext2D, width: number, cssHeight: number, bg: SketchPaperBg) => {
      if (bg === "plain") return;
      const el = stageRef.current;
      const borderColor = el
        ? getComputedStyle(el).getPropertyValue("--border-subtle").trim()
        : "";
      ctx.save();
      ctx.strokeStyle = borderColor || "rgba(128, 128, 128, 0.22)";
      ctx.globalAlpha = bg === "ruled" ? 0.55 : 0.42;
      ctx.lineWidth = 1;
      const step = 28;
      ctx.beginPath();
      for (let y = step; y < cssHeight; y += step) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
      }
      if (bg === "grid") {
        for (let x = step; x < width; x += step) {
          ctx.moveTo(x + 0.5, 0);
          ctx.lineTo(x + 0.5, cssHeight);
        }
      }
      ctx.stroke();
      ctx.restore();
    },
    []
  );

  const redrawCommittedLayer = useCallback(
    (nextBg: SketchPaperBg = paperBg, nextHeight: number = height) => {
      const canvas = baseCanvasRef.current;
      const stage = stageRef.current;
      if (!canvas || !stage) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const cssW = Math.max(240, stage.clientWidth);
      const cssH = nextHeight;

      if (
        canvas.width !== Math.round(cssW * dpr) ||
        canvas.height !== Math.round(cssH * dpr)
      ) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      const liveCanvas = liveCanvasRef.current;
      if (
        liveCanvas &&
        (liveCanvas.width !== canvas.width || liveCanvas.height !== canvas.height)
      ) {
        liveCanvas.width = canvas.width;
        liveCanvas.height = canvas.height;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      refreshPalette();
      drawBackground(ctx, cssW, cssH, nextBg);
      for (const stroke of strokesRef.current) {
        renderStrokeToCanvas(ctx, stroke, paletteCacheRef.current[stroke.c]);
      }
    },
    [drawBackground, height, paperBg, refreshPalette]
  );

  const redrawLiveLayer = useCallback(() => {
    const live = liveCanvasRef.current;
    const stage = stageRef.current;
    if (!live || !stage) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const ctx = live.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stage.clientWidth, height);
    const active = activeStrokeRef.current;
    if (active) {
      renderStrokeToCanvas(ctx, active, paletteCacheRef.current[active.c]);
    }
  }, [height]);

  const commitDocument = useCallback(
    (nextBg: SketchPaperBg = paperBg, nextHeight: number = height) => {
      const serialized = serializeSketchPayload({
        v: 1,
        h: nextHeight,
        bg: nextBg,
        strokes: strokesRef.current,
      });
      if (serialized !== lastCommittedJsonRef.current) {
        lastCommittedJsonRef.current = serialized;
        onChangePayload(serialized);
      }
    },
    [height, onChangePayload, paperBg]
  );

  // Sync external updates (undo at document level, note switch, revision restore)
  useEffect(() => {
    if (rawPayload === lastCommittedJsonRef.current) return;
    lastCommittedJsonRef.current = rawPayload;
    const parsed = parseSketchPayload(rawPayload);
    strokesRef.current = parsed.strokes;
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoCount(0);
    setRedoCount(0);
    setPaperBg(parsed.bg);
    setHeight(parsed.h);
    requestAnimationFrame(() => redrawCommittedLayer(parsed.bg, parsed.h));
  }, [rawPayload, redrawCommittedLayer]);

  // Initial draw + resize + theme change redraw
  useEffect(() => {
    redrawCommittedLayer();
    const stage = stageRef.current;
    let ro: ResizeObserver | null = null;
    if (stage && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => redrawCommittedLayer());
      ro.observe(stage);
    }
    const mo = new MutationObserver(() => redrawCommittedLayer());
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => {
      ro?.disconnect();
      mo.disconnect();
      if (rafDrawRef.current !== 0) {
        cancelAnimationFrame(rafDrawRef.current);
      }
    };
  }, [redrawCommittedLayer]);

  const pushUndoSnapshot = () => {
    undoStackRef.current = [
      ...undoStackRef.current.slice(-29),
      strokesRef.current.map((s) => ({ ...s, p: [...s.p] })),
    ];
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
  };

  const handleUndo = () => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    redoStackRef.current.push(
      strokesRef.current.map((s) => ({ ...s, p: [...s.p] }))
    );
    strokesRef.current = prev;
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    redrawCommittedLayer();
    commitDocument();
  };

  const handleRedo = () => {
    const next = redoStackRef.current.pop();
    if (!next) return;
    undoStackRef.current.push(
      strokesRef.current.map((s) => ({ ...s, p: [...s.p] }))
    );
    strokesRef.current = next;
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
    redrawCommittedLayer();
    commitDocument();
  };

  const handleClear = () => {
    if (strokesRef.current.length === 0) return;
    pushUndoSnapshot();
    strokesRef.current = [];
    redrawCommittedLayer();
    commitDocument();
  };

  const handleStepHeight = (delta: number) => {
    const nextH = Math.min(
      SKETCH_MAX_HEIGHT,
      Math.max(SKETCH_MIN_HEIGHT, height + delta)
    );
    if (nextH === height) return;
    setHeight(nextH);
    requestAnimationFrame(() => redrawCommittedLayer(paperBg, nextH));
    commitDocument(paperBg, nextH);
  };

  const cyclePaperBg = () => {
    const order: SketchPaperBg[] = ["plain", "ruled", "grid"];
    const nextBg = order[(order.indexOf(paperBg) + 1) % order.length];
    setPaperBg(nextBg);
    requestAnimationFrame(() => redrawCommittedLayer(nextBg, height));
    commitDocument(nextBg, height);
  };

  const extractCanvasPoint = (
    e: PointerEvent | React.PointerEvent<HTMLCanvasElement>
  ): [number, number, number] => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return [0, 0, 0.5];
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    // Huawei M-Pencil & some Android WebViews report pressure=0 for mouse or initial contact
    const p = e.pressure > 0 ? Math.min(1, Math.max(0.1, e.pressure)) : 0.5;
    return [x, y, p];
  };

  const eraseAtPoint = (x: number, y: number) => {
    const before = strokesRef.current.length;
    if (before === 0) return;
    const next = strokesRef.current.filter((s) => !hitTestStroke(x, y, s, 14));
    if (next.length !== before) {
      if (!erasedDirtyRef.current) {
        pushUndoSnapshot();
        erasedDirtyRef.current = true;
      }
      strokesRef.current = next;
      redrawCommittedLayer();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const isPen = e.pointerType === "pen";
    const isHardwareEraser =
      (e.pointerType as string) === "eraser" || (isPen && (e.buttons & 32) !== 0);

    // Auto-enable palm rejection as soon as an active stylus touches the canvas
    if (isPen && !stylusDetected) {
      setStylusDetected(true);
      setPenOnly(true);
    }

    // Palm rejection: let fingers scroll naturally when Pen Only mode is on
    if (penOnly && e.pointerType === "touch") {
      return;
    }

    // Secondary clicks ignored except stylus barrel eraser
    if (e.button !== 0 && !isHardwareEraser && !isPen) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or WebView pointers without an active native capture ID still track via activePointerIdRef.
    }
    activePointerIdRef.current = e.pointerId;
    refreshPalette();

    const [x, y, p] = extractCanvasPoint(e);
    if (tool === "eraser" || isHardwareEraser) {
      erasingPointerRef.current = true;
      erasedDirtyRef.current = false;
      eraseAtPoint(x, y);
      return;
    }

    erasingPointerRef.current = false;
    activeStrokeRef.current = {
      t: tool === "hl" ? "hl" : "pen",
      c: color,
      s: tool === "hl" ? 16 : penSize,
      p: [[x, y, p]],
    };
    redrawLiveLayer();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();

    const nativeEvent = e.nativeEvent;
    const samples: PointerEvent[] =
      typeof nativeEvent.getCoalescedEvents === "function"
        ? nativeEvent.getCoalescedEvents()
        : [nativeEvent];
    const events = samples.length > 0 ? samples : [nativeEvent];

    if (erasingPointerRef.current) {
      for (const sample of events) {
        const [x, y] = extractCanvasPoint(sample);
        eraseAtPoint(x, y);
      }
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;

    for (const sample of events) {
      const [x, y, p] = extractCanvasPoint(sample);
      const last = active.p[active.p.length - 1];
      const dx = x - last[0];
      const dy = y - last[1];
      if (dx * dx + dy * dy >= 1.2) {
        active.p.push([x, y, p]);
      }
    }

    if (rafDrawRef.current === 0) {
      rafDrawRef.current = requestAnimationFrame(() => {
        rafDrawRef.current = 0;
        redrawLiveLayer();
      });
    }
  };

  const finishPointerStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors when capture was never established.
    }

    if (erasingPointerRef.current) {
      erasingPointerRef.current = false;
      if (erasedDirtyRef.current) {
        erasedDirtyRef.current = false;
        commitDocument();
      }
      return;
    }

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (rafDrawRef.current !== 0) {
      cancelAnimationFrame(rafDrawRef.current);
      rafDrawRef.current = 0;
    }
    redrawLiveLayer();

    if (finished && finished.p.length > 0) {
      pushUndoSnapshot();
      strokesRef.current = [...strokesRef.current, finished];
      redrawCommittedLayer();
      commitDocument();
    }
  };

  return (
    <div
      contentEditable={false}
      data-sketch-block="true"
      className="my-3 overflow-hidden rounded-lg border"
      style={{
        borderColor: selected ? "var(--accent)" : "var(--border-subtle)",
        backgroundColor: "var(--bg-canvas)",
      }}
    >
      {/* Stylus / Sketch Toolbar (touch-friendly, palm-safe) */}
      <div
        className="no-print flex flex-wrap items-center gap-1 border-b px-2 py-1.5"
        style={{
          backgroundColor: "var(--bg-chrome)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <span className="mr-1 inline-flex items-center gap-1 px-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
          <StylusPenGlyph size={13} className="text-[var(--accent)]" />
          <span className="hidden sm:inline">Sketch</span>
        </span>

        {(
          [
            { id: "pen", label: "Pen" },
            { id: "hl", label: "Highlight" },
            { id: "eraser", label: "Eraser" },
          ] as const
        ).map((item) => {
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setTool(item.id)}
              className="ui-press min-h-[34px] rounded px-2 text-[12px] font-medium hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: active
                  ? "var(--surface-selected)"
                  : "transparent",
                color: active ? "var(--accent)" : "var(--text-primary)",
              }}
            >
              {item.label}
            </button>
          );
        })}

        <span
          aria-hidden="true"
          className="mx-0.5 h-4 w-px shrink-0"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />

        <div className="flex items-center gap-0.5" role="group" aria-label="Ink colors">
          {SKETCH_COLORS.map((swatch) => {
            const active = color === swatch.id && tool !== "eraser";
            return (
              <button
                key={swatch.id}
                type="button"
                aria-label={`Ink ${swatch.label}`}
                title={swatch.label}
                aria-pressed={active}
                onClick={() => {
                  setColor(swatch.id);
                  if (tool === "eraser") setTool("pen");
                }}
                className="flex h-8 w-8 items-center justify-center rounded hover:bg-[var(--surface-hover)]"
                style={{
                  boxShadow: active ? "inset 0 0 0 1.5px var(--accent)" : undefined,
                }}
              >
                <span
                  aria-hidden="true"
                  className="h-3.5 w-3.5 rounded-[3px] border"
                  style={{
                    backgroundColor: `var(${swatch.cssVar})`,
                    borderColor: "var(--border-subtle)",
                  }}
                />
              </button>
            );
          })}
        </div>

        {tool === "pen" && (
          <>
            <span
              aria-hidden="true"
              className="mx-0.5 h-4 w-px shrink-0"
              style={{ backgroundColor: "var(--border-subtle)" }}
            />
            {PEN_WIDTHS.map((w) => {
              const active = Math.abs(penSize - w.size) < 0.1;
              return (
                <button
                  key={w.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPenSize(w.size)}
                  className="min-h-[32px] rounded px-1.5 text-[11.5px] font-medium hover:bg-[var(--surface-hover)]"
                  style={{
                    backgroundColor: active
                      ? "var(--surface-selected)"
                      : "transparent",
                    color: active ? "var(--accent)" : "var(--text-secondary)",
                  }}
                >
                  {w.label}
                </button>
              );
            })}
          </>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-1">
          <button
            type="button"
            aria-pressed={penOnly}
            onClick={() => setPenOnly((v) => !v)}
            title={
              penOnly
                ? "Palm rejection on: stylus draws, fingers scroll"
                : "Allow mouse, finger, and stylus drawing"
            }
            className="min-h-[32px] rounded border px-2 text-[11.5px] font-medium hover:bg-[var(--surface-hover)]"
            style={{
              borderColor: penOnly ? "var(--accent)" : "var(--border-subtle)",
              backgroundColor: penOnly ? "var(--surface-selected)" : "transparent",
              color: penOnly ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            {penOnly ? "Pen Only" : "Touch + Pen"}
          </button>

          <button
            type="button"
            onClick={cyclePaperBg}
            title="Switch canvas background (Blank, Ruled, Grid)"
            className="min-h-[32px] rounded border px-2 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {paperBg === "plain" ? "Blank" : paperBg === "ruled" ? "Ruled" : "Grid"}
          </button>

          <button
            type="button"
            disabled={undoCount === 0}
            onClick={handleUndo}
            aria-label="Undo stroke"
            className="min-h-[32px] rounded px-2 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
          >
            Undo
          </button>
          <button
            type="button"
            disabled={redoCount === 0}
            onClick={handleRedo}
            aria-label="Redo stroke"
            className="min-h-[32px] rounded px-2 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
          >
            Redo
          </button>

          <button
            type="button"
            onClick={() => handleStepHeight(-80)}
            disabled={height <= SKETCH_MIN_HEIGHT}
            aria-label="Shorter canvas"
            title="Reduce canvas height"
            className="min-h-[32px] min-w-[28px] rounded px-1.5 text-[12px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
          >
            -H
          </button>
          <button
            type="button"
            onClick={() => handleStepHeight(80)}
            disabled={height >= SKETCH_MAX_HEIGHT}
            aria-label="Taller canvas"
            title="Increase canvas height"
            className="min-h-[32px] min-w-[28px] rounded px-1.5 text-[12px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
          >
            +H
          </button>

          <button
            type="button"
            onClick={handleClear}
            className="min-h-[32px] rounded px-2 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            Clear
          </button>

          <button
            type="button"
            onClick={onDeleteBlock}
            aria-label="Delete sketch block"
            title="Delete sketch block"
            className="flex h-8 w-8 items-center justify-center rounded hover:bg-[var(--danger-hover-bg)]"
            style={{ color: "var(--danger)" }}
          >
            <TrashGlyph size={14} />
          </button>
        </div>
      </div>

      {/* Dual-layer high-DPI pen surface */}
      <div
        ref={stageRef}
        className="relative w-full select-none overflow-hidden"
        style={{ height: `${height}px` }}
      >
        <canvas
          ref={baseCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
        <canvas
          ref={liveCanvasRef}
          role="img"
          aria-label="Handwritten sketch canvas"
          data-pen-only={penOnly ? "true" : "false"}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointerStroke}
          onPointerCancel={finishPointerStroke}
          className="relative z-10 block h-full w-full cursor-crosshair"
          style={{
            touchAction: penOnly ? "pan-y" : "none",
          }}
        />
      </div>
    </div>
  );
}
