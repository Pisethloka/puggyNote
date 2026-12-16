"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { FolderItem, NoteItem, ThemeId } from "@/types/notes";
import {
  PEN_NOTE_DEFAULT_WIDTH,
  PEN_NOTE_STEP_HEIGHT,
  SKETCH_COLORS,
  SKETCH_MAX_HEIGHT,
  hitTestStroke,
  parsePenNoteContent,
  renderStrokeToCanvas,
  serializePenNoteContent,
  type SketchColorId,
  type SketchPaperBg,
  type SketchStroke,
} from "@/lib/sketch";
import { spawnClickRipple } from "@/lib/motion";
import {
  ArrowLeftGlyph,
  CloseGlyph,
  EraserGlyph,
  FolderMoveGlyph,
  HandPanGlyph,
  HighlightGlyph,
  LockGlyph,
  MoreHorizontalGlyph,
  PalmLockGlyph,
  PinGlyph,
  PlusGlyph,
  RedoGlyph,
  StarGlyph,
  StylusPenGlyph,
  TagGlyph,
  TrashGlyph,
  UndoGlyph,
  UnlockGlyph,
} from "@/components/icons/UiGlyphs";

type PenToolMode = "pen" | "hl" | "eraser" | "hand";
type SaveState = "saved" | "saving" | "unsaved" | "error";
type OpenPopover = null | "color" | "size" | "canvas";

interface PenNoteEditorProps {
  note: NoteItem;
  folders: FolderItem[];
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
  sidebarToggle?: ReactNode;
  theme?: ThemeId;
  onChangeTheme?: (theme: ThemeId) => void;
}

const PEN_WIDTHS = [
  { id: "thin", label: "Fine", size: 2 },
  { id: "med", label: "Med", size: 3.5 },
  { id: "bold", label: "Bold", size: 6 },
];

const EDITOR_THEMES: Array<{ id: ThemeId; label: string }> = [
  { id: "light", label: "Light" },
  { id: "sepia", label: "Warm Paper" },
  { id: "slate", label: "Slate" },
  { id: "dark", label: "Dark" },
];

