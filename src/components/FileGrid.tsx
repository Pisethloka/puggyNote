"use client";

import { memo, useEffect, useRef } from "react";
import type {
  FolderItem,
  LayoutMode,
  NoteItem,
  SelectionEntry,
  ViewMode,
} from "@/types/notes";
import type { DragPayload } from "@/components/Sidebar";
import { resolveNoteCoverUrl } from "@/lib/note-covers";
import {
  SKETCH_COLORS,
  STICKY_NOTE_COLORS,
  getPaperLineColors,
  type PenNoteSvgPreview,
  type SketchColorValue,
  extractPenNoteSvgPreview,
  isHexColor,
  isPenNoteContent,
} from "@/lib/sketch";
import { FolderIcon } from "@/components/icons/FolderIcon";
import { NoteIcon } from "@/components/icons/NoteIcon";
import {
  AlertGlyph,
  ArrowLeftGlyph,
  CheckGlyph,
  ChecklistGlyph,
  LockGlyph,
  MicGlyph,
  MoreHorizontalGlyph,
  PaperclipGlyph,
  PinGlyph,
  PlusGlyph,
  StarGlyph,
  StylusPenGlyph,
  UnlockGlyph,
} from "@/components/icons/UiGlyphs";

interface FileGridProps {
  folders: FolderItem[];
  notes: NoteItem[];
  loading: boolean;
  error: string | null;
  viewMode: ViewMode;
  layoutMode: LayoutMode;
  unlockedFolderIds: Set<string>;
  unlockedNoteIds: Set<string>;
  currentFolder: FolderItem | null;
  parentFolder: FolderItem | null;
  searchQuery: string;
  selectedItems: SelectionEntry[];
  draggedItem: DragPayload | null;
  activeDropTarget: string | "root" | null;
  canDropOnFolder: (
    targetFolderId: string | null,
    override?: DragPayload | null
  ) => boolean;
  onRetryLoad: () => void;
  onSelectItem: (
    item: SelectionEntry | null,
    modifiers?: { ctrlKey: boolean; shiftKey: boolean }
  ) => void;
  onNavigateParent: () => void;
  onOpenFolder: (folder: FolderItem) => void;
  onOpenNote: (note: NoteItem) => void;
  onContextMenuFolder: (folder: FolderItem, x: number, y: number) => void;
  onContextMenuNote: (note: NoteItem, x: number, y: number) => void;
  onContextMenuWorkspace: (x: number, y: number) => void;
  onStartPointerDrag: (payload: DragPayload, startX: number, startY: number) => void;
  onCreateNote: () => void;
  onCreateFolder: () => void;
  onClearSearch: () => void;
}

function resolvePreviewStrokeColor(color: SketchColorValue): string {
  if (isHexColor(color)) return color;
  const meta = SKETCH_COLORS.find((c) => c.id === color) ?? SKETCH_COLORS[0];
  return `var(${meta.cssVar})`;
}

function wrapPreviewTextLines(
  text: string,
  width: number,
  fontSize: number
): string[] {
  const maxChars = Math.max(8, Math.floor(width / (fontSize * 0.56)));
  const out: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    if (out.length >= 8) break;
    const trimmed = rawLine.trimEnd();
    if (!trimmed) {
      out.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxChars && current) {
        out.push(current);
        if (out.length >= 8) break;
        current = word.slice(0, maxChars);
      } else {
        current = next;
      }
    }
    if (out.length < 8 && current) {
      out.push(current);
    }
  }
  return out;
}

