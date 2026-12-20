"use client";

import React, { useRef } from "react";
import {
  CloseGlyph,
  CopyGlyph,
  FileDocGlyph,
  PlusGlyph,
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
  onImportPdfFile,
}: PenPageDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

        <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
          {pages.map((page, index) => {
            const isActive = index === activePageIndex;
            const pageW = page.w ?? PEN_NOTE_DEFAULT_WIDTH;
            const pageH = page.h;
            return (
              <div
                key={page.id}
                className="rounded-xl border p-2.5 transition-colors"
                style={{
                  borderColor: isActive ? "var(--accent)" : "var(--border-subtle)",
                  backgroundColor: isActive
                    ? "var(--accent-soft, rgba(164, 72, 92, 0.12))"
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
                    className="relative h-24 w-[68px] shrink-0 overflow-hidden rounded-lg border"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: page.pdfBg?.attId ? "#ffffff" : "var(--bg-elevated)",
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
                                .filter((_, pIdx) => pIdx === 0 || pIdx === st.p.length - 1 || pIdx % 4 === 0)
                                .map(([x, y], pIdx) => `${pIdx === 0 ? "M" : "L"} ${Math.round(x)} ${Math.round(y)}`)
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
                    </p>
                  </div>
                </button>

                <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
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
          })}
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