export function PenNoteEditor({
  note,
  folders,
  onNoteLockAction,
  onBack,
  onSaveNote,
  onMoveNote,
  onDeleteNote,
  sidebarToggle,
  theme,
  onChangeTheme,
}: PenNoteEditorProps) {
  const initialDoc = useMemo(
    () => parsePenNoteContent(note.content),
    [note.content]
  );

  const [title, setTitle] = useState(note.title);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);

  const [tool, setTool] = useState<PenToolMode>("pen");
  const [lastDrawTool, setLastDrawTool] = useState<"pen" | "hl" | "eraser">("pen");
  const [color, setColor] = useState<SketchColorId>("ink");
  const [penSize, setPenSize] = useState<number>(3.5);
  const [paperBg, setPaperBg] = useState<SketchPaperBg>(initialDoc.bg);
  const [docHeight, setDocHeight] = useState<number>(initialDoc.h);
  const baseWidth = initialDoc.w ?? PEN_NOTE_DEFAULT_WIDTH;

  const [penOnly, setPenOnly] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 600 : true
  );
  const [undoCount, setUndoCount] = useState<number>(0);
  const [redoCount, setRedoCount] = useState<number>(0);

  const [scrollY, setScrollY] = useState<number>(0);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({
    w: 760,
    h: 520,
  });
  const [isScrollingActive, setIsScrollingActive] = useState<boolean>(false);

  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number }>({
    top: 108,
    left: 16,
  });
  const [noteMenuOpen, setNoteMenuOpen] = useState<boolean>(false);
  const [tagDraft, setTagDraft] = useState<string>("");
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const colorBtnRef = useRef<HTMLButtonElement>(null);
  const sizeBtnRef = useRef<HTMLButtonElement>(null);
  const canvasMoreBtnRef = useRef<HTMLButtonElement>(null);
  const noteMenuRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const strokesRef = useRef<SketchStroke[]>(initialDoc.strokes);
  const undoStackRef = useRef<SketchStroke[][]>([]);
  const redoStackRef = useRef<SketchStroke[][]>([]);
  const activeStrokeRef = useRef<SketchStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const erasingPointerRef = useRef<boolean>(false);
  const erasedDirtyRef = useRef<boolean>(false);
  const handPanPointerRef = useRef<{ pointerId: number; lastY: number } | null>(null);
  const twoFingerPanRef = useRef<{ active: boolean; lastMidY: number }>({
    active: false,
    lastMidY: 0,
  });
  const touchStrokeStartedAtRef = useRef<number>(0);
  const lastPenSeenAtRef = useRef<number>(0);
  const manualTouchUnlockRef = useRef<boolean>(false);
  const blockedTouchCountRef = useRef<number>(0);
  const rafDrawRef = useRef<number>(0);
  const scrollHideTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const scrollYRef = useRef<number>(0);
  const docHeightRef = useRef<number>(docHeight);
  const paperBgRef = useRef<SketchPaperBg>(paperBg);
  const titleRef = useRef<string>(title);
  const contentRef = useRef<string>(note.content);
  const lastSavedRef = useRef<{ title: string; content: string }>({
    title: note.title,
    content: note.content,
  });
  const saveTimerRef = useRef<number | null>(null);
  const noteIdRef = useRef<string>(note.id);
  const onSaveNoteRef = useRef(onSaveNote);

  const paletteCacheRef = useRef<Record<SketchColorId, string>>({
    ink: "#1c1b1a",
    burgundy: "#9b3347",
    blue: "#2f6b9e",
    green: "#2f7a53",
    amber: "#b26a1b",
    plum: "#6e4d94",
  });

  useEffect(() => {
    noteIdRef.current = note.id;
    onSaveNoteRef.current = onSaveNote;
  }, [note.id, onSaveNote]);

  useEffect(() => {
    docHeightRef.current = docHeight;
  }, [docHeight]);

  useEffect(() => {
    paperBgRef.current = paperBg;
  }, [paperBg]);

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  const showToast = useCallback((msg: string, durationMs = 2200) => {
    setStatusToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  const scale = useMemo(
    () => Math.max(0.3, stageSize.w / baseWidth),
    [baseWidth, stageSize.w]
  );

  const maxScrollY = useMemo(
    () => Math.max(0, Math.round(docHeight * scale - stageSize.h)),
    [docHeight, scale, stageSize.h]
  );

  const refreshPalette = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    const styles = getComputedStyle(el);
    paletteCacheRef.current = {
      ink: styles.getPropertyValue("--text-primary").trim() || "#1c1b1a",
      burgundy: styles.getPropertyValue("--ink-burgundy").trim() || "#9b3347",
      blue: styles.getPropertyValue("--ink-blue").trim() || "#2f6b9e",
      green: styles.getPropertyValue("--ink-green").trim() || "#2f7a53",
      amber: styles.getPropertyValue("--ink-amber").trim() || "#b26a1b",
      plum: styles.getPropertyValue("--ink-plum").trim() || "#6e4d94",
    };
  }, []);

  const drawBackground = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      logicalW: number,
      logicalH: number,
      bg: SketchPaperBg
    ) => {
      if (bg === "plain") return;
      const el = stageRef.current;
      const borderColor = el
        ? getComputedStyle(el).getPropertyValue("--border-subtle").trim()
        : "";
      ctx.save();
      ctx.strokeStyle = borderColor || "rgba(128, 128, 128, 0.22)";
      ctx.globalAlpha = bg === "ruled" ? 0.55 : 0.4;
      ctx.lineWidth = 1.1;
      const step = 36;
      ctx.beginPath();
      for (let y = step; y < logicalH; y += step) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(logicalW, y + 0.5);
      }
      if (bg === "grid") {
        for (let x = step; x < logicalW; x += step) {
          ctx.moveTo(x + 0.5, 0);
          ctx.lineTo(x + 0.5, logicalH);
        }
      }
      ctx.stroke();
      ctx.restore();
    },
    []
  );

  const redrawCommittedLayer = useCallback(
    (
      nextBg: SketchPaperBg = paperBgRef.current,
      nextHeight: number = docHeightRef.current,
      nextScrollY: number = scrollYRef.current
    ) => {
      const canvas = baseCanvasRef.current;
      const stage = stageRef.current;
      if (!canvas || !stage) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const cssW = Math.max(240, stage.clientWidth);
      const cssH = Math.max(200, stage.clientHeight);
      const currentScale = Math.max(0.3, cssW / baseWidth);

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
      ctx.save();
      ctx.translate(0, -nextScrollY);
      ctx.scale(currentScale, currentScale);
      drawBackground(ctx, baseWidth, nextHeight, nextBg);

      const viewTopLogical = nextScrollY / currentScale - 64;
      const viewBottomLogical = (nextScrollY + cssH) / currentScale + 64;
      for (const stroke of strokesRef.current) {
        let minY = Infinity;
        let maxY = -Infinity;
        for (const pt of stroke.p) {
          if (pt[1] < minY) minY = pt[1];
          if (pt[1] > maxY) maxY = pt[1];
        }
        if (maxY < viewTopLogical || minY > viewBottomLogical) continue;
        renderStrokeToCanvas(ctx, stroke, paletteCacheRef.current[stroke.c]);
      }
      ctx.restore();
    },
    [baseWidth, drawBackground, refreshPalette]
  );

  const redrawLiveLayer = useCallback(
    (nextScrollY: number = scrollYRef.current) => {
      const live = liveCanvasRef.current;
      const stage = stageRef.current;
      if (!live || !stage) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const cssW = Math.max(240, stage.clientWidth);
      const cssH = Math.max(200, stage.clientHeight);
      const currentScale = Math.max(0.3, cssW / baseWidth);

      const ctx = live.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const active = activeStrokeRef.current;
      if (active) {
        ctx.save();
        ctx.translate(0, -nextScrollY);
        ctx.scale(currentScale, currentScale);
        renderStrokeToCanvas(ctx, active, paletteCacheRef.current[active.c]);
        ctx.restore();
      }
    },
    [baseWidth]
  );

  const updateScrollY = useCallback(
    (rawNext: number, customDocHeight?: number) => {
      const stage = stageRef.current;
      const cssW = stage ? Math.max(240, stage.clientWidth) : stageSize.w;
      const cssH = stage ? Math.max(200, stage.clientHeight) : stageSize.h;
      const currentScale = Math.max(0.3, cssW / baseWidth);
      const h = customDocHeight ?? docHeightRef.current;
      const limit = Math.max(0, Math.round(h * currentScale - cssH));
      const clamped = Math.max(0, Math.min(limit, Math.round(rawNext)));
      if (clamped === scrollYRef.current) return;
      scrollYRef.current = clamped;
      setScrollY(clamped);
      setIsScrollingActive(true);
      if (scrollHideTimerRef.current !== null) {
        window.clearTimeout(scrollHideTimerRef.current);
      }
      scrollHideTimerRef.current = window.setTimeout(() => {
        setIsScrollingActive(false);
        scrollHideTimerRef.current = null;
      }, 1200);
      redrawCommittedLayer(paperBgRef.current, h, clamped);
      redrawLiveLayer(clamped);
    },
    [baseWidth, redrawCommittedLayer, redrawLiveLayer, stageSize.h, stageSize.w]
  );

  const flushSave = useCallback(
    async (overrideTitle?: string, overrideContent?: string) => {
      const nextTitle = (overrideTitle ?? titleRef.current).trim() || "Untitled Pen Note";
      const nextContent = overrideContent ?? contentRef.current;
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
        setSaveError(
          err instanceof Error ? err.message : "Could not save pen note."
        );
      }
    },
    []
  );

  const scheduleSave = useCallback(
    (nextContent?: string) => {
      if (typeof nextContent === "string") {
        contentRef.current = nextContent;
      }
      setSaveState("unsaved");
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void flushSave();
      }, 500);
    },
    [flushSave]
  );

  const commitDocument = useCallback(
    (nextBg: SketchPaperBg = paperBgRef.current, nextHeight: number = docHeightRef.current) => {
      const serialized = serializePenNoteContent({
        v: 1,
        w: baseWidth,
        h: nextHeight,
        bg: nextBg,
        strokes: strokesRef.current,
      });
      if (serialized !== contentRef.current) {
        scheduleSave(serialized);
      }
    },
    [baseWidth, scheduleSave]
  );

  useEffect(() => {
    const win = window as Window & {
      __puggyEditorFlushSave?: () => void;
      __puggyEditorHandleBack?: () => boolean;
    };
    win.__puggyEditorFlushSave = () => {
      void flushSave();
    };
    win.__puggyEditorHandleBack = () => {
      if (openPopover) {
        setOpenPopover(null);
        return true;
      }
      if (noteMenuOpen) {
        setNoteMenuOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      delete win.__puggyEditorFlushSave;
      delete win.__puggyEditorHandleBack;
    };
  }, [flushSave, noteMenuOpen, openPopover]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      if (scrollHideTimerRef.current !== null) {
        window.clearTimeout(scrollHideTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (rafDrawRef.current !== 0) {
        cancelAnimationFrame(rafDrawRef.current);
      }
      if (
        titleRef.current.trim() !== lastSavedRef.current.title ||
        contentRef.current !== lastSavedRef.current.content
      ) {
        void onSaveNoteRef.current(noteIdRef.current, {
          title: titleRef.current.trim() || "Untitled Pen Note",
          content: contentRef.current,
        });
      }
    };
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const measureAndDraw = () => {
      const w = Math.max(240, stage.clientWidth);
      const h = Math.max(200, stage.clientHeight);
      setStageSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      const currentScale = Math.max(0.3, w / baseWidth);
      const maxS = Math.max(0, Math.round(docHeightRef.current * currentScale - h));
      if (scrollYRef.current > maxS) {
        scrollYRef.current = maxS;
        setScrollY(maxS);
      }
      redrawCommittedLayer(paperBgRef.current, docHeightRef.current, scrollYRef.current);
      redrawLiveLayer(scrollYRef.current);
    };

    measureAndDraw();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measureAndDraw);
      ro.observe(stage);
    }

    const mo = new MutationObserver(() => {
      redrawCommittedLayer(paperBgRef.current, docHeightRef.current, scrollYRef.current);
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => {
      ro?.disconnect();
      mo.disconnect();
    };
  }, [baseWidth, redrawCommittedLayer, redrawLiveLayer]);

  // Native non-passive touch listeners stop browser/WebView scrolling cleanly and drive 2-finger pan
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      if (e.touches.length >= 2) {
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        twoFingerPanRef.current = { active: true, lastMidY: midY };

        if (
          activeStrokeRef.current &&
          performance.now() - touchStrokeStartedAtRef.current < 220
        ) {
          activeStrokeRef.current = null;
          activePointerIdRef.current = null;
          redrawLiveLayer(scrollYRef.current);
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      if (e.touches.length >= 2) {
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        if (!twoFingerPanRef.current.active) {
          twoFingerPanRef.current = { active: true, lastMidY: midY };
          return;
        }
        const dy = midY - twoFingerPanRef.current.lastMidY;
        twoFingerPanRef.current.lastMidY = midY;
        if (Math.abs(dy) >= 0.5) {
          updateScrollY(scrollYRef.current - dy);
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        twoFingerPanRef.current.active = false;
      }
    };

    stage.addEventListener("touchstart", onTouchStart, { passive: false });
    stage.addEventListener("touchmove", onTouchMove, { passive: false });
    stage.addEventListener("touchend", onTouchEnd, { passive: true });
    stage.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      stage.removeEventListener("touchstart", onTouchStart);
      stage.removeEventListener("touchmove", onTouchMove);
      stage.removeEventListener("touchend", onTouchEnd);
      stage.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [redrawLiveLayer, updateScrollY]);

  useEffect(() => {
    if (!openPopover && !noteMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (openPopover) {
        const insidePopover = popoverRef.current?.contains(target);
        const insideTriggers =
          colorBtnRef.current?.contains(target) ||
          sizeBtnRef.current?.contains(target) ||
          canvasMoreBtnRef.current?.contains(target);
        if (!insidePopover && !insideTriggers) {
          setOpenPopover(null);
        }
      }
      if (noteMenuOpen && !noteMenuRef.current?.contains(target)) {
        setNoteMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenPopover(null);
        setNoteMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [noteMenuOpen, openPopover]);

  const toggleToolbarPopover = (
    kind: Exclude<OpenPopover, null>,
    btnEl: HTMLButtonElement | null
  ) => {
    if (openPopover === kind) {
      setOpenPopover(null);
      return;
    }
    if (btnEl && typeof window !== "undefined") {
      const rect = btnEl.getBoundingClientRect();
      const popWidth = kind === "canvas" ? 232 : kind === "color" ? 244 : 188;
      const left = Math.max(
        10,
        Math.min(window.innerWidth - popWidth - 10, rect.left)
      );
      setPopoverCoords({ top: rect.bottom + 6, left });
    }
    setOpenPopover(kind);
  };

  const pushUndoSnapshot = () => {
    undoStackRef.current = [
      ...undoStackRef.current.slice(-39),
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
    setOpenPopover(null);
    if (strokesRef.current.length === 0) return;
    pushUndoSnapshot();
    strokesRef.current = [];
    redrawCommittedLayer();
    commitDocument();
  };

  const handleAddPageSpace = () => {
    setOpenPopover(null);
    const nextH = Math.min(SKETCH_MAX_HEIGHT, docHeightRef.current + PEN_NOTE_STEP_HEIGHT);
    if (nextH === docHeightRef.current) {
      showToast("Maximum page length reached.");
      return;
    }
    docHeightRef.current = nextH;
    setDocHeight(nextH);
    const stage = stageRef.current;
    const cssW = stage ? Math.max(240, stage.clientWidth) : stageSize.w;
    const currentScale = Math.max(0.3, cssW / baseWidth);
    const bump = Math.round(240 * currentScale);
    updateScrollY(scrollYRef.current + bump, nextH);
    commitDocument(paperBgRef.current, nextH);
    showToast("Added more page space.");
  };

  const handleSelectPaperBg = (nextBg: SketchPaperBg) => {
    setOpenPopover(null);
    if (nextBg === paperBgRef.current) return;
    paperBgRef.current = nextBg;
    setPaperBg(nextBg);
    redrawCommittedLayer(nextBg, docHeightRef.current, scrollYRef.current);
    commitDocument(nextBg, docHeightRef.current);
  };

  const extractLogicalPoint = (
    e: PointerEvent | React.PointerEvent<HTMLCanvasElement>
  ): [number, number, number] => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return [0, 0, 0.5];
    const rect = canvas.getBoundingClientRect();
    const currentScale = Math.max(0.3, rect.width / baseWidth);
    const cssX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const cssY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    const logicalX = Math.max(0, Math.min(baseWidth, cssX / currentScale));
    const logicalY = Math.max(
      0,
      Math.min(docHeightRef.current, (cssY + scrollYRef.current) / currentScale)
    );
    const p = e.pressure > 0 ? Math.min(1, Math.max(0.1, e.pressure)) : 0.5;
    return [logicalX, logicalY, p];
  };

  const eraseAtPoint = (lx: number, ly: number) => {
    const before = strokesRef.current.length;
    if (before === 0) return;
    const next = strokesRef.current.filter((s) => !hitTestStroke(lx, ly, s, 16));
    if (next.length !== before) {
      if (!erasedDirtyRef.current) {
        pushUndoSnapshot();
        erasedDirtyRef.current = true;
      }
      strokesRef.current = next;
      redrawCommittedLayer();
    }
  };

  const handlePointerEnterOrHover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "pen") {
      lastPenSeenAtRef.current = performance.now();
      if (!penOnly && !manualTouchUnlockRef.current) {
        setPenOnly(true);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (openPopover) setOpenPopover(null);
    if (noteMenuOpen) setNoteMenuOpen(false);

    const isPen = e.pointerType === "pen";
    const isHardwareEraser =
      (e.pointerType as string) === "eraser" || (isPen && (e.buttons & 32) !== 0);

    if (isPen) {
      lastPenSeenAtRef.current = performance.now();
      if (!penOnly && !manualTouchUnlockRef.current) {
        setPenOnly(true);
      }
    }

    // Dedicated Hand scroll mode for finger or mouse (stylus still writes cleanly!)
    if (tool === "hand" && !isPen && !isHardwareEraser) {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic pointers
      }
      handPanPointerRef.current = { pointerId: e.pointerId, lastY: e.clientY };
      return;
    }

    // Multi-layered palm rejection for touch contacts
    if (e.pointerType === "touch") {
      if (twoFingerPanRef.current.active) return;

      const palmBlob =
        (typeof e.width === "number" && e.width > 30) ||
        (typeof e.height === "number" && e.height > 30);
      const recentPenProximity = performance.now() - lastPenSeenAtRef.current < 1400;

      if (penOnly || palmBlob || recentPenProximity) {
        if (penOnly && !palmBlob) {
          blockedTouchCountRef.current += 1;
          if (blockedTouchCountRef.current >= 2) {
            blockedTouchCountRef.current = 0;
            showToast(
              "Palm lock is on. Use 2 fingers or the hand icon to scroll, or tap the palm icon to draw with touch.",
              2800
            );
          }
        }
        return;
      }
      touchStrokeStartedAtRef.current = performance.now();
    } else {
      blockedTouchCountRef.current = 0;
    }

    if (e.button !== 0 && !isHardwareEraser && !isPen) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Track via activePointerIdRef when capture is unsupported
    }
    activePointerIdRef.current = e.pointerId;
    refreshPalette();

    const activeTool =
      tool === "hand" ? lastDrawTool : tool;
    const [lx, ly, p] = extractLogicalPoint(e);

    if (activeTool === "eraser" || isHardwareEraser) {
      erasingPointerRef.current = true;
      erasedDirtyRef.current = false;
      eraseAtPoint(lx, ly);
      return;
    }

    erasingPointerRef.current = false;
    activeStrokeRef.current = {
      t: activeTool === "hl" ? "hl" : "pen",
      c: color,
      s: activeTool === "hl" ? 20 : penSize * 1.15,
      p: [[lx, ly, p]],
    };
    redrawLiveLayer();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "pen") {
      lastPenSeenAtRef.current = performance.now();
    }

    if (handPanPointerRef.current && handPanPointerRef.current.pointerId === e.pointerId) {
      e.preventDefault();
      const dy = e.clientY - handPanPointerRef.current.lastY;
      handPanPointerRef.current.lastY = e.clientY;
      if (Math.abs(dy) >= 0.5) {
        updateScrollY(scrollYRef.current - dy);
      }
      return;
    }

    if (activePointerIdRef.current !== e.pointerId) return;
    if (e.pointerType === "touch" && twoFingerPanRef.current.active) return;

    e.preventDefault();
    const nativeEvent = e.nativeEvent;
    const samples: PointerEvent[] =
      typeof nativeEvent.getCoalescedEvents === "function"
        ? nativeEvent.getCoalescedEvents()
        : [nativeEvent];
    const events = samples.length > 0 ? samples : [nativeEvent];

    if (erasingPointerRef.current) {
      for (const sample of events) {
        const [lx, ly] = extractLogicalPoint(sample);
        eraseAtPoint(lx, ly);
      }
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;

    for (const sample of events) {
      const [lx, ly, p] = extractLogicalPoint(sample);
      const last = active.p[active.p.length - 1];
      const dx = lx - last[0];
      const dy = ly - last[1];
      if (dx * dx + dy * dy >= 1.1) {
        active.p.push([lx, ly, p]);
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
    if (handPanPointerRef.current && handPanPointerRef.current.pointerId === e.pointerId) {
      handPanPointerRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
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
      // Ignore release errors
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

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (maxScrollY <= 0) return;
    updateScrollY(scrollYRef.current + e.deltaY);
  };

  const handleAddTag = () => {
    const clean = tagDraft.trim().replace(/^#+/, "");
    if (!clean) return;
    if (!note.tags.includes(clean)) {
      void onSaveNote(note.id, { tags: [...note.tags, clean] });
    }
    setTagDraft("");
  };

  const activeColorMeta =
    SKETCH_COLORS.find((c) => c.id === color) ?? SKETCH_COLORS[0];
  const isLockedNote = Boolean(note.isLocked);
  const nearBottom = maxScrollY === 0 || maxScrollY - scrollY < 32;
  const totalCanvasViewH = docHeight * scale;
  const thumbFraction =
    totalCanvasViewH > 0 ? Math.min(1, stageSize.h / totalCanvasViewH) : 1;
  const thumbHeightPx = Math.max(32, Math.round(stageSize.h * thumbFraction));
  const thumbTopPx =
    maxScrollY > 0
      ? Math.round((scrollY / maxScrollY) * Math.max(0, stageSize.h - thumbHeightPx - 8)) + 4
      : 4;

  const currentFolderName = note.folderId
    ? folders.find((f) => f.id === note.folderId)?.name ?? null
    : null;

  return (
    <div
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Compact Pen Note Header (no outer page scroll) */}
      <header
        className="flex min-h-[52px] shrink-0 items-center gap-1.5 border-b px-2 py-1 sm:gap-2 sm:px-4"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-chrome)",
        }}
      >
        {sidebarToggle}

        <button
          type="button"
          onClick={(e) => {
            spawnClickRipple(e);
            void flushSave().then(() => onBack());
          }}
          aria-label="Back to workspace"
          className="ui-press ui-ripple-host flex h-11 shrink-0 items-center gap-1 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <ArrowLeftGlyph size={15} />
          <span className="hidden sm:inline">Back</span>
        </button>

        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <StylusPenGlyph size={15} className="hidden shrink-0 text-[var(--accent)] sm:inline" />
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
                className="backdrop-fade fixed inset-0 z-40 bg-black/45 sm:hidden"
                aria-hidden="true"
                onClick={() => setNoteMenuOpen(false)}
              />
              <div
                role="menu"
                aria-label="Pen note options"
                className="surface-pop theme-surface smooth-scroll-pane fixed inset-x-3 bottom-3 z-50 max-h-[78dvh] overflow-y-auto rounded-xl border p-2 sm:absolute sm:inset-auto sm:right-0 sm:top-[calc(100%+6px)] sm:z-40 sm:w-[256px] sm:p-1.5"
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
                    className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-secondary)]"
                  >
                    <CloseGlyph size={15} />
                  </button>
                </div>

                {currentFolderName && (
                  <p className="px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)]">
                    Folder: <span className="font-semibold text-[var(--text-primary)]">{currentFolderName}</span>
                  </p>
                )}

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

                {theme && onChangeTheme && (
                  <div
                    className="my-1 border-t px-1 pt-2"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <p className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                      Theme
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                      {EDITOR_THEMES.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={theme === opt.id}
                          onClick={() => onChangeTheme(opt.id)}
                          className="min-h-[36px] truncate rounded border px-2 text-[12px] font-medium"
                          style={{
                            borderColor:
                              theme === opt.id ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor:
                              theme === opt.id ? "var(--surface-selected)" : "transparent",
                            color: theme === opt.id ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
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

      {/* ONE Single Straight-Line Stylus Toolbar (never wraps onto multiple lines) */}
      <div
        role="toolbar"
        aria-label="Pen tools"
        className="no-scrollbar flex h-12 shrink-0 flex-nowrap items-center gap-1 overflow-x-auto border-b px-2 sm:px-3"
        style={{
          backgroundColor: "var(--bg-chrome)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {(
          [
            {
              id: "pen",
              label: "Pen",
              icon: <StylusPenGlyph size={16} />,
            },
            {
              id: "hl",
              label: "Highlighter",
              icon: <HighlightGlyph size={16} />,
            },
            {
              id: "eraser",
              label: "Eraser",
              icon: <EraserGlyph size={16} />,
            },
            {
              id: "hand",
              label: "Scroll page",
              icon: <HandPanGlyph size={16} />,
            },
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
              onClick={() => {
                setTool(item.id);
                if (item.id !== "hand") {
                  setLastDrawTool(item.id);
                }
              }}
              className="ui-press flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-[var(--surface-hover)]"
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
          className="mx-0.5 h-5 w-px shrink-0"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />

        {/* Ink color trigger */}
        <button
          ref={colorBtnRef}
          type="button"
          aria-label={`Ink color: ${activeColorMeta.label}`}
          title={`Ink color: ${activeColorMeta.label}`}
          aria-expanded={openPopover === "color"}
          onClick={() => toggleToolbarPopover("color", colorBtnRef.current)}
          className="ui-press flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-[var(--surface-hover)]"
          style={{
            backgroundColor:
              openPopover === "color" ? "var(--surface-selected)" : "transparent",
          }}
        >
          <span
            aria-hidden="true"
            className="h-5 w-5 rounded-[4px] border"
            style={{
              backgroundColor: `var(${activeColorMeta.cssVar})`,
              borderColor: "var(--border-control)",
              opacity: tool === "eraser" || tool === "hand" ? 0.5 : 1,
            }}
          />
        </button>

        {/* Stroke thickness trigger */}
        <button
          ref={sizeBtnRef}
          type="button"
          aria-label="Stroke size"
          title="Stroke size"
          aria-expanded={openPopover === "size"}
          onClick={() => toggleToolbarPopover("size", sizeBtnRef.current)}
          className="ui-press flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-[var(--surface-hover)]"
          style={{
            backgroundColor:
              openPopover === "size" ? "var(--surface-selected)" : "transparent",
          }}
        >
          <span
            aria-hidden="true"
            className="block w-5 rounded-full"
            style={{
              height: `${Math.max(2, Math.min(7, penSize))}px`,
              backgroundColor: "var(--text-primary)",
              opacity: tool === "hand" || tool === "eraser" ? 0.45 : 1,
            }}
          />
        </button>

        <span
          aria-hidden="true"
          className="mx-0.5 h-5 w-px shrink-0"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />

        {/* Undo / Redo */}
        <button
          type="button"
          disabled={undoCount === 0}
          onClick={handleUndo}
          aria-label="Undo stroke"
          title="Undo"
          className="ui-press flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-35"
        >
          <UndoGlyph size={16} />
        </button>
        <button
          type="button"
          disabled={redoCount === 0}
          onClick={handleRedo}
          aria-label="Redo stroke"
          title="Redo"
          className="ui-press flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-35"
        >
          <RedoGlyph size={16} />
        </button>

        {/* Right group: Palm Lock + Canvas More */}
        <div className="ml-auto flex shrink-0 items-center gap-1 pl-1">
          <button
            type="button"
            aria-pressed={penOnly}
            aria-label={
              penOnly
                ? "Palm lock on: stylus draws only"
                : "Touch and stylus drawing"
            }
            title={
              penOnly
                ? "Palm lock on (stylus only, 2 fingers to scroll)"
                : "Touch drawing enabled"
            }
            onClick={() => {
              const next = !penOnly;
              setPenOnly(next);
              manualTouchUnlockRef.current = !next;
              blockedTouchCountRef.current = 0;
              showToast(
                next
                  ? "Palm lock on: stylus writes, 2 fingers scroll."
                  : "Touch drawing on: finger and pen draw.",
                1800
              );
            }}
            className="ui-press flex h-10 w-10 shrink-0 items-center justify-center rounded-md border"
            style={{
              borderColor: penOnly ? "var(--accent)" : "var(--border-subtle)",
              backgroundColor: penOnly ? "var(--surface-selected)" : "transparent",
              color: penOnly ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            <PalmLockGlyph size={16} />
          </button>

          <button
            ref={canvasMoreBtnRef}
            type="button"
            aria-label="Canvas options"
            title="Canvas options"
            aria-expanded={openPopover === "canvas"}
            onClick={() => toggleToolbarPopover("canvas", canvasMoreBtnRef.current)}
            className="ui-press flex h-10 w-10 shrink-0 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{
              borderColor:
                openPopover === "canvas" ? "var(--accent)" : "var(--border-subtle)",
              backgroundColor:
                openPopover === "canvas" ? "var(--surface-selected)" : "transparent",
            }}
          >
            <MoreHorizontalGlyph size={16} />
          </button>
        </div>
      </div>

      {/* Fixed Popovers anchored outside overflow-x-auto toolbar so they never clip */}
      {openPopover && (
        <div
          ref={popoverRef}
          className="surface-pop theme-surface fixed z-50 rounded-lg border p-2"
          style={{
            top: `${popoverCoords.top}px`,
            left: `${popoverCoords.left}px`,
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            boxShadow: "0 12px 28px rgba(0, 0, 0, 0.24)",
          }}
        >
          {openPopover === "color" && (
            <div className="flex items-center gap-1" role="group" aria-label="Ink colors">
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
                      if (tool === "eraser" || tool === "hand") {
                        setTool("pen");
                        setLastDrawTool("pen");
                      }
                      setOpenPopover(null);
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-[var(--surface-hover)]"
                    style={{
                      boxShadow: active ? "inset 0 0 0 1.5px var(--accent)" : undefined,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="h-5 w-5 rounded-[4px] border"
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

          {openPopover === "size" && (
            <div className="flex items-center gap-1" role="group" aria-label="Stroke sizes">
              {PEN_WIDTHS.map((w) => {
                const active = Math.abs(penSize - w.size) < 0.1;
                return (
                  <button
                    key={w.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setPenSize(w.size);
                      if (tool === "hand" || tool === "eraser") {
                        setTool("pen");
                        setLastDrawTool("pen");
                      }
                      setOpenPopover(null);
                    }}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium hover:bg-[var(--surface-hover)]"
                    style={{
                      backgroundColor: active ? "var(--surface-selected)" : "transparent",
                      color: active ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block w-3.5 rounded-full"
                      style={{
                        height: `${w.size}px`,
                        backgroundColor: "currentColor",
                      }}
                    />
                    <span>{w.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {openPopover === "canvas" && (
            <div className="w-[216px] space-y-2">
              <div>
                <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  Paper Style
                </p>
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
                      aria-pressed={paperBg === opt.id}
                      onClick={() => handleSelectPaperBg(opt.id)}
                      className="min-h-[36px] rounded border px-2 text-[12px] font-medium"
                      style={{
                        borderColor:
                          paperBg === opt.id ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor:
                          paperBg === opt.id ? "var(--surface-selected)" : "transparent",
                        color: paperBg === opt.id ? "var(--accent)" : "var(--text-primary)",
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className="space-y-1 border-t pt-1.5"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <button
                  type="button"
                  onClick={handleAddPageSpace}
                  disabled={docHeight >= SKETCH_MAX_HEIGHT}
                  className="ui-press flex min-h-[38px] w-full items-center gap-2 rounded-md px-2 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                >
                  <PlusGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                  <span>Add Page Space</span>
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="ui-press flex min-h-[38px] w-full items-center gap-2 rounded-md px-2 text-left text-[12.5px] font-medium hover:bg-[var(--danger-hover-bg)]"
                  style={{ color: "var(--danger)" }}
                >
                  <TrashGlyph size={14} className="shrink-0" />
                  <span>Clear Page</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Full-Viewport Palm-Rejected Pen Canvas */}
      <div
        ref={stageRef}
        onWheel={handleStageWheel}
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
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointerStroke}
          onPointerCancel={finishPointerStroke}
          className={`relative z-10 block h-full w-full ${
            tool === "hand" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"
          }`}
          style={{
            touchAction: "none",
          }}
        />

        {/* Subtle virtual scroll position indicator */}
        {maxScrollY > 0 && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute right-1.5 z-20 w-1.5 rounded-full transition-opacity duration-200 ${
              isScrollingActive ? "opacity-75" : "opacity-25"
            }`}
            style={{
              top: `${thumbTopPx}px`,
              height: `${thumbHeightPx}px`,
              backgroundColor: "var(--accent)",
            }}
          />
        )}

        {/* Bottom-of-page extend sheet button */}
        {nearBottom && docHeight < SKETCH_MAX_HEIGHT && (
          <button
            type="button"
            onClick={handleAddPageSpace}
            className="ui-press absolute bottom-3 left-1/2 z-20 flex min-h-[36px] -translate-x-1/2 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-medium shadow-sm"
            style={{
              backgroundColor: "color-mix(in srgb, var(--bg-elevated) 92%, transparent)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            <PlusGlyph size={12} className="text-[var(--accent)]" />
            <span>Add page space</span>
          </button>
        )}

        {/* Quiet status toast for palm lock / page updates */}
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
    </div>
  );
}