function PenPagePreviewSvg({ preview }: { preview: PenNoteSvgPreview }) {
  const { width, height, bg } = preview;
  const backImages = preview.images.filter((im) => im.layer !== "front");
  const frontImages = preview.images.filter((im) => im.layer === "front");
  const { lineColor, accentColor } = getPaperLineColors(
    preview.paperColor,
    "var(--border-control)",
    "var(--accent)"
  );
  const templateLineOpacity = preview.paperColor ? 0.85 : 0.3;
  const templateAccentOpacity = preview.paperColor ? 0.92 : 0.38;

  const renderTemplate = () => {
    if (preview.pdfBgAttId || bg === "plain") return null;

    if (bg === "ruled" || bg === "ruled-narrow") {
      const stepY = bg === "ruled-narrow" ? 24 : 36;
      const startY = bg === "ruled-narrow" ? 36 : 44;
      const strokeWidth = bg === "ruled-narrow" ? 2.0 : 2.4;
      const lines: number[] = [];
      for (let y = startY; y < height; y += stepY) {
        lines.push(y);
      }
      return (
        <g>
          <g
            stroke={lineColor}
            strokeOpacity={templateLineOpacity}
            strokeWidth={strokeWidth}
          >
            {lines.map((y) => (
              <line key={y} x1="0" y1={y} x2={width} y2={y} />
            ))}
          </g>
          <line
            x1="74.5"
            y1="0"
            x2="74.5"
            y2={height}
            stroke={accentColor}
            strokeOpacity={templateAccentOpacity}
            strokeWidth="2.8"
          />
        </g>
      );
    }

    if (bg === "grid" || bg === "grid-small") {
      const step = bg === "grid-small" ? 20 : 32;
      const strokeWidth = bg === "grid-small" ? 1.8 : 2.0;
      const xs: number[] = [];
      const ys: number[] = [];
      for (let x = step; x < width; x += step) xs.push(x);
      for (let y = step; y < height; y += step) ys.push(y);
      return (
        <g
          stroke={lineColor}
          strokeOpacity={templateLineOpacity}
          strokeWidth={strokeWidth}
        >
          {xs.map((x) => (
            <line key={`x-${x}`} x1={x} y1="0" x2={x} y2={height} />
          ))}
          {ys.map((y) => (
            <line key={`y-${y}`} x1="0" y1={y} x2={width} y2={y} />
          ))}
        </g>
      );
    }

    if (bg === "cornell") {
      const headerY = 112;
      const footerY = Math.max(headerY + 240, height - 168);
      const cueX = Math.min(230, Math.round(width * 0.24));
      const lines: number[] = [];
      for (let y = headerY + 36; y < footerY; y += 36) lines.push(y);
      return (
        <g>
          <g stroke={lineColor} strokeOpacity={templateLineOpacity} strokeWidth="2.0">
            {lines.map((y) => (
              <line key={y} x1={cueX} y1={y} x2={width} y2={y} />
            ))}
          </g>
          <g stroke={accentColor} strokeOpacity={templateAccentOpacity} strokeWidth="3.2">
            <line x1="0" y1={headerY} x2={width} y2={headerY} />
            <line x1={cueX} y1={headerY} x2={cueX} y2={footerY} />
            <line x1="0" y1={footerY} x2={width} y2={footerY} />
          </g>
        </g>
      );
    }

    if (bg === "music") {
      const staffMarginX = 36;
      const lineGap = 11;
      const staffGap = 64;
      const staffHeight = lineGap * 4;
      const staves: number[] = [];
      let y = 64;
      while (y + staffHeight < height - 48) {
        staves.push(y);
        y += staffHeight + staffGap;
      }
      return (
        <g stroke={lineColor} strokeOpacity={templateLineOpacity} strokeWidth="2.4">
          {staves.map((topY) => (
            <g key={topY}>
              {[0, 1, 2, 3, 4].map((idx) => {
                const ly = topY + idx * lineGap;
                return (
                  <line
                    key={idx}
                    x1={staffMarginX}
                    y1={ly}
                    x2={width - staffMarginX}
                    y2={ly}
                  />
                );
              })}
              <line
                x1={staffMarginX}
                y1={topY}
                x2={staffMarginX}
                y2={topY + staffHeight}
              />
              <line
                x1={width - staffMarginX}
                y1={topY}
                x2={width - staffMarginX}
                y2={topY + staffHeight}
              />
            </g>
          ))}
        </g>
      );
    }

    return null;
  };

  const renderImages = (items: PenNoteSvgPreview["images"]) =>
    items.map((im, idx) => {
      const cx = im.x + im.w / 2;
      const cy = im.y + im.h / 2;
      const transform = im.r ? `rotate(${im.r} ${cx} ${cy})` : undefined;
      return (
        <image
          key={`${im.attId}-${idx}`}
          href={`/api/attachments/${im.attId}`}
          x={im.x}
          y={im.y}
          width={im.w}
          height={im.h}
          preserveAspectRatio="xMidYMid meet"
          transform={transform}
        />
      );
    });

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      className="block h-full w-full"
    >
      {preview.pdfBgAttId && (
        <image
          href={`/api/attachments/${preview.pdfBgAttId}`}
          x="0"
          y="0"
          width={width}
          height={height}
          preserveAspectRatio="xMidYMid meet"
        />
      )}
      {renderTemplate()}
      {renderImages(backImages)}
      {preview.paths.map((p, idx) => (
        <path
          key={idx}
          d={p.d}
          fill="none"
          stroke={resolvePreviewStrokeColor(p.color)}
          strokeWidth={Math.max(6.5, p.width * 1.75)}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={p.isHighlighter ? 0.35 : 0.94}
        />
      ))}
      {renderImages(frontImages)}
      {preview.texts.map((tx, idx) => {
        const fontSize = Math.max(22, tx.fontSize);
        const lineHeight = fontSize * 1.3;
        const lines = wrapPreviewTextLines(tx.text, tx.w, fontSize);
        const anchor =
          tx.align === "center" ? "middle" : tx.align === "right" ? "end" : "start";
        const textX =
          tx.align === "center"
            ? tx.x + tx.w / 2
            : tx.align === "right"
              ? tx.x + tx.w
              : tx.x;
        return (
          <text
            key={idx}
            x={textX}
            y={tx.y + fontSize}
            fill={resolvePreviewStrokeColor(tx.color)}
            fontSize={fontSize}
            fontWeight={tx.bold ? 700 : 400}
            fontStyle={tx.italic ? "italic" : "normal"}
            textAnchor={anchor}
          >
            {lines.map((line, li) => (
              <tspan key={li} x={textX} dy={li === 0 ? 0 : lineHeight}>
                {line || " "}
              </tspan>
            ))}
          </text>
        );
      })}
      {preview.stickies.map((sn, idx) => {
        const pal =
          STICKY_NOTE_COLORS.find((c) => c.id === sn.color) ??
          STICKY_NOTE_COLORS[0];
        return (
          <rect
            key={`sn-${idx}`}
            x={sn.x}
            y={sn.y}
            width={sn.collapsed ? 46 : sn.w}
            height={sn.collapsed ? 46 : sn.h}
            rx={sn.collapsed ? 10 : 14}
            fill={pal.bg}
            stroke={pal.border}
            strokeWidth="3"
          />
        );
      })}
    </svg>
  );
}

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function extractNotePreview(content: string): {
  preview: string;
  hasSketch: boolean;
  tasksTotal: number;
  tasksDone: number;
} {
  const hasSketch = /```sketch\b/i.test(content);
  let tasksTotal = 0;
  let tasksDone = 0;

  const taskMatches = content.match(/^\s*[-*]\s+\[([ xX])\]/gm);
  if (taskMatches) {
    tasksTotal = taskMatches.length;
    for (const m of taskMatches) {
      if (/\[[xX]\]/.test(m)) tasksDone += 1;
    }
  }

  const stripped = content
    .replace(/```sketch[\s\S]*?```/gi, " ")
    .replace(/```[a-z0-9_-]*\n([\s\S]*?)```/gi, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/^\s*>\s*\[!(NOTE|TIP|WARNING|IMPORTANT|CAUTION)\]\s*/gim, "")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s*/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/[*_`~>#$]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    preview: stripped.slice(0, 140),
    hasSketch,
    tasksTotal,
    tasksDone,
  };
}

const PREVIEW_CACHE_MAX = 300;
const NOTE_PREVIEW_CACHE = new Map<string, ReturnType<typeof extractNotePreview>>();
const PEN_PREVIEW_CACHE = new Map<string, ReturnType<typeof extractPenNoteSvgPreview>>();

function getCachedNotePreview(note: NoteItem) {
  const key = `${note.id}:${note.updatedAt}:${note.content.length}`;
  const hit = NOTE_PREVIEW_CACHE.get(key);
  if (hit) {
    NOTE_PREVIEW_CACHE.delete(key);
    NOTE_PREVIEW_CACHE.set(key, hit);
    return hit;
  }
  const value = extractNotePreview(note.content);
  NOTE_PREVIEW_CACHE.set(key, value);
  if (NOTE_PREVIEW_CACHE.size > PREVIEW_CACHE_MAX) {
    const oldest = NOTE_PREVIEW_CACHE.keys().next().value;
    if (oldest !== undefined) NOTE_PREVIEW_CACHE.delete(oldest);
  }
  return value;
}

function getCachedPenPreview(note: NoteItem, maxStrokes?: number) {
  const key = `${note.id}:${note.updatedAt}:${note.content.length}:${maxStrokes ?? "all"}`;
  const hit = PEN_PREVIEW_CACHE.get(key);
  if (hit !== undefined) {
    PEN_PREVIEW_CACHE.delete(key);
    PEN_PREVIEW_CACHE.set(key, hit);
    return hit;
  }
  const value = extractPenNoteSvgPreview(note.content, maxStrokes);
  PEN_PREVIEW_CACHE.set(key, value);
  if (PEN_PREVIEW_CACHE.size > PREVIEW_CACHE_MAX) {
    const oldest = PEN_PREVIEW_CACHE.keys().next().value;
    if (oldest !== undefined) PEN_PREVIEW_CACHE.delete(oldest);
  }
  return value;
}

