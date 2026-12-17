"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SKETCH_COLORS,
  SKETCH_INLINE_MAX_HEIGHT,
  SKETCH_MIN_HEIGHT,
  hitTestStroke,
  parseSketchPayload,
  renderStrokeToCanvas,
  resolveSketchColor,
  serializeSketchPayload,
  type SketchColorId,
  type SketchPaperBg,
  type SketchStroke,
  type SketchTool,
} from "@/lib/sketch";
import {
  EraserGlyph,
  HighlightGlyph,
  MoreHorizontalGlyph,
  PalmLockGlyph,
  RedoGlyph,
  StylusPenGlyph,
  TrashGlyph,
  UndoGlyph,
} from "@/components/icons/UiGlyphs";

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
  const [penOnly, setPenOnly] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 600 : false
  );
  const [undoCount, setUndoCount] = useState<number>(0);
  const [redoCount, setRedoCount] = useState<number>(0);
  const [openMenu, setOpenMenu] = useState<null | "color" | "size" | "more">(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({
    top: 80,
    left: 16,
  });

  const stageRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const colorBtnRef = useRef<HTMLButtonElement>(null);
  const sizeBtnRef = useRef<HTMLButtonElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const menuPopRef = useRef<HTMLDivElement>(null);
  const manualUnlockRef = useRef<boolean>(false);
  const lastPenAtRef = useRef<number>(0);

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
        if (stroke.t === "hl") {
          renderStrokeToCanvas(ctx, stroke, resolveSketchColor(stroke.c, paletteCacheRef.current));
        }
      }
      for (const stroke of strokesRef.current) {
        if (stroke.t !== "hl") {
          renderStrokeToCanvas(ctx, stroke, resolveSketchColor(stroke.c, paletteCacheRef.current));
        }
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
      renderStrokeToCanvas(ctx, active, resolveSketchColor(active.c, paletteCacheRef.current));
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
      SKETCH_INLINE_MAX_HEIGHT,
      Math.max(SKETCH_MIN_HEIGHT, height + delta)
    );
    if (nextH === height) return;
    setHeight(nextH);
    requestAnimationFrame(() => redrawCommittedLayer(paperBg, nextH));
    commitDocument(paperBg, nextH);
  };

  // Keep native touch scrolling disabled strictly on the canvas so floating controls still receive taps
  useEffect(() => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return;
    const stopTouchScroll = (e: TouchEvent) => {
      e.preventDefault();
    };
    canvas.addEventListener("touchstart", stopTouchScroll, { passive: false });
    canvas.addEventListener("touchmove", stopTouchScroll, { passive: false });
    return () => {
      canvas.removeEventListener("touchstart", stopTouchScroll);
      canvas.removeEventListener("touchmove", stopTouchScroll);
    };
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        !menuPopRef.current?.contains(target) &&
        !colorBtnRef.current?.contains(target) &&
        !sizeBtnRef.current?.contains(target) &&
        !moreBtnRef.current?.contains(target)
      ) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  const toggleMenu = (kind: "color" | "size" | "more", btn: HTMLButtonElement | null) => {
    if (openMenu === kind) {
      setOpenMenu(null);
      return;
    }
    if (btn && typeof window !== "undefined") {
      const rect = btn.getBoundingClientRect();
      const width = kind === "color" ? 240 : 210;
      const left = Math.max(10, Math.min(window.innerWidth - width - 10, rect.left));
      setMenuPos({ top: rect.bottom + 6, left });
    }
    setOpenMenu(kind);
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
    if (openMenu) setOpenMenu(null);
    const isPen = e.pointerType === "pen";
    const isHardwareEraser =
      (e.pointerType as string) === "eraser" || (isPen && (e.buttons & 32) !== 0);

    // Auto-enable palm rejection when stylus hovers or touches unless manually unlocked
    if (isPen) {
      lastPenAtRef.current = performance.now();
      if (!penOnly && !manualUnlockRef.current) {
        setPenOnly(true);
      }
    }

    // Palm rejection: drop touch strokes when Pen Only is active, palm-sized contact, or stylus nearby
    if (e.pointerType === "touch") {
      const bridge =
        typeof window !== "undefined"
          ? (window as unknown as {
              PuggyAndroid?: {
                getStylusElapsedMs?: () => number;
                isStylusDown?: () => boolean;
                isPalmActive?: () => boolean;
              };
            }).PuggyAndroid
          : undefined;
      const palmBlob =
        Boolean(bridge?.isPalmActive?.()) ||
        (typeof e.width === "number" && e.width > 24) ||
        (typeof e.height === "number" && e.height > 24);
      const recentPen =
        performance.now() - lastPenAtRef.current < 1000 ||
        Boolean(bridge?.isStylusDown?.()) ||
        (typeof bridge?.getStylusElapsedMs === "function" &&
          bridge.getStylusElapsedMs() < 1000);
      if (penOnly || palmBlob || recentPen) {
        return;
      }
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

  const activeColorMeta =
    SKETCH_COLORS.find((c) => c.id === color) ?? SKETCH_COLORS[0];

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
      {/* Single straight-line stylus toolbar */}
      <div
        role="toolbar"
        aria-label="Sketch tools"
        className="no-print no-scrollbar flex h-11 flex-nowrap items-center gap-1 overflow-x-auto border-b px-2"
        style={{
          backgroundColor: "var(--bg-chrome)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {(
          [
            { id: "pen", label: "Pen", icon: <StylusPenGlyph size={15} /> },
            { id: "hl", label: "Highlighter", icon: <HighlightGlyph size={15} /> },
            { id: "eraser", label: "Eraser", icon: <EraserGlyph size={15} /> },
          ] as const
        ).map((item) => {
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              title={item.label}
              aria-pressed={active}
              onClick={() => setTool(item.id)}
              className="ui-press flex h-9 w-9 shrink-0 items-center justify-center rounded-md hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: active ? "var(--surface-selected)" : "transparent",
                color: active ? "var(--accent)" : "var(--text-primary)",
                boxShadow: active ? "inset 0 0 0 1px var(--accent)" : undefined,
              }}
            >
              {item.icon}
            </button>
          );
        })}

        <span
          aria-hidden="true"
          className="mx-0.5 h-4 w-px shrink-0"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />

        <button
          ref={colorBtnRef}
          type="button"
          aria-label={`Ink color: ${activeColorMeta.label}`}
          title={`Ink color: ${activeColorMeta.label}`}
          aria-expanded={openMenu === "color"}
          onClick={() => toggleMenu("color", colorBtnRef.current)}
          className="ui-press flex h-9 w-9 shrink-0 items-center justify-center rounded-md hover:bg-[var(--surface-hover)]"
        >
          <span
            aria-hidden="true"
            className="h-4 w-4 rounded-[3px] border"
            style={{
              backgroundColor: `var(${activeColorMeta.cssVar})`,
              borderColor: "var(--border-control)",
              opacity: tool === "eraser" ? 0.45 : 1,
            }}
          />
        </button>

        <button
          ref={sizeBtnRef}
          type="button"
          aria-label="Stroke width"
          title="Stroke width"
          aria-expanded={openMenu === "size"}
          onClick={() => toggleMenu("size", sizeBtnRef.current)}
          className="ui-press flex h-9 w-9 shrink-0 items-center justify-center rounded-md hover:bg-[var(--surface-hover)]"
        >
          <span
            aria-hidden="true"
            className="block w-4 rounded-full"
            style={{
              height: `${Math.max(2, Math.min(6, penSize))}px`,
              backgroundColor: "var(--text-primary)",
              opacity: tool === "eraser" ? 0.45 : 1,
            }}
          />
        </button>

        <span
          aria-hidden="true"
          className="mx-0.5 h-4 w-px shrink-0"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />

        <button
          type="button"
          disabled={undoCount === 0}
          onClick={handleUndo}
          aria-label="Undo stroke"
          title="Undo"
          className="ui-press flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-35"
        >
          <UndoGlyph size={15} />
        </button>
        <button
          type="button"
          disabled={redoCount === 0}
          onClick={handleRedo}
          aria-label="Redo stroke"
          title="Redo"
          className="ui-press flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-35"
        >
          <RedoGlyph size={15} />
        </button>

        <div className="ml-auto flex shrink-0 items-center gap-1 pl-1">
          <button
            type="button"
            aria-pressed={penOnly}
            aria-label={penOnly ? "Palm lock on: stylus only" : "Touch and stylus drawing"}
            title={penOnly ? "Palm lock on" : "Touch drawing enabled"}
            onClick={() => {
              const next = !penOnly;
              setPenOnly(next);
              manualUnlockRef.current = !next;
            }}
            className="ui-press flex h-9 w-9 shrink-0 items-center justify-center rounded-md border"
            style={{
              borderColor: penOnly ? "var(--accent)" : "var(--border-subtle)",
              backgroundColor: penOnly ? "var(--surface-selected)" : "transparent",
              color: penOnly ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            <PalmLockGlyph size={15} />
          </button>

          <button
            ref={moreBtnRef}
            type="button"
            aria-label="Sketch options"
            title="Sketch options"
            aria-expanded={openMenu === "more"}
            onClick={() => toggleMenu("more", moreBtnRef.current)}
            className="ui-press flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <MoreHorizontalGlyph size={15} />
          </button>
        </div>
      </div>

      {openMenu && (
        <div
          ref={menuPopRef}
          className="surface-pop theme-surface fixed z-50 rounded-lg border p-2"
          style={{
            top: `${menuPos.top}px`,
            left: `${menuPos.left}px`,
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            boxShadow: "0 12px 28px rgba(0,0,0,0.24)",
          }}
        >
          {openMenu === "color" && (
            <div className="flex items-center gap-1" role="group" aria-label="Ink colors">
              {SKETCH_COLORS.map((swatch) => {
                const active = color === swatch.id && tool !== "eraser";
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-label={`Ink ${swatch.label}`}
                    onClick={() => {
                      setColor(swatch.id);
                      if (tool === "eraser") setTool("pen");
                      setOpenMenu(null);
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded hover:bg-[var(--surface-hover)]"
                    style={{
                      boxShadow: active ? "inset 0 0 0 1.5px var(--accent)" : undefined,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="h-4.5 w-4.5 rounded-[3px] border"
                      style={{
                        backgroundColor: `var(${swatch.cssVar})`,
                        borderColor: "var(--border-control)",
                      }}
                    />
                  </button>
                );
              })}
            </div>
          )}

          {openMenu === "size" && (
            <div className="flex items-center gap-1" role="group" aria-label="Stroke widths">
              {PEN_WIDTHS.map((w) => {
                const active = Math.abs(penSize - w.size) < 0.1;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setPenSize(w.size);
                      if (tool === "eraser") setTool("pen");
                      setOpenMenu(null);
                    }}
                    className="min-h-[36px] rounded px-2.5 text-[12px] font-medium hover:bg-[var(--surface-hover)]"
                    style={{
                      backgroundColor: active ? "var(--surface-selected)" : "transparent",
                      color: active ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          )}

          {openMenu === "more" && (
            <div className="w-[196px] space-y-2">
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: "plain", label: "Blank" },
                    { id: "ruled", label: "Ruled" },
                    { id: "grid", label: "Grid" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setPaperBg(opt.id);
                      requestAnimationFrame(() => redrawCommittedLayer(opt.id, height));
                      commitDocument(opt.id, height);
                      setOpenMenu(null);
                    }}
                    className="min-h-[34px] rounded border text-[11.5px] font-medium"
                    style={{
                      borderColor: paperBg === opt.id ? "var(--accent)" : "var(--border-subtle)",
                      backgroundColor: paperBg === opt.id ? "var(--surface-selected)" : "transparent",
                      color: paperBg === opt.id ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => handleStepHeight(-80)}
                  disabled={height <= SKETCH_MIN_HEIGHT}
                  className="min-h-[34px] rounded border text-[12px] font-medium text-[var(--text-primary)] disabled:opacity-40"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  Shorter
                </button>
                <button
                  type="button"
                  onClick={() => handleStepHeight(80)}
                  disabled={height >= SKETCH_INLINE_MAX_HEIGHT}
                  className="min-h-[34px] rounded border text-[12px] font-medium text-[var(--text-primary)] disabled:opacity-40"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  Taller
                </button>
              </div>
              <div className="space-y-1 border-t pt-1" style={{ borderColor: "var(--border-subtle)" }}>
                <button
                  type="button"
                  onClick={() => {
                    handleClear();
                    setOpenMenu(null);
                  }}
                  className="flex min-h-[36px] w-full items-center rounded px-2 text-left text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  Clear sketch
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onDeleteBlock();
                  }}
                  className="flex min-h-[36px] w-full items-center gap-2 rounded px-2 text-left text-[12px] font-medium hover:bg-[var(--danger-hover-bg)]"
                  style={{ color: "var(--danger)" }}
                >
                  <TrashGlyph size={13} />
                  <span>Delete block</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Dual-layer high-DPI pen surface (touchAction always none for true palm rejection) */}
      <div
        ref={stageRef}
        className="relative w-full select-none overflow-hidden"
        style={{ height: `${height}px`, touchAction: "none" }}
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
          onPointerEnter={(e) => {
            if (e.pointerType === "pen") {
              lastPenAtRef.current = performance.now();
              if (!penOnly && !manualUnlockRef.current) setPenOnly(true);
            }
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={(e) => {
            if (e.pointerType === "pen") lastPenAtRef.current = performance.now();
            handlePointerMove(e);
          }}
          onPointerUp={finishPointerStroke}
          onPointerCancel={finishPointerStroke}
          className="relative z-10 block h-full w-full cursor-crosshair"
          style={{
            touchAction: "none",
          }}
        />
      </div>
    </div>
  );
}
