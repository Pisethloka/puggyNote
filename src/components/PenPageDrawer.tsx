"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  CloseGlyph,
  CopyGlyph,
  FileDocGlyph,
  PlusGlyph,
  SearchGlyph,
  StarGlyph,
  TrashGlyph,
} from "@/components/icons/UiGlyphs";
import {
  PEN_NOTE_DEFAULT_WIDTH,
  SKETCH_COLORS,
  type SketchPage,
} from "@/lib/sketch";

interface PenPageDrawerProps {
  open: boolean;
  pages: SketchPage[];
  activePageIndex: number;
  pdfImporting: boolean;
  pdfProgressLabel: string;
  onClose: () => void;
  onSelectPage: (index: number) => void;
  onAddPage: () => void;
  onDuplicatePage: (index: number) => void;
  onDeletePage: (index: number) => void;
  onMovePage: (index: number, dir: -1 | 1) => void;
  onToggleBookmark?: (index: number) => void;
  onImportPdfFile: (file: File) => void;
}

const COLOR_MAP = Object.fromEntries(
  SKETCH_COLORS.map((c) => [c.id, `var(${c.cssVar}, ${c.fallback})`])
);

export function PenPageDrawer({
  open,
  pages,
  activePageIndex,
  pdfImporting,
  pdfProgressLabel,
  onClose,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onMovePage,
  onToggleBookmark,
  onImportPdfFile,
}: PenPageDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "bookmarked">("all");

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pages
      .map((page, index) => ({ page, index }))
      .filter(({ page, index }) => {
        if (filterMode === "bookmarked" && !page.bookmarked) return false;
        if (!q) return true;
        if (`page ${index + 1}`.includes(q)) return true;
        if (page.bookmarkLabel?.toLowerCase().includes(q)) return true;
        if (page.pdfBg?.label?.toLowerCase().includes(q)) return true;
        if (page.texts?.some((t) => t.text.toLowerCase().includes(q))) return true;
        if (page.stickies?.some((s) => s.text.toLowerCase().includes(q))) return true;
        return false;
      });
  }, [filterMode, pages, searchQuery]);

  const bookmarkedCount = useMemo(
    () => pages.filter((p) => p.bookmarked).length,
    [pages]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ backgroundColor: "rgba(10, 12, 16, 0.45)" }}
      role="dialog"
      aria-modal="true"
      aria-label="Pages and PDF Slides"
    >
      <div className="flex-1" onClick={onClose} />
      <aside
        className="flex h-full w-[min(340px,90vw)] flex-col border-l shadow-2xl"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
        }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div>
            <h2 className="text-sm font-semibold">Pages ({pages.length})</h2>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Tap to jump, reorder, or import PDF slides
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pages drawer"
            className="flex h-11 w-11 items-center justify-center rounded-xl"
            style={{ color: "var(--text-secondary)" }}
          >
            <CloseGlyph size={16} />
          </button>
        </div>

        <div
          className="space-y-2 border-b px-3 py-2.5"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div
            className="flex min-h-[38px] items-center gap-2 rounded-xl border px-2.5"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-canvas)",
            }}
          >
            <SearchGlyph size={14} className="shrink-0 text-[var(--text-secondary)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search text, stickies, labels..."
              aria-label="Search pages in note"
              className="w-full bg-transparent text-xs outline-none"
              style={{ color: "var(--text-primary)" }}
            />
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${pages.length})` },
                { id: "bookmarked", label: `Bookmarked (${bookmarkedCount})` },
              ] as const
            ).map((tab) => {
              const active = filterMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilterMode(tab.id)}
                  className="min-h-[32px] rounded-full border px-2.5 text-[11px] font-semibold"
                  style={{
                    borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                    backgroundColor: active
                      ? "var(--surface-selected)"
                      : "var(--bg-canvas)",
                    color: active ? "var(--accent)" : "var(--text-secondary)",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
          {filteredEntries.length === 0 ? (
            <p
              className="rounded-xl border px-3 py-6 text-center text-xs"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
                backgroundColor: "var(--bg-canvas)",
              }}
            >
              {filterMode === "bookmarked"
                ? "No bookmarked pages yet. Tap the star icon on any page."
                : "No pages match that search."}
            </p>
          ) : (
            filteredEntries.map(({ page, index }) => {
              const isActive = index === activePageIndex;
              const pageW = page.w ?? PEN_NOTE_DEFAULT_WIDTH;
              const pageH = page.h;
              const isLandscape = pageW > pageH;
              return (
                <div
                  key={page.id}
                  className="rounded-xl border p-2.5 transition-colors"
                  style={{
                    borderColor: isActive ? "var(--accent)" : "var(--border-subtle)",
                    backgroundColor: isActive
                      ? "var(--surface-selected)"
                      : "var(--bg-canvas)",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPage(index);
                      onClose();
                    }}
                    className="flex w-full items-center gap-3 text-left"
                  >
                    <div
                      className={`relative shrink-0 overflow-hidden rounded-lg border ${
                        isLandscape ? "h-[56px] w-[78px]" : "h-24 w-[68px]"
                      }`}
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: page.pdfBg?.attId
                          ? "#ffffff"
                          : page.paperColor || "var(--pen-paper)",
                      }}
                    >
                      {page.pdfBg?.attId && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`/api/attachments/${page.pdfBg.attId}`}
                          alt=""
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                      )}
                      <svg
                        viewBox={`0 0 ${pageW} ${pageH}`}
                        preserveAspectRatio="xMidYMin meet"
                        className="relative h-full w-full"
                      >
                        {page.strokes.slice(0, 28).map((st, sIdx) => {
                          if (st.p.length === 0) return null;
                          const d =
                            st.p.length === 1
                              ? `M ${st.p[0][0]} ${st.p[0][1]} l 1 1`
                              : st.p
                                  .filter(
                                    (_, pIdx) =>
                                      pIdx === 0 ||
                                      pIdx === st.p.length - 1 ||
                                      pIdx % 4 === 0
                                  )
                                  .map(
                                    ([x, y], pIdx) =>
                                      `${pIdx === 0 ? "M" : "L"} ${Math.round(x)} ${Math.round(y)}`
                                  )
                                  .join(" ");
                          return (
                            <path
                              key={sIdx}
                              d={d}
                              fill="none"
                              stroke={COLOR_MAP[st.c] ?? "currentColor"}
                              strokeWidth={Math.max(4, st.s * 1.4)}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              opacity={st.t === "hl" ? 0.35 : 0.92}
                            />
                          );
                        })}
                      </svg>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold">Page {index + 1}</span>
                        {page.pdfBg?.attId && (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                            style={{
                              backgroundColor: "var(--bg-elevated)",
                              color: "var(--text-secondary)",
                            }}
                          >
                            PDF #{page.pdfBg.page}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                        {page.strokes.length} stroke{page.strokes.length === 1 ? "" : "s"}
                        {page.stickies && page.stickies.length > 0
                          ? `, ${page.stickies.length} sticky`
                          : ""}
                      </p>
                      {page.bookmarkLabel && (
                        <p className="mt-0.5 truncate text-[10.5px] font-medium text-[var(--accent)]">
                          {page.bookmarkLabel}
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
                    {onToggleBookmark && (
                      <button
                        type="button"
                        aria-label={
                          page.bookmarked
                            ? `Remove bookmark from page ${index + 1}`
                            : `Bookmark page ${index + 1}`
                        }
                        aria-pressed={Boolean(page.bookmarked)}
                        onClick={() => onToggleBookmark(index)}
                        className="mr-auto flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border px-2"
                        style={{
                          borderColor: page.bookmarked
                            ? "var(--accent)"
                            : "var(--border-subtle)",
                          backgroundColor: page.bookmarked
                            ? "var(--surface-selected)"
                            : "var(--bg-elevated)",
                          color: page.bookmarked
                            ? "var(--accent)"
                            : "var(--text-secondary)",
                        }}
                      >
                        <StarGlyph size={13} filled={Boolean(page.bookmarked)} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onMovePage(index, -1)}
                      disabled={index === 0}
                      className="min-h-[36px] rounded-lg border px-2 text-[11px] font-medium disabled:opacity-35"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      onClick={() => onMovePage(index, 1)}
                      disabled={index === pages.length - 1}
                      className="min-h-[36px] rounded-lg border px-2 text-[11px] font-medium disabled:opacity-35"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicatePage(index)}
                      aria-label={`Duplicate page ${index + 1}`}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg border px-2 text-[11px] font-medium"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      <CopyGlyph size={12} />
                      <span>Clone</span>
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeletePage(index)}
                        aria-label={`Delete page ${index + 1}`}
                        className="flex min-h-[36px] items-center justify-center rounded-lg border px-2 text-[11px]"
                        style={{
                          borderColor: "var(--border-subtle)",
                          backgroundColor: "var(--bg-elevated)",
                          color: "var(--danger)",
                        }}
                      >
                        <TrashGlyph size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div
          className="space-y-2 border-t p-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onImportPdfFile(file);
            }}
          />

          <button
            type="button"
            onClick={onAddPage}
            disabled={pdfImporting}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold disabled:opacity-50"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
            }}
          >
            <PlusGlyph size={14} />
            <span>Add Blank Page</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={pdfImporting}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold disabled:opacity-60"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-contrast, #ffffff)",
            }}
          >
            <FileDocGlyph size={15} />
            <span>{pdfImporting ? pdfProgressLabel || "Importing PDF..." : "Import PDF Slides"}</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