function FileGridInner({
  folders,
  notes,
  loading,
  error,
  viewMode,
  layoutMode,
  unlockedFolderIds,
  unlockedNoteIds,
  currentFolder,
  parentFolder,
  searchQuery,
  selectedItems,
  draggedItem,
  activeDropTarget,
  canDropOnFolder,
  onRetryLoad,
  onSelectItem,
  onNavigateParent,
  onOpenFolder,
  onOpenNote,
  onContextMenuFolder,
  onContextMenuNote,
  onContextMenuWorkspace,
  onStartPointerDrag,
  onCreateNote,
  onCreateFolder,
  onClearSearch,
}: FileGridProps) {
  const isTrashView = viewMode === "trash";
  const lastPointerTypeRef = useRef<string>("mouse");
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  const startTouchLongPress = (
    e: React.PointerEvent<HTMLButtonElement>,
    onFire: () => void
  ) => {
    if (e.pointerType !== "touch") return;
    clearLongPress();
    longPressFiredRef.current = false;
    longPressOriginRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = true;
      onFire();
    }, 450);
  };

  const handleTouchMoveLongPress = (e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = longPressOriginRef.current;
    if (!origin) return;
    if (
      Math.abs(e.clientX - origin.x) > 8 ||
      Math.abs(e.clientY - origin.y) > 8
    ) {
      clearLongPress();
    }
  };

  const isSelectedItem = (type: "folder" | "note", id: string) =>
    selectedItems.some((item) => item.type === type && item.id === id);

  const isBeingDragged = (type: "folder" | "note", id: string) => {
    if (!draggedItem) return false;
    const list = draggedItem.items ?? [{ type: draggedItem.type, id: draggedItem.id }];
    return list.some((it) => it.type === type && it.id === id);
  };

  function makeDragPayload(
    type: "folder" | "note",
    id: string,
    label: string
  ): DragPayload {
    const alreadySelected = isSelectedItem(type, id);
    if (alreadySelected && selectedItems.length > 1) {
      return { type, id, label, items: selectedItems };
    }
    return { type, id, label, items: [{ type, id }] };
  }

  const trimmedQuery = searchQuery.trim();
  const showParentBar =
    viewMode === "browse" && currentFolder !== null && !trimmedQuery;
  const parentTargetId = parentFolder?.id ?? null;
  const parentTargetKey = parentFolder ? parentFolder.id : "root";
  const parentLabel = parentFolder ? parentFolder.name : "All Notes";
  const canDropParent = draggedItem !== null && canDropOnFolder(parentTargetId);
  const isParentHovered = activeDropTarget === parentTargetKey && canDropParent;

  function renderParentDropBar() {
    if (!showParentBar) return null;

    return (
      <button
        type="button"
        data-parent-drop-zone="true"
        data-drop-folder-id={parentFolder ? parentFolder.id : "__root__"}
        onClick={(e) => {
          e.stopPropagation();
          onNavigateParent();
        }}
        className="mb-4 flex min-h-[42px] w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)]"
        style={{
          backgroundColor: isParentHovered
            ? "var(--surface-selected)"
            : canDropParent
              ? "var(--bg-chrome)"
              : "transparent",
          borderColor:
            isParentHovered || canDropParent ? "var(--accent)" : "var(--border-subtle)",
          borderStyle: canDropParent && !isParentHovered ? "dashed" : "solid",
          boxShadow: isParentHovered ? "inset 0 0 0 1px var(--accent)" : undefined,
        }}
      >
        <ArrowLeftGlyph size={14} className="shrink-0 text-[var(--accent)]" />
        <span className="truncate">
          {canDropParent
            ? `Drop here to move out to ${parentLabel}`
            : `Up to ${parentLabel}`}
        </span>
      </button>
    );
  }

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[320px] flex-col items-center justify-center px-4 text-center"
      >
        <p className="text-[14px] font-medium text-[var(--text-secondary)]">
          Loading your folders and notes...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex min-h-[320px] flex-col items-center justify-center gap-3 px-4 text-center"
      >
        <AlertGlyph size={24} className="text-[var(--danger)]" />
        <p className="max-w-md text-[14px] font-medium text-[var(--text-primary)]">
          {error}
        </p>
        <button
          type="button"
          onClick={onRetryLoad}
          className="min-h-[44px] rounded-md px-4 text-[13.5px] font-semibold transition-colors"
          style={{
            backgroundColor: "var(--accent)",
            color: "var(--accent-fg)",
          }}
        >
          Retry loading
        </button>
      </div>
    );
  }

  if (folders.length === 0 && notes.length === 0) {
    if (trimmedQuery) {
      return (
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 px-4 text-center">
          <p className="text-[15px] font-semibold text-[var(--text-primary)]">
            No matching folders or notes
          </p>
          <p className="max-w-sm text-[13.5px] text-[var(--text-secondary)]">
            Nothing matched &ldquo;{trimmedQuery}&rdquo;. Try another keyword or clear the search filter.
          </p>
          <button
            type="button"
            onClick={onClearSearch}
            className="ui-press ui-ripple-host min-h-[44px] rounded-md border px-4 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-control)" }}
          >
            Clear search
          </button>
        </div>
      );
    }

    if (isTrashView) {
      return (
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 px-4 text-center">
          <FolderIcon size={52} empty />
          <p className="mt-2 text-[15px] font-semibold text-[var(--text-primary)]">
            Trash is empty
          </p>
          <p className="max-w-sm text-[13.5px] text-[var(--text-secondary)]">
            Deleted folders and notes stay here so you can restore them anytime or clear them permanently.
          </p>
        </div>
      );
    }

    if (viewMode === "favorites") {
      return (
        <div
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onContextMenuWorkspace(e.clientX, e.clientY);
          }}
          className="flex min-h-[320px] flex-col items-center justify-center gap-2 px-4 text-center"
        >
          <NoteIcon size={52} isFavorite />
          <p className="mt-2 text-[15px] font-semibold text-[var(--text-primary)]">
            No favorite notes yet
          </p>
          <p className="max-w-sm text-[13.5px] text-[var(--text-secondary)]">
            Tap the menu on any note or open it and tap the star to pin it here.
          </p>
        </div>
      );
    }

    if (viewMode === "tag") {
      return (
        <div
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onContextMenuWorkspace(e.clientX, e.clientY);
          }}
          className="flex min-h-[320px] flex-col items-center justify-center gap-2 px-4 text-center"
        >
          <NoteIcon size={52} />
          <p className="mt-2 text-[15px] font-semibold text-[var(--text-primary)]">
            No notes with this tag
          </p>
          <p className="max-w-sm text-[13.5px] text-[var(--text-secondary)]">
            Open any note to add or update its tags.
          </p>
        </div>
      );
    }

    if (currentFolder) {
      return (
        <div
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onContextMenuWorkspace(e.clientX, e.clientY);
          }}
          className="space-y-4 pb-8"
        >
          {renderParentDropBar()}
          <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 px-4 text-center">
            <FolderIcon size={52} empty tabColor={currentFolder.tabColor} />
            <div className="space-y-1">
              <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                &ldquo;{currentFolder.name}&rdquo; is empty
              </p>
              <p className="max-w-sm text-[13.5px] text-[var(--text-secondary)]">
                Create a note (draw or type), or add a subfolder here.
              </p>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onCreateNote}
                className="flex min-h-[44px] items-center gap-1.5 rounded-md px-4 text-[13.5px] font-semibold"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                <PlusGlyph size={15} />
                <span>New Note</span>
              </button>
              <button
                type="button"
                onClick={onCreateFolder}
                className="flex min-h-[44px] items-center gap-1.5 rounded-md border px-4 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                style={{ borderColor: "var(--border-control)" }}
              >
                <PlusGlyph size={15} />
                <span>New Subfolder</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenuWorkspace(e.clientX, e.clientY);
        }}
        className="flex min-h-[320px] flex-col items-center justify-center gap-3 px-4 text-center"
      >
        <FolderIcon size={52} empty />
        <div className="space-y-1">
          <p className="text-[15px] font-semibold text-[var(--text-primary)]">
            No folders or notes yet
          </p>
          <p className="max-w-sm text-[13.5px] text-[var(--text-secondary)]">
            Start by creating a note or organizing your workspace with a folder.
          </p>
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onCreateNote}
            className="flex min-h-[44px] items-center gap-1.5 rounded-md px-4 text-[13.5px] font-semibold"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            <PlusGlyph size={15} />
            <span>New Note</span>
          </button>
          <button
            type="button"
            onClick={onCreateFolder}
            className="flex min-h-[44px] items-center gap-1.5 rounded-md border px-4 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-control)" }}
          >
            <PlusGlyph size={15} />
            <span>New Folder</span>
          </button>
        </div>
      </div>
    );
  }

  const showSectionLabels = folders.length > 0 && notes.length > 0;
  const multiSelectActive = selectedItems.length > 1;

  if (layoutMode === "list") {
    return (
      <div
        className="space-y-1 pb-8"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onSelectItem(null);
          }
        }}
        onContextMenu={(e) => {
          if (isTrashView) return;
          e.preventDefault();
          e.stopPropagation();
          onContextMenuWorkspace(e.clientX, e.clientY);
        }}
      >
        {renderParentDropBar()}

        <div
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b px-3 py-2 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)] sm:grid-cols-[minmax(0,1fr)_120px_140px]"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <span>Name</span>
          <span className="hidden sm:block">Details</span>
          <span className="text-right">
            {isTrashView ? "Deleted" : "Updated"}
          </span>
        </div>

        {folders.map((folder) => {
          const isSelected = isSelectedItem("folder", folder.id);
          const isDropTarget = activeDropTarget === folder.id;
          const isDraggingSelf = isBeingDragged("folder", folder.id);
          const isEmpty = folder.noteCount === 0 && folder.subfolderCount === 0;
          const details = `${folder.subfolderCount} folders, ${folder.noteCount} notes`;

          return (
            <button
              key={folder.id}
              type="button"
              data-grid-item="true"
              data-item-type="folder"
              data-item-id={folder.id}
              data-drop-folder-id={!isTrashView ? folder.id : undefined}
              aria-pressed={isSelected}
              aria-label={`Folder ${folder.name}`}
              onPointerDown={(e) => {
                lastPointerTypeRef.current = e.pointerType || "mouse";
                if (isTrashView || e.button !== 0 || e.pointerType === "touch") return;
                onStartPointerDrag(
                  makeDragPayload("folder", folder.id, folder.name),
                  e.clientX,
                  e.clientY
                );
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (
                  (lastPointerTypeRef.current === "touch" ||
                    lastPointerTypeRef.current === "pen") &&
                  !isTrashView &&
                  !multiSelectActive &&
                  !e.ctrlKey &&
                  !e.metaKey &&
                  !e.shiftKey
                ) {
                  onOpenFolder(folder);
                  return;
                }
                onSelectItem(
                  { type: "folder", id: folder.id },
                  { ctrlKey: e.ctrlKey || e.metaKey, shiftKey: e.shiftKey }
                );
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (!isTrashView) onOpenFolder(folder);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isSelected) {
                  onSelectItem({ type: "folder", id: folder.id });
                }
                onContextMenuFolder(folder, e.clientX, e.clientY);
              }}
              className={`ui-press ui-ripple-host grid min-h-[46px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md px-3 py-1.5 text-left select-none hover:bg-[var(--surface-hover)] sm:grid-cols-[minmax(0,1fr)_120px_140px] ${
                isDraggingSelf ? "opacity-45" : ""
              }`}
              style={{
                backgroundColor:
                  isDropTarget || isSelected ? "var(--surface-selected)" : undefined,
                boxShadow: isDropTarget
                  ? "inset 0 0 0 2px var(--accent)"
                  : isSelected
                    ? "inset 0 0 0 1px var(--accent)"
                    : undefined,
              }}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <FolderIcon
                  size={20}
                  empty={isEmpty}
                  selected={isSelected}
                  dropTarget={isDropTarget}
                  tabColor={folder.tabColor}
                  className="shrink-0"
                />
                <span className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                  {folder.name}
                </span>
                {(folder.isLocked || folder.inheritedLockFolderId) && (
                  <span
                    className="shrink-0 text-[var(--accent)]"
                    title={
                      unlockedFolderIds.has(folder.id) ||
                      (folder.inheritedLockFolderId !== null &&
                        unlockedFolderIds.has(folder.inheritedLockFolderId))
                        ? "Unlocked"
                        : "Locked"
                    }
                  >
                    {unlockedFolderIds.has(folder.id) ||
                    (folder.inheritedLockFolderId !== null &&
                      unlockedFolderIds.has(folder.inheritedLockFolderId)) ? (
                      <UnlockGlyph size={13} />
                    ) : (
                      <LockGlyph size={13} />
                    )}
                  </span>
                )}
              </span>
              <span className="hidden truncate text-[12px] text-[var(--text-secondary)] sm:block">
                {details}
              </span>
              <span className="truncate text-right text-[12px] text-[var(--text-secondary)] tabular-nums">
                {formatShortDate(folder.deletedAt ?? folder.updatedAt)}
              </span>
            </button>
          );
        })}

        {notes.map((note) => {
          const isSelected = isSelectedItem("note", note.id);
          const isDraggingSelf = isBeingDragged("note", note.id);
          const isLocked = Boolean(note.isLocked || note.inheritedLockFolderId);
          const isUnlocked =
            unlockedNoteIds.has(note.id) ||
            (note.inheritedLockFolderId !== null &&
              unlockedFolderIds.has(note.inheritedLockFolderId));
          const showLockShield = isLocked && !isUnlocked;
          const isPen = !showLockShield && isPenNoteContent(note.content);
          const listCoverUrl = isPen
            ? resolveNoteCoverUrl(getCachedPenPreview(note, 1)?.cover)
            : null;
          const detailsParts: string[] = [];
          if (note.isPinned) detailsParts.push("Pinned");
          if (isPen) detailsParts.push("Pen note");
          if (note.attachmentCount > 0) {
            const hasFiles = note.attachments.some(
              (a) => !a.mimeType.toLowerCase().startsWith("image/")
            );
            detailsParts.push(
              `${note.attachmentCount} ${hasFiles ? "file" : "image"}${
                note.attachmentCount > 1 ? "s" : ""
              }`
            );
          }
          if (note.tags.length > 0) {
            detailsParts.push(
              note.tags
                .slice(0, 2)
                .map((t) => `#${t}`)
                .join(" ")
            );
          }
          const details =
            detailsParts.length > 0
              ? detailsParts.join(" / ")
              : note.isFavorite
                ? "Favorite"
                : "Text note";

          return (
            <button
              key={note.id}
              type="button"
              data-grid-item="true"
              data-item-type="note"
              data-item-id={note.id}
              aria-pressed={isSelected}
              aria-label={`Note ${note.title}${note.isPinned ? ", pinned" : ""}${
                note.isFavorite ? ", favorite" : ""
              }${note.attachmentCount > 0 ? ", has images" : ""}`}
              onPointerDown={(e) => {
                lastPointerTypeRef.current = e.pointerType || "mouse";
                if (isTrashView || e.button !== 0 || e.pointerType === "touch") return;
                onStartPointerDrag(
                  makeDragPayload("note", note.id, note.title),
                  e.clientX,
                  e.clientY
                );
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (
                  (lastPointerTypeRef.current === "touch" ||
                    lastPointerTypeRef.current === "pen") &&
                  !isTrashView &&
                  !multiSelectActive &&
                  !e.ctrlKey &&
                  !e.metaKey &&
                  !e.shiftKey
                ) {
                  onOpenNote(note);
                  return;
                }
                onSelectItem(
                  { type: "note", id: note.id },
                  { ctrlKey: e.ctrlKey || e.metaKey, shiftKey: e.shiftKey }
                );
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (!isTrashView) onOpenNote(note);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isSelected) {
                  onSelectItem({ type: "note", id: note.id });
                }
                onContextMenuNote(note, e.clientX, e.clientY);
              }}
              className={`ui-press ui-ripple-host grid min-h-[46px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md px-3 py-1.5 text-left select-none hover:bg-[var(--surface-hover)] sm:grid-cols-[minmax(0,1fr)_120px_140px] ${
                isDraggingSelf ? "opacity-45" : ""
              }`}
              style={{
                backgroundColor: isSelected ? "var(--surface-selected)" : undefined,
                boxShadow: isSelected ? "inset 0 0 0 1px var(--accent)" : undefined,
                contain: "layout paint",
              }}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {listCoverUrl ? (
                  <span
                    aria-hidden="true"
                    className="relative block h-7 w-fit max-w-[24px] shrink-0 overflow-hidden rounded-r-[3px] rounded-l-[1px] shadow-xs"
                    style={{
                      boxShadow: isSelected ? "0 0 0 1.5px var(--accent)" : undefined,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={listCoverUrl}
                      alt=""
                      className="block h-full w-auto max-w-full object-contain"
                      loading="lazy"
                      decoding="async"
                    />
                  </span>
                ) : isPen ? (
                  <span
                    aria-hidden="true"
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded border"
                    style={{
                      borderColor: isSelected ? "var(--accent)" : "var(--border-subtle)",
                      backgroundColor: "var(--bg-chrome)",
                      color: "var(--accent)",
                    }}
                  >
                    <StylusPenGlyph size={12} />
                  </span>
                ) : (
                  <NoteIcon
                    size={20}
                    hasImages={note.attachmentCount > 0}
                    isFavorite={note.isFavorite}
                    selected={isSelected}
                    className="shrink-0"
                  />
                )}
                <span className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                  {note.title}
                </span>
                {(note.isLocked || note.inheritedLockFolderId) && (
                  <span
                    className="shrink-0 text-[var(--accent)]"
                    title={
                      unlockedNoteIds.has(note.id) ||
                      (note.inheritedLockFolderId !== null &&
                        unlockedFolderIds.has(note.inheritedLockFolderId))
                        ? "Unlocked"
                        : "Locked"
                    }
                  >
                    {unlockedNoteIds.has(note.id) ||
                    (note.inheritedLockFolderId !== null &&
                      unlockedFolderIds.has(note.inheritedLockFolderId)) ? (
                      <UnlockGlyph size={13} />
                    ) : (
                      <LockGlyph size={13} />
                    )}
                  </span>
                )}
                {note.isPinned && (
                  <PinGlyph
                    size={13}
                    filled
                    className="shrink-0 text-[var(--accent)]"
                  />
                )}
              </span>
              <span className="hidden truncate text-[12px] text-[var(--text-secondary)] sm:block">
                {details}
              </span>
              <span className="truncate text-right text-[12px] text-[var(--text-secondary)] tabular-nums">
                {formatShortDate(note.deletedAt ?? note.updatedAt)}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className="space-y-7 pb-8"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onSelectItem(null);
        }
      }}
      onContextMenu={(e) => {
        if (isTrashView) return;
        e.preventDefault();
        e.stopPropagation();
        onContextMenuWorkspace(e.clientX, e.clientY);
      }}
    >
      {renderParentDropBar()}

      {folders.length > 0 && (
        <section aria-label="Folders">
          {showSectionLabels && (
            <div className="mb-3 flex items-baseline gap-2">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                Folders
              </h2>
              <span className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                {folders.length}
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {folders.map((folder) => {
              const isSelected = isSelectedItem("folder", folder.id);
              const isDropTarget = activeDropTarget === folder.id;
              const isDraggingSelf = isBeingDragged("folder", folder.id);
              const isEmpty = folder.noteCount === 0 && folder.subfolderCount === 0;
              const isLocked = Boolean(folder.isLocked || folder.inheritedLockFolderId);
              const isUnlocked =
                unlockedFolderIds.has(folder.id) ||
                (folder.inheritedLockFolderId !== null &&
                  unlockedFolderIds.has(folder.inheritedLockFolderId));
              const totalChildCount = folder.noteCount + folder.subfolderCount;

              return (
                <div key={folder.id} className="relative">
                  <button
                    type="button"
                    data-grid-item="true"
                    data-item-type="folder"
                    data-item-id={folder.id}
                    data-drop-folder-id={!isTrashView ? folder.id : undefined}
                    aria-pressed={isSelected}
                    aria-label={`Folder ${folder.name}`}
                    onPointerDown={(e) => {
                      lastPointerTypeRef.current = e.pointerType || "mouse";
                      startTouchLongPress(e, () => {
                        onContextMenuFolder(folder, e.clientX, e.clientY);
                      });
                      if (isTrashView || e.button !== 0 || e.pointerType === "touch") return;
                      onStartPointerDrag(
                        makeDragPayload("folder", folder.id, folder.name),
                        e.clientX,
                        e.clientY
                      );
                    }}
                    onPointerMove={handleTouchMoveLongPress}
                    onPointerUp={clearLongPress}
                    onPointerCancel={clearLongPress}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (longPressFiredRef.current) {
                        longPressFiredRef.current = false;
                        return;
                      }
                      if (
                        (lastPointerTypeRef.current === "touch" ||
                          lastPointerTypeRef.current === "pen") &&
                        !isTrashView &&
                        !multiSelectActive &&
                        !e.ctrlKey &&
                        !e.metaKey &&
                        !e.shiftKey
                      ) {
                        onOpenFolder(folder);
                        return;
                      }
                      onSelectItem(
                        { type: "folder", id: folder.id },
                        { ctrlKey: e.ctrlKey || e.metaKey, shiftKey: e.shiftKey }
                      );
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (!isTrashView) onOpenFolder(folder);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!isSelected) {
                        onSelectItem({ type: "folder", id: folder.id });
                      }
                      onContextMenuFolder(folder, e.clientX, e.clientY);
                    }}
                    className={`ui-ripple-host theme-surface group relative flex min-h-[82px] w-full items-center gap-2.5 rounded-[var(--theme-radius)] border px-3 py-2.5 pr-9 text-left select-none hover:bg-[var(--surface-hover)] ${
                      isDraggingSelf ? "opacity-45" : "tile-interactive"
                    }`}
                    style={{
                      backgroundColor:
                        isDropTarget || isSelected
                          ? "var(--surface-selected)"
                          : "var(--bg-elevated)",
                      borderColor:
                        isDropTarget || isSelected
                          ? "var(--accent)"
                          : "var(--border-subtle)",
                    }}
                  >
                    <span className="shrink-0 transition-transform group-hover:-translate-y-0.5 group-active:translate-y-0">
                      <FolderIcon
                        size={30}
                        empty={isEmpty}
                        selected={isSelected}
                        dropTarget={isDropTarget}
                        tabColor={folder.tabColor}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-words text-[13.5px] font-semibold leading-[1.25] text-[var(--text-primary)]">
                        {folder.name}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1 text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                        {isLocked && (
                          isUnlocked ? (
                            <UnlockGlyph size={11} className="shrink-0 text-[var(--accent)]" />
                          ) : (
                            <LockGlyph size={11} className="shrink-0 text-[var(--accent)]" />
                          )
                        )}
                        <span>
                          {totalChildCount === 0
                            ? "Empty"
                            : `${totalChildCount} ${totalChildCount === 1 ? "item" : "items"}`}
                        </span>
                      </span>
                    </div>
                    {multiSelectActive && isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute right-2 bottom-2 flex h-4 w-4 items-center justify-center rounded-full"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }}
                      >
                        <CheckGlyph size={10} />
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Actions for folder ${folder.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      onContextMenuFolder(folder, r.right, r.bottom);
                    }}
                    className="absolute top-0.5 right-0.5 z-10 flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <MoreHorizontalGlyph size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {notes.length > 0 && (
        <section aria-label="Notes">
          {showSectionLabels && (
            <div className="mb-3 flex items-baseline gap-2">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                Notes
              </h2>
              <span className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                {notes.length}
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {notes.map((note) => {
              const isSelected = isSelectedItem("note", note.id);
              const isDraggingSelf = isBeingDragged("note", note.id);
              const isLocked = Boolean(note.isLocked || note.inheritedLockFolderId);
              const isUnlocked =
                unlockedNoteIds.has(note.id) ||
                (note.inheritedLockFolderId !== null &&
                  unlockedFolderIds.has(note.inheritedLockFolderId));
              const showLockShield = isLocked && !isUnlocked;
              const isPen = !showLockShield && isPenNoteContent(note.content);
              const penPreview = isPen ? getCachedPenPreview(note) : null;
              const coverUrl = penPreview?.cover
                ? resolveNoteCoverUrl(penPreview.cover)
                : null;
              const summary =
                showLockShield || isPen ? null : getCachedNotePreview(note);
              const hasBookCover = Boolean(!showLockShield && isPen && penPreview && coverUrl);
              const isFullPagePenCard = Boolean(
                isPen && penPreview && !hasBookCover && !showLockShield
              );
              const isShelfVisualCard = hasBookCover || isFullPagePenCard;
              const pageRatio = penPreview
                ? Math.max(0.55, Math.min(1.6, penPreview.width / Math.max(1, penPreview.height)))
                : 960 / 1358;
              const isBlankPenPage = Boolean(
                penPreview &&
                  penPreview.paths.length === 0 &&
                  penPreview.texts.length === 0 &&
                  penPreview.images.length === 0 &&
                  !penPreview.pdfBgAttId
              );

              return (
                <div key={note.id} className="relative">
                  <button
                    type="button"
                    data-grid-item="true"
                    data-item-type="note"
                    data-item-id={note.id}
                    aria-pressed={isSelected}
                    aria-label={`Note ${note.title}${note.isPinned ? ", pinned" : ""}${
                      note.isFavorite ? ", favorite" : ""
                    }${note.attachmentCount > 0 ? ", has attachments" : ""}`}
                    onPointerDown={(e) => {
                      lastPointerTypeRef.current = e.pointerType || "mouse";
                      startTouchLongPress(e, () => {
                        onContextMenuNote(note, e.clientX, e.clientY);
                      });
                      if (isTrashView || e.button !== 0 || e.pointerType === "touch") return;
                      onStartPointerDrag(
                        makeDragPayload("note", note.id, note.title),
                        e.clientX,
                        e.clientY
                      );
                    }}
                    onPointerMove={handleTouchMoveLongPress}
                    onPointerUp={clearLongPress}
                    onPointerCancel={clearLongPress}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (longPressFiredRef.current) {
                        longPressFiredRef.current = false;
                        return;
                      }
                      if (
                        (lastPointerTypeRef.current === "touch" ||
                          lastPointerTypeRef.current === "pen") &&
                        !isTrashView &&
                        !multiSelectActive &&
                        !e.ctrlKey &&
                        !e.metaKey &&
                        !e.shiftKey
                      ) {
                        onOpenNote(note);
                        return;
                      }
                      onSelectItem(
                        { type: "note", id: note.id },
                        { ctrlKey: e.ctrlKey || e.metaKey, shiftKey: e.shiftKey }
                      );
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (!isTrashView) onOpenNote(note);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!isSelected) {
                        onSelectItem({ type: "note", id: note.id });
                      }
                      onContextMenuNote(note, e.clientX, e.clientY);
                    }}
                    className={
                      isShelfVisualCard
                        ? `ui-ripple-host group relative flex h-full w-full flex-col items-center justify-start bg-transparent p-0 text-center select-none ${
                            isDraggingSelf ? "opacity-45" : ""
                          }`
                        : `ui-ripple-host theme-surface group relative flex h-full min-h-[154px] w-full flex-col justify-between gap-2.5 rounded-[var(--theme-radius)] border p-3 text-left select-none hover:bg-[var(--surface-hover)] ${
                            isDraggingSelf ? "opacity-45" : "tile-interactive"
                          }`
                    }
                    style={
                      isShelfVisualCard
                        ? { contain: "layout paint" }
                        : {
                            backgroundColor: isSelected
                              ? "var(--surface-selected)"
                              : "var(--page-sheet-bg)",
                            borderColor: isSelected
                              ? "var(--accent)"
                              : note.isPinned
                                ? "color-mix(in srgb, var(--accent) 45%, var(--border-subtle))"
                                : "var(--border-subtle)",
                            contain: "layout paint",
                          }
                    }
                  >
                    {hasBookCover && penPreview && coverUrl ? (
                      <>
                        <div
                          className="relative mx-auto h-[156px] sm:h-[168px] w-fit max-w-full overflow-hidden rounded-r-[10px] rounded-l-[3px] transition-transform duration-150 group-hover:-translate-y-0.5"
                          style={{
                            boxShadow: isSelected
                              ? "0 0 0 2px var(--bg-canvas), 0 0 0 4px var(--accent), 0 10px 22px -6px rgba(0,0,0,0.42)"
                              : "0 10px 22px -6px rgba(0,0,0,0.42), 0 2px 6px rgba(0,0,0,0.22)",
                          }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={coverUrl}
                            alt=""
                            className="pointer-events-none block h-full w-auto max-w-full object-contain"
                            loading="lazy"
                            decoding="async"
                          />
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 left-0 w-3"
                            style={{
                              background:
                                "linear-gradient(to right, rgba(0,0,0,0.36) 0%, rgba(0,0,0,0.08) 48%, rgba(255,255,255,0.14) 64%, transparent 100%)",
                            }}
                          />
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 right-0 w-[1.5px]"
                            style={{
                              backgroundColor: "rgba(255,255,255,0.14)",
                            }}
                          />
                          {(penPreview.pageCount > 1 || penPreview.audioCount > 0) && (
                            <div className="pointer-events-none absolute right-1.5 bottom-1.5 flex items-center gap-1">
                              {penPreview.audioCount > 0 && (
                                <span
                                  className="inline-flex h-4 items-center gap-0.5 rounded px-1 text-[9.5px] font-semibold"
                                  style={{
                                    backgroundColor: "color-mix(in srgb, var(--bg-elevated) 88%, transparent)",
                                    color: "var(--accent)",
                                  }}
                                >
                                  <MicGlyph size={9} />
                                </span>
                              )}
                              {penPreview.pageCount > 1 && (
                                <span
                                  className="rounded px-1.5 text-[9.5px] font-semibold tabular-nums"
                                  style={{
                                    backgroundColor: "color-mix(in srgb, var(--bg-elevated) 88%, transparent)",
                                    color: "var(--text-primary)",
                                  }}
                                >
                                  {penPreview.pageCount}p
                                </span>
                              )}
                            </div>
                          )}
                          {multiSelectActive && isSelected && (
                            <span
                              aria-hidden="true"
                              className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full"
                              style={{
                                backgroundColor: "var(--accent)",
                                color: "var(--accent-fg)",
                              }}
                            >
                              <CheckGlyph size={10} />
                            </span>
                          )}
                        </div>

                        <div className="mt-2 w-full px-7 text-center">
                          <span className="line-clamp-2 break-words text-[13.5px] font-semibold leading-[1.3] text-[var(--text-primary)]">
                            {note.title}
                          </span>
                          <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                            <span className="tabular-nums">
                              {formatShortDate(note.deletedAt ?? note.updatedAt)}
                            </span>
                            {isLocked && isUnlocked && (
                              <UnlockGlyph size={11} className="text-[var(--accent)]" />
                            )}
                            {note.isPinned && (
                              <PinGlyph size={11} filled className="text-[var(--accent)]" />
                            )}
                            {note.isFavorite && (
                              <StarGlyph size={11} filled className="text-[var(--accent)]" />
                            )}
                            <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[var(--accent)]">
                              <StylusPenGlyph size={11} />
                              <span>Pen</span>
                            </span>
                            {note.attachmentCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 tabular-nums">
                                <PaperclipGlyph size={11} />
                                <span>{note.attachmentCount}</span>
                              </span>
                            )}
                            {note.tags.length > 0 && (
                              <span className="max-w-[78px] truncate text-[10.5px] font-medium text-[var(--accent)]">
                                #{note.tags[0]}
                              </span>
                            )}
                          </div>
                        </div>
                      </>
                    ) : isFullPagePenCard && penPreview ? (
                      <>
                        <div className="flex h-[156px] w-full items-center justify-center sm:h-[168px]">
                          <div
                            className={`relative transition-transform duration-150 group-hover:-translate-y-0.5 ${
                              pageRatio <= 1 ? "h-full max-w-full" : "max-h-full w-full"
                            }`}
                            style={{ aspectRatio: String(pageRatio) }}
                          >
                            {penPreview.pageCount > 1 && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 translate-x-[3px] translate-y-[3px] rounded-[6px] border"
                                style={{
                                  borderColor: "var(--border-subtle)",
                                  backgroundColor: "var(--bg-elevated)",
                                }}
                              />
                            )}
                            <div
                              className="relative h-full w-full overflow-hidden rounded-[6px] border"
                              style={{
                                borderColor: isSelected
                                  ? "var(--accent)"
                                  : "var(--border-subtle)",
                                backgroundColor: penPreview.pdfBgAttId
                                  ? "#ffffff"
                                  : penPreview.paperColor || "var(--pen-paper)",
                                boxShadow: isSelected
                                  ? "0 0 0 2px var(--bg-canvas), 0 0 0 4px var(--accent), 0 8px 18px -6px rgba(0,0,0,0.28)"
                                  : "0 8px 18px -8px rgba(0,0,0,0.24), 0 2px 5px rgba(0,0,0,0.12)",
                              }}
                            >
                              <PenPagePreviewSvg preview={penPreview} />
                              {isBlankPenPage && (
                                <span className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1 text-[10.5px] font-medium text-[var(--text-secondary)]">
                                  <StylusPenGlyph size={11} className="text-[var(--accent)]" />
                                  <span>Blank note</span>
                                </span>
                              )}
                              {(penPreview.pageCount > 1 || penPreview.audioCount > 0) && (
                                <div className="pointer-events-none absolute right-1.5 bottom-1.5 flex items-center gap-1">
                                  {penPreview.audioCount > 0 && (
                                    <span
                                      className="inline-flex h-4 items-center gap-0.5 rounded px-1 text-[9.5px] font-semibold"
                                      style={{
                                        backgroundColor:
                                          "color-mix(in srgb, var(--bg-elevated) 88%, transparent)",
                                        color: "var(--accent)",
                                      }}
                                    >
                                      <MicGlyph size={9} />
                                    </span>
                                  )}
                                  {penPreview.pageCount > 1 && (
                                    <span
                                      className="rounded px-1.5 text-[9.5px] font-semibold tabular-nums"
                                      style={{
                                        backgroundColor:
                                          "color-mix(in srgb, var(--bg-elevated) 88%, transparent)",
                                        color: "var(--text-primary)",
                                      }}
                                    >
                                      {penPreview.pageCount}p
                                    </span>
                                  )}
                                </div>
                              )}
                              {multiSelectActive && isSelected && (
                                <span
                                  aria-hidden="true"
                                  className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full"
                                  style={{
                                    backgroundColor: "var(--accent)",
                                    color: "var(--accent-fg)",
                                  }}
                                >
                                  <CheckGlyph size={10} />
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2 w-full px-7 text-center">
                          <span className="line-clamp-2 break-words text-[13.5px] font-semibold leading-[1.3] text-[var(--text-primary)]">
                            {note.title}
                          </span>
                          <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                            <span className="tabular-nums">
                              {formatShortDate(note.deletedAt ?? note.updatedAt)}
                            </span>
                            {isLocked && isUnlocked && (
                              <UnlockGlyph size={11} className="text-[var(--accent)]" />
                            )}
                            {note.isPinned && (
                              <PinGlyph size={11} filled className="text-[var(--accent)]" />
                            )}
                            {note.isFavorite && (
                              <StarGlyph size={11} filled className="text-[var(--accent)]" />
                            )}
                            <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[var(--accent)]">
                              <StylusPenGlyph size={11} />
                              <span>Pen</span>
                            </span>
                            {note.attachmentCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 tabular-nums">
                                <PaperclipGlyph size={11} />
                                <span>{note.attachmentCount}</span>
                              </span>
                            )}
                            {note.tags.length > 0 && (
                              <span className="max-w-[78px] truncate text-[10.5px] font-medium text-[var(--accent)]">
                                #{note.tags[0]}
                              </span>
                            )}
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex items-start gap-1.5 pr-10">
                            <span className="line-clamp-2 break-words text-[14px] font-semibold leading-[1.3] text-[var(--text-primary)]">
                              {note.title}
                            </span>
                          </div>

                          {showLockShield ? (
                            <div className="flex items-center gap-1.5 pt-2 text-[12px] font-medium text-[var(--text-secondary)]">
                              <LockGlyph size={13} className="shrink-0 text-[var(--accent)]" />
                              <span>Locked note</span>
                            </div>
                          ) : summary && summary.preview ? (
                            <p className="line-clamp-3 break-words text-[12px] leading-[1.45] text-[var(--text-secondary)]">
                              {summary.preview}
                            </p>
                          ) : summary && summary.hasSketch ? (
                            <p className="inline-flex items-center gap-1.5 pt-1 text-[12px] font-medium text-[var(--text-secondary)]">
                              <StylusPenGlyph size={13} className="shrink-0 text-[var(--accent)]" />
                              <span>Handwritten sketch</span>
                            </p>
                          ) : (
                            <p className="pt-1 text-[12px] italic text-[var(--text-secondary)] opacity-75">
                              Empty note
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t pt-2 text-[11px] text-[var(--text-secondary)]" style={{ borderColor: "var(--border-subtle)" }}>
                          <span className="tabular-nums">
                            {formatShortDate(note.deletedAt ?? note.updatedAt)}
                          </span>
                          <span className="flex items-center gap-1.5">
                            {isLocked && isUnlocked && (
                              <UnlockGlyph size={11} className="text-[var(--accent)]" />
                            )}
                            {note.isPinned && (
                              <PinGlyph size={11} filled className="text-[var(--accent)]" />
                            )}
                            {note.isFavorite && (
                              <StarGlyph size={11} filled className="text-[var(--accent)]" />
                            )}
                            {(isPen || summary?.hasSketch) && (
                              <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[var(--accent)]">
                                <StylusPenGlyph size={11} />
                                {isPen && <span>Pen</span>}
                              </span>
                            )}
                            {summary && summary.tasksTotal > 0 && (
                              <span className="inline-flex items-center gap-0.5 tabular-nums">
                                <ChecklistGlyph size={11} />
                                <span>
                                  {summary.tasksDone}/{summary.tasksTotal}
                                </span>
                              </span>
                            )}
                            {note.attachmentCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 tabular-nums">
                                <PaperclipGlyph size={11} />
                                <span>{note.attachmentCount}</span>
                              </span>
                            )}
                            {note.tags.length > 0 && (
                              <span className="max-w-[78px] truncate text-[10.5px] font-medium text-[var(--accent)]">
                                #{note.tags[0]}
                              </span>
                            )}
                          </span>
                        </div>

                        {multiSelectActive && isSelected && (
                          <span
                            aria-hidden="true"
                            className="absolute right-2 bottom-2 flex h-4 w-4 items-center justify-center rounded-full"
                            style={{
                              backgroundColor: "var(--accent)",
                              color: "var(--accent-fg)",
                            }}
                          >
                            <CheckGlyph size={10} />
                          </span>
                        )}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Actions for note ${note.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      onContextMenuNote(note, r.right, r.bottom);
                    }}
                    className={
                      isShelfVisualCard
                        ? "absolute -right-1 -bottom-1 z-10 flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                        : "absolute top-0.5 right-0.5 z-10 flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    }
                  >
                    <MoreHorizontalGlyph size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

export const FileGrid = memo(FileGridInner);
