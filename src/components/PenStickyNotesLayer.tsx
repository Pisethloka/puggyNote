"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckGlyph, MoreHorizontalGlyph, TrashGlyph } from "@/components/icons/UiGlyphs";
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
  panX: number;
  offsetY: number;
  scrollY: number;
  effectiveScale: number;
  readOnly?: boolean;
  /** Newly created sticky ID to immediately open in edit mode */
  autoEditStickyId?: string | null;
  onAutoEditConsumed?: () => void;
  onDefaultColorChange?: (color: SketchStickyColor) => void;
  onUpdateSticky: (
    pageIndex: number,
    sticky: SketchStickyNote,
    pushHistory: boolean
  ) => void;
  onDeleteSticky: (pageIndex: number, stickyId: string) => void;
}

interface LocalDraft {
  pageIndex: number;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: SketchStickyColor;
  dirty: boolean;
}

function getStickyPalette(color: SketchStickyColor) {
  return (
    STICKY_NOTE_COLORS.find((c) => c.id === color) ?? STICKY_NOTE_COLORS[0]
  );
}

export function PenStickyNotesLayer({
  pages,
  layouts,
  panX,
  offsetY,
  scrollY,
  effectiveScale,
  readOnly = false,
  autoEditStickyId = null,
  onAutoEditConsumed,
  onDefaultColorChange,
  onUpdateSticky,
  onDeleteSticky,
}: PenStickyNotesLayerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, LocalDraft>>({});

  const draftsRef = useRef<Record<string, LocalDraft>>(drafts);
  const pagesRef = useRef<SketchPage[]>(pages);
  const selectedIdRef = useRef<string | null>(selectedId);
  const activeCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const dragRef = useRef<{
    mode: "move" | "resize";
    pageIndex: number;
    stickyId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    pageW: number;
    pageH: number;
    moved: boolean;
  } | null>(null);

  const commitDraftById = (stickyId: string) => {
    const draft = draftsRef.current[stickyId];
    if (!draft) return;
    if (draft.dirty) {
      const pg = pagesRef.current[draft.pageIndex];
      const base = pg?.stickies?.find((s) => s.id === stickyId);
      if (base) {
        onUpdateSticky(
          draft.pageIndex,
          {
            ...base,
            text: draft.text,
            x: draft.x,
            y: draft.y,
            w: draft.w,
            h: draft.h,
            color: draft.color,
          },
          true
        );
      }
    }
    setDrafts((prev) => {
      if (!prev[stickyId]) return prev;
      const next = { ...prev };
      delete next[stickyId];
      return next;
    });
  };

  // Keep a ref to latest commit function for outside-click listener
  const commitRef = useRef(commitDraftById);
  useEffect(() => {
    commitRef.current = commitDraftById;
  });

  // Immediately focus newly created sticky note
  useEffect(() => {
    if (!autoEditStickyId || readOnly) return;
    const timer = window.setTimeout(() => {
      setSelectedId(autoEditStickyId);
      onAutoEditConsumed?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoEditStickyId, onAutoEditConsumed, readOnly]);

  // Auto-save and stick cleanly when tapping outside active sticky
  useEffect(() => {
    if (!selectedId && !menuOpenId) return;
    const handleOutside = (e: PointerEvent) => {
      const card = activeCardRef.current;
      if (card && card.contains(e.target as Node)) return;
      const closingId = selectedIdRef.current ?? menuOpenId;
      if (closingId) {
        commitRef.current(closingId);
      }
      setMenuOpenId(null);
      setSelectedId(null);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const closingId = selectedIdRef.current ?? menuOpenId;
        if (closingId) {
          commitRef.current(closingId);
        }
        setMenuOpenId(null);
        setSelectedId(null);
      }
    };
    window.addEventListener("pointerdown", handleOutside, true);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("pointerdown", handleOutside, true);
      window.removeEventListener("keydown", handleKey);
    };
  }, [menuOpenId, selectedId]);

  const ensureDraft = (pageIndex: number, sticky: SketchStickyNote): LocalDraft => {
    return (
      draftsRef.current[sticky.id] ?? {
        pageIndex,
        text: sticky.text,
        x: sticky.x,
        y: sticky.y,
        w: sticky.w,
        h: sticky.h,
        color: sticky.color,
        dirty: false,
      }
    );
  };

  const openEdit = (pageIndex: number, sticky: SketchStickyNote) => {
    if (readOnly) return;
    if (selectedIdRef.current && selectedIdRef.current !== sticky.id) {
      commitDraftById(selectedIdRef.current);
      setMenuOpenId(null);
    }
    setDrafts((prev) => ({
      ...prev,
      [sticky.id]: ensureDraft(pageIndex, sticky),
    }));
    setSelectedId(sticky.id);
  };

  const patchLocalDraft = (
    pageIndex: number,
    sticky: SketchStickyNote,
    patch: Partial<Omit<LocalDraft, "pageIndex" | "dirty">>
  ) => {
    setDrafts((prev) => {
      const base = prev[sticky.id] ?? {
        pageIndex,
        text: sticky.text,
        x: sticky.x,
        y: sticky.y,
        w: sticky.w,
        h: sticky.h,
        color: sticky.color,
        dirty: false,
      };
      return {
        ...prev,
        [sticky.id]: { ...base, ...patch, dirty: true },
      };
    });
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {layouts.map((layout) => {
        const page = pages[layout.index];
        if (!page?.stickies || page.stickies.length === 0) return null;

        return page.stickies.map((sticky) => {
          const draft = drafts[sticky.id];
          const curX = draft ? draft.x : sticky.x;
          const curY = draft ? draft.y : sticky.y;
          const curW = draft ? draft.w : sticky.w;
          const curH = draft ? draft.h : sticky.h;
          const curColor = draft ? draft.color : sticky.color;
          const curText = draft ? draft.text : sticky.text;
          const isEditing = selectedId === sticky.id && !readOnly;
          const isMenuOpen = menuOpenId === sticky.id && !readOnly;

          const pal = getStickyPalette(curColor);
          const screenX = panX + (layout.left + curX) * effectiveScale;
          const screenY = offsetY + (layout.top + curY) * effectiveScale - scrollY;
          const screenW = sticky.collapsed
            ? Math.max(38, 44 * effectiveScale)
            : Math.max(156, curW * effectiveScale);
          const screenH = sticky.collapsed
            ? Math.max(38, 44 * effectiveScale)
            : Math.max(108, curH * effectiveScale);

          const startDrag = (
            mode: "move" | "resize",
            e: React.PointerEvent<HTMLElement>
          ) => {
            if (readOnly) return;
            e.preventDefault();
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
            dragRef.current = {
              mode,
              pageIndex: layout.index,
              stickyId: sticky.id,
              startClientX: e.clientX,
              startClientY: e.clientY,
              origX: curX,
              origY: curY,
              origW: curW,
              origH: curH,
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
            const scale = Math.max(0.25, effectiveScale);
            const dx = (e.clientX - drag.startClientX) / scale;
            const dy = (e.clientY - drag.startClientY) / scale;
            if (!drag.moved && Math.hypot(dx, dy) > 2) {
              drag.moved = true;
            }
            if (drag.mode === "move") {
              const boxW = sticky.collapsed ? 48 : drag.origW;
              const boxH = sticky.collapsed ? 48 : drag.origH;
              const nx = Math.round(
                Math.max(8, Math.min(drag.pageW - boxW - 8, drag.origX + dx))
              );
              const ny = Math.round(
                Math.max(8, Math.min(drag.pageH - boxH - 8, drag.origY + dy))
              );
              patchLocalDraft(drag.pageIndex, sticky, { x: nx, y: ny });
            } else {
              const nw = Math.round(
                Math.max(160, Math.min(drag.pageW - drag.origX - 8, drag.origW + dx))
              );
              const nh = Math.round(
                Math.max(110, Math.min(drag.pageH - drag.origY - 8, drag.origH + dy))
              );
              patchLocalDraft(drag.pageIndex, sticky, { w: nw, h: nh });
            }
          };

          const endDrag = (e: React.PointerEvent<HTMLElement>) => {
            const drag = dragRef.current;
            e.stopPropagation();
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            } catch {
              // Ignore
            }
            dragRef.current = null;
            if (drag && drag.moved && drag.stickyId === sticky.id) {
              commitDraftById(sticky.id);
            }
          };

          if (sticky.collapsed) {
            return (
              <button
                key={sticky.id}
                type="button"
                aria-label="Open sticky note"
                title={curText || "Sticky note"}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  startDrag("move", e);
                }}
                onPointerMove={moveDrag}
                onPointerUp={(e) => {
                  const wasMoved = dragRef.current?.moved;
                  endDrag(e);
                  if (!wasMoved) {
                    onUpdateSticky(
                      layout.index,
                      { ...sticky, x: curX, y: curY, collapsed: false },
                      true
                    );
                    setSelectedId(sticky.id);
                  }
                }}
                onPointerCancel={endDrag}
                className="pointer-events-auto absolute flex items-center justify-center rounded-lg border shadow-md transition-transform hover:scale-105"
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
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z" />
                  <path d="M15 3v6h6" />
                </svg>
              </button>
            );
          }

          return (
            <div
              key={sticky.id}
              ref={isEditing || isMenuOpen ? activeCardRef : undefined}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute flex flex-col rounded-xl border transition-shadow"
              style={{
                left: `${screenX}px`,
                top: `${screenY}px`,
                width: `${screenW}px`,
                height: `${screenH}px`,
                backgroundColor: pal.bg,
                borderColor: isEditing ? "var(--accent)" : pal.border,
                borderWidth: isEditing ? "1.5px" : "1px",
                color: pal.ink,
                boxShadow: isEditing
                  ? "0 8px 24px rgba(0,0,0,0.22)"
                  : "0 2px 6px rgba(0,0,0,0.12)",
                zIndex: isEditing || isMenuOpen ? 28 : 10,
              }}
            >
              {/* Calm stuck state: flat note paper, click anywhere to edit/adjust */}
              {!isEditing ? (
                <div className="group relative flex min-h-0 flex-1 flex-col">
                  <button
                    type="button"
                    aria-label={curText ? `Edit sticky note: ${curText.slice(0, 40)}` : "Edit sticky note"}
                    onClick={() => openEdit(layout.index, sticky)}
                    className="flex min-h-0 flex-1 cursor-pointer items-start overflow-hidden whitespace-pre-wrap break-words rounded-xl p-2.5 pr-8 text-left text-[12.5px] leading-snug"
                    style={{ color: pal.ink }}
                  >
                    {curText ? (
                      <span>{curText}</span>
                    ) : (
                      <span className="opacity-55">Tap to write a note</span>
                    )}
                  </button>
                  {!readOnly && (
                    <button
                      type="button"
                      aria-label="Sticky note options"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(layout.index, sticky);
                        setMenuOpenId(sticky.id);
                      }}
                      className="absolute top-1 right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md opacity-70 hover:bg-black/10 hover:opacity-100"
                      style={{ color: pal.ink }}
                    >
                      <MoreHorizontalGlyph size={14} />
                    </button>
                  )}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 bottom-0 h-3 w-3 rounded-br-xl"
                    style={{
                      background: `linear-gradient(135deg, transparent 50%, color-mix(in srgb, ${pal.border} 55%, transparent) 50%)`,
                    }}
                  />
                </div>
              ) : (
                <>
                  {/* Edit / Adjust mode: clean Move grip + single ... button */}
                  <div
                    className="relative flex h-8 shrink-0 items-center justify-between gap-1 border-b px-1.5"
                    style={{
                      borderColor: `color-mix(in srgb, ${pal.border} 65%, transparent)`,
                      backgroundColor: `color-mix(in srgb, ${pal.border} 20%, ${pal.bg})`,
                    }}
                  >
                    <button
                      type="button"
                      aria-label="Drag to move sticky note"
                      title="Drag to move"
                      onPointerDown={(e) => startDrag("move", e)}
                      onPointerMove={moveDrag}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                      className="flex h-7 cursor-grab touch-none items-center gap-1 rounded px-1.5 text-[10.5px] font-semibold active:cursor-grabbing"
                      style={{ color: pal.ink }}
                    >
                      <svg
                        viewBox="0 0 12 12"
                        width="11"
                        height="11"
                        fill="currentColor"
                        aria-hidden="true"
                        className="opacity-70"
                      >
                        <circle cx="3" cy="2.5" r="1.1" />
                        <circle cx="9" cy="2.5" r="1.1" />
                        <circle cx="3" cy="6" r="1.1" />
                        <circle cx="9" cy="6" r="1.1" />
                        <circle cx="3" cy="9.5" r="1.1" />
                        <circle cx="9" cy="9.5" r="1.1" />
                      </svg>
                      <span>Move</span>
                    </button>

                    <button
                      type="button"
                      aria-label="Sticky note options"
                      aria-expanded={isMenuOpen}
                      aria-haspopup="menu"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpenId((prev) => (prev === sticky.id ? null : sticky.id));
                      }}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md hover:bg-black/10"
                      style={{ color: pal.ink }}
                    >
                      <MoreHorizontalGlyph size={15} />
                    </button>

                    {isMenuOpen && (
                      <div
                        role="menu"
                        aria-label="Sticky note menu"
                        onPointerDown={(e) => e.stopPropagation()}
                        className="surface-pop absolute top-9 right-0 z-40 w-[204px] rounded-xl border p-2.5 shadow-xl"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-primary)",
                        }}
                      >
                        <p className="mb-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                          Color
                        </p>
                        <div className="mb-2.5 flex items-center justify-between gap-1 px-0.5">
                          {STICKY_NOTE_COLORS.map((c) => {
                            const active = c.id === curColor;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={active}
                                aria-label={c.label}
                                title={c.label}
                                onClick={() => {
                                  patchLocalDraft(layout.index, sticky, { color: c.id });
                                  onUpdateSticky(
                                    layout.index,
                                    {
                                      ...sticky,
                                      text: curText,
                                      x: curX,
                                      y: curY,
                                      w: curW,
                                      h: curH,
                                      color: c.id,
                                    },
                                    true
                                  );
                                  onDefaultColorChange?.(c.id);
                                }}
                                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-transform hover:scale-105"
                                style={{
                                  backgroundColor: c.bg,
                                  borderColor: active ? "var(--accent)" : c.border,
                                  borderWidth: active ? "2px" : "1px",
                                  color: c.ink,
                                }}
                              >
                                {active && <CheckGlyph size={12} />}
                              </button>
                            );
                          })}
                        </div>

                        <div
                          className="space-y-0.5 border-t pt-1.5"
                          style={{ borderColor: "var(--border-subtle)" }}
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              commitDraftById(sticky.id);
                              onUpdateSticky(
                                layout.index,
                                {
                                  ...sticky,
                                  text: curText,
                                  x: curX,
                                  y: curY,
                                  w: curW,
                                  h: curH,
                                  color: curColor,
                                  collapsed: true,
                                },
                                true
                              );
                              setMenuOpenId(null);
                              setSelectedId(null);
                            }}
                            className="flex min-h-[38px] w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                          >
                            <svg
                              viewBox="0 0 16 16"
                              width="13"
                              height="13"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.9"
                              strokeLinecap="round"
                              aria-hidden="true"
                            >
                              <path d="M3 8h10" />
                            </svg>
                            <span>Fold to tab</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpenId(null);
                              setSelectedId(null);
                              setDrafts((prev) => {
                                const next = { ...prev };
                                delete next[sticky.id];
                                return next;
                              });
                              onDeleteSticky(layout.index, sticky.id);
                            }}
                            className="flex min-h-[38px] w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-[12.5px] font-medium hover:bg-[var(--danger-hover-bg)]"
                            style={{ color: "var(--danger)" }}
                          >
                            <TrashGlyph size={13} />
                            <span>Delete sticky</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <textarea
                    value={curText}
                    autoFocus
                    placeholder="Write a note..."
                    aria-label="Sticky note text"
                    onChange={(e) =>
                      patchLocalDraft(layout.index, sticky, { text: e.target.value })
                    }
                    onBlur={(e) => {
                      const nextFocus = e.relatedTarget as Node | null;
                      if (nextFocus && activeCardRef.current?.contains(nextFocus)) return;
                      commitDraftById(sticky.id);
                    }}
                    className="min-h-0 flex-1 resize-none bg-transparent p-2 text-[12.5px] leading-snug outline-none placeholder:text-[#57534e]"
                    style={{ color: pal.ink }}
                  />

                  <button
                    type="button"
                    aria-label="Resize sticky note"
                    title="Drag to resize"
                    onPointerDown={(e) => startDrag("resize", e)}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    className="absolute right-0 bottom-0 flex h-6 w-6 cursor-nwse-resize touch-none items-end justify-end rounded-br-xl p-1 opacity-70 hover:opacity-100"
                    style={{ color: pal.ink }}
                  >
                    <svg
                      viewBox="0 0 10 10"
                      width="10"
                      height="10"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M9 3L3 9M9 6.5L6.5 9" />
                    </svg>
                  </button>
                </>
              )}
            </div>
          );
        });
      })}
    </div>
  );
}
