"use client";

import React, { useRef } from "react";
import { TrashGlyph } from "@/components/icons/UiGlyphs";
import {
  STICKY_NOTE_COLORS,
  type SketchPage,
  type SketchStickyColor,
  type SketchStickyNote,
} from "@/lib/sketch";

export interface StickyPageLayout {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface PenStickyNotesLayerProps {
  pages: SketchPage[];
  layouts: StickyPageLayout[];
  effectiveScale: number;
  panX: number;
  offsetY: number;
  scrollY: number;
  readOnly: boolean;
  onUpdateSticky: (pageIndex: number, sticky: SketchStickyNote, pushHistory: boolean) => void;
  onDeleteSticky: (pageIndex: number, stickyId: string) => void;
}

function getStickyPalette(color: SketchStickyColor) {
  return STICKY_NOTE_COLORS.find((c) => c.id === color) ?? STICKY_NOTE_COLORS[0];
}

export function PenStickyNotesLayer({
  pages,
  layouts,
  effectiveScale,
  panX,
  offsetY,
  scrollY,
  readOnly,
  onUpdateSticky,
  onDeleteSticky,
}: PenStickyNotesLayerProps) {
  const dragRef = useRef<{
    pageIndex: number;
    stickyId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    orig: SketchStickyNote;
    pageW: number;
    pageH: number;
    moved: boolean;
  } | null>(null);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {layouts.map((layout) => {
        const page = pages[layout.index];
        if (!page?.stickies || page.stickies.length === 0) return null;

        return page.stickies.map((sticky) => {
          const pal = getStickyPalette(sticky.color);
          const screenX = panX + (layout.left + sticky.x) * effectiveScale;
          const screenY = offsetY + (layout.top + sticky.y) * effectiveScale - scrollY;
          const screenW = sticky.collapsed
            ? Math.max(38, 46 * effectiveScale)
            : Math.max(176, sticky.w * effectiveScale);
          const screenH = sticky.collapsed
            ? Math.max(38, 46 * effectiveScale)
            : Math.max(108, sticky.h * effectiveScale);

          const startDrag = (e: React.PointerEvent<HTMLElement>) => {
            if (readOnly) return;
            e.preventDefault();
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
            dragRef.current = {
              pageIndex: layout.index,
              stickyId: sticky.id,
              startClientX: e.clientX,
              startClientY: e.clientY,
              origX: sticky.x,
              origY: sticky.y,
              orig: { ...sticky },
              pageW: layout.width,
              pageH: layout.height,
              moved: false,
            };
          };

          const moveDrag = (e: React.PointerEvent<HTMLElement>) => {
            const drag = dragRef.current;
            if (!drag || drag.stickyId !== sticky.id) return;
            e.preventDefault();
            e.stopPropagation();
            const dx = (e.clientX - drag.startClientX) / Math.max(0.25, effectiveScale);
            const dy = (e.clientY - drag.startClientY) / Math.max(0.25, effectiveScale);
            const nx = Math.round(
              Math.max(8, Math.min(drag.pageW - (sticky.collapsed ? 48 : sticky.w) - 8, drag.origX + dx))
            );
            const ny = Math.round(
              Math.max(8, Math.min(drag.pageH - (sticky.collapsed ? 48 : sticky.h) - 8, drag.origY + dy))
            );
            if (!drag.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
              drag.moved = true;
              onUpdateSticky(drag.pageIndex, { ...sticky, x: nx, y: ny }, true);
            } else if (drag.moved) {
              onUpdateSticky(drag.pageIndex, { ...sticky, x: nx, y: ny }, false);
            }
          };

          const endDrag = (e: React.PointerEvent<HTMLElement>) => {
            e.stopPropagation();
            dragRef.current = null;
          };

          if (sticky.collapsed) {
            return (
              <button
                key={sticky.id}
                type="button"
                aria-label="Expand sticky note"
                title={sticky.text || "Sticky note"}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  startDrag(e);
                }}
                onPointerMove={moveDrag}
                onPointerUp={(e) => {
                  const wasMoved = dragRef.current?.moved;
                  endDrag(e);
                  if (!wasMoved) {
                    onUpdateSticky(layout.index, { ...sticky, collapsed: false }, true);
                  }
                }}
                className="pointer-events-auto absolute flex items-center justify-center rounded-lg border-2 shadow-md transition-transform hover:scale-105"
                style={{
                  left: `${screenX}px`,
                  top: `${screenY}px`,
                  width: `${screenW}px`,
                  height: `${screenH}px`,
                  backgroundColor: pal.bg,
                  borderColor: pal.border,
                  color: pal.ink,
                }}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z" />
                  <path d="M15 3v6h6" />
                </svg>
              </button>
            );
          }

          return (
            <div
              key={sticky.id}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute flex flex-col overflow-hidden rounded-xl border shadow-lg"
              style={{
                left: `${screenX}px`,
                top: `${screenY}px`,
                width: `${screenW}px`,
                height: `${screenH}px`,
                backgroundColor: pal.bg,
                borderColor: pal.border,
                color: pal.ink,
              }}
            >
              {/* Drag header */}
              <div
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className="flex h-8 shrink-0 touch-none cursor-grab items-center justify-between gap-1 border-b px-1.5"
                style={{
                  borderColor: `color-mix(in srgb, ${pal.border} 65%, transparent)`,
                  backgroundColor: `color-mix(in srgb, ${pal.border} 18%, ${pal.bg})`,
                }}
              >
                <div className="flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
                  {STICKY_NOTE_COLORS.map((c) => {
                    const active = c.id === sticky.color;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-label={`Sticky color ${c.label}`}
                        onClick={() =>
                          onUpdateSticky(layout.index, { ...sticky, color: c.id }, true)
                        }
                        className="h-4 w-4 rounded-full border"
                        style={{
                          backgroundColor: c.bg,
                          borderColor: active ? "#1c1b1a" : c.border,
                          borderWidth: active ? "2px" : "1px",
                        }}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center gap-0.5" onPointerDown={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    aria-label="Collapse sticky note"
                    title="Collapse sticky note"
                    onClick={() =>
                      onUpdateSticky(layout.index, { ...sticky, collapsed: true }, true)
                    }
                    className="flex h-6 w-6 items-center justify-center rounded hover:bg-black/10"
                    style={{ color: pal.ink }}
                  >
                    <svg
                      viewBox="0 0 16 16"
                      width="12"
                      height="12"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M3 8h10" />
                    </svg>
                  </button>
                  {!readOnly && (
                    <button
                      type="button"
                      aria-label="Delete sticky note"
                      title="Delete sticky note"
                      onClick={() => onDeleteSticky(layout.index, sticky.id)}
                      className="flex h-6 w-6 items-center justify-center rounded hover:bg-black/10"
                      style={{ color: "#8f1d28" }}
                    >
                      <TrashGlyph size={11} />
                    </button>
                  )}
                </div>
              </div>

              <textarea
                value={sticky.text}
                readOnly={readOnly}
                placeholder="Write a margin note..."
                aria-label="Sticky note text"
                onChange={(e) =>
                  onUpdateSticky(
                    layout.index,
                    { ...sticky, text: e.target.value },
                    false
                  )
                }
                className="min-h-0 flex-1 resize-none bg-transparent p-2 text-[12.5px] leading-snug outline-none placeholder:text-[#57534e]"
                style={{ color: pal.ink }}
              />
            </div>
          );
        });
      })}
    </div>
  );
}
