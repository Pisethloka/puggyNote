"use client";

import { useEffect, useState } from "react";
import type { SketchPaperBg } from "@/lib/sketch";

type NoteStyleCategory = "basic" | "academic";
export type NoteStyleScope = "page" | "all";

interface StyleCardMeta {
  id: SketchPaperBg;
  label: string;
  category: NoteStyleCategory;
}

const STYLE_CARDS: StyleCardMeta[] = [
  { id: "plain", label: "Blank page", category: "basic" },
  { id: "ruled", label: "Lined", category: "basic" },
  { id: "ruled-narrow", label: "Lined (narrow)", category: "basic" },
  { id: "grid", label: "Grid", category: "basic" },
  { id: "grid-small", label: "Grid (small)", category: "basic" },
  { id: "cornell", label: "Cornell", category: "academic" },
  { id: "music", label: "Music", category: "academic" },
];

function PaperPreviewGraphic({ bg }: { bg: SketchPaperBg }) {
  return (
    <svg
      viewBox="0 0 120 156"
      className="h-full w-full"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <rect width="120" height="156" fill="var(--bg-canvas)" />
      {bg === "ruled" && (
        <g stroke="var(--text-muted)" strokeWidth="1" strokeOpacity="0.42">
          {Array.from({ length: 10 }, (_, i) => {
            const y = 18 + i * 13;
            return <line key={y} x1="0" y1={y} x2="120" y2={y} />;
          })}
          <line x1="22" y1="0" x2="22" y2="156" stroke="var(--accent)" strokeOpacity="0.45" />
        </g>
      )}
      {bg === "ruled-narrow" && (
        <g stroke="var(--text-muted)" strokeWidth="0.9" strokeOpacity="0.42">
          {Array.from({ length: 15 }, (_, i) => {
            const y = 14 + i * 9;
            return <line key={y} x1="0" y1={y} x2="120" y2={y} />;
          })}
          <line x1="22" y1="0" x2="22" y2="156" stroke="var(--accent)" strokeOpacity="0.45" />
        </g>
      )}
      {bg === "grid" && (
        <g stroke="var(--text-muted)" strokeWidth="0.9" strokeOpacity="0.38">
          {Array.from({ length: 8 }, (_, i) => {
            const x = (i + 1) * 14;
            return <line key={`x-${x}`} x1={x} y1="0" x2={x} y2="156" />;
          })}
          {Array.from({ length: 10 }, (_, i) => {
            const y = (i + 1) * 14;
            return <line key={`y-${y}`} x1="0" y1={y} x2="120" y2={y} />;
          })}
        </g>
      )}
      {bg === "grid-small" && (
        <g stroke="var(--text-muted)" strokeWidth="0.8" strokeOpacity="0.36">
          {Array.from({ length: 12 }, (_, i) => {
            const x = (i + 1) * 9.5;
            return <line key={`x-${x}`} x1={x} y1="0" x2={x} y2="156" />;
          })}
          {Array.from({ length: 15 }, (_, i) => {
            const y = (i + 1) * 9.5;
            return <line key={`y-${y}`} x1="0" y1={y} x2="120" y2={y} />;
          })}
        </g>
      )}
      {bg === "cornell" && (
        <g>
          <g stroke="var(--text-muted)" strokeWidth="0.9" strokeOpacity="0.36">
            {Array.from({ length: 8 }, (_, i) => {
              const y = 32 + i * 11;
              return <line key={y} x1="34" y1={y} x2="120" y2={y} />;
            })}
          </g>
          <g stroke="var(--accent)" strokeWidth="1.2" strokeOpacity="0.65">
            <line x1="0" y1="22" x2="120" y2="22" />
            <line x1="34" y1="22" x2="34" y2="126" />
            <line x1="0" y1="126" x2="120" y2="126" />
          </g>
        </g>
      )}
      {bg === "music" && (
        <g stroke="var(--text-muted)" strokeWidth="0.9" strokeOpacity="0.45">
          {[18, 52, 86, 120].map((topY) =>
            [0, 1, 2, 3, 4].map((lineIdx) => {
              const y = topY + lineIdx * 4.5;
              return <line key={`${topY}-${lineIdx}`} x1="10" y1={y} x2="110" y2={y} />;
            })
          )}
        </g>
      )}
    </svg>
  );
}

interface PenNoteStyleModalProps {
  open: boolean;
  currentBg: SketchPaperBg;
  pageCount: number;
  onCancel: () => void;
  onApply: (bg: SketchPaperBg, scope: NoteStyleScope) => void;
}

export function PenNoteStyleModal({
  open,
  currentBg,
  pageCount,
  onCancel,
  onApply,
}: PenNoteStyleModalProps) {
  const [draftBg, setDraftBg] = useState<SketchPaperBg>(currentBg);
  const [category, setCategory] = useState<NoteStyleCategory>(() =>
    currentBg === "cornell" || currentBg === "music" ? "academic" : "basic"
  );
  const [scope, setScope] = useState<NoteStyleScope>("page");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel, open]);

  if (!open) return null;

  const visibleTemplates = STYLE_CARDS.filter((item) => item.category === category);
  const selectedLabel =
    STYLE_CARDS.find((item) => item.id === draftBg)?.label ?? "Page";

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Note style"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="surface-pop flex max-h-[calc(100dvh-28px)] w-[392px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl border shadow-2xl"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <h2 className="text-[17px] font-semibold tracking-tight">Note style</h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close note style dialog"
            className="flex h-9 w-9 items-center justify-center rounded-full border text-sm transition-colors hover:bg-[var(--surface-hover)]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--text-secondary)",
            }}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        {/* Top Selected Page Preview Card */}
        <div className="px-5 pb-3">
          <div
            className="flex items-center gap-4 rounded-2xl border p-3.5"
            style={{
              backgroundColor: "var(--bg-chrome)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div
              className="h-[104px] w-[80px] shrink-0 overflow-hidden rounded-lg border shadow-md"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <PaperPreviewGraphic bg={draftBg} />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Page template
                </p>
                <p className="truncate text-[15px] font-semibold">{selectedLabel}</p>
              </div>
              {pageCount > 1 && (
                <div
                  className="inline-flex rounded-full border p-0.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setScope("page")}
                    className="rounded-full px-2.5 py-1 transition-colors"
                    style={{
                      backgroundColor: scope === "page" ? "var(--surface-selected)" : "transparent",
                      color: scope === "page" ? "var(--text-primary)" : "var(--text-secondary)",
                    }}
                  >
                    This page
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope("all")}
                    className="rounded-full px-2.5 py-1 transition-colors"
                    style={{
                      backgroundColor: scope === "all" ? "var(--surface-selected)" : "transparent",
                      color: scope === "all" ? "var(--text-primary)" : "var(--text-secondary)",
                    }}
                  >
                    All {pageCount} pages
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Lower Category Tabs + Template Grid */}
        <div
          className="smooth-scroll-pane flex-1 overflow-y-auto border-t px-5 pt-3 pb-4"
          style={{
            backgroundColor: "var(--bg-chrome)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="mb-3 flex items-center gap-1.5">
            {(
              [
                { id: "basic", label: "Basic" },
                { id: "academic", label: "Academic" },
              ] as const
            ).map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  aria-pressed={active}
                  className="min-h-[34px] rounded-full px-3.5 text-[13px] font-semibold transition-colors"
                  style={{
                    backgroundColor: active ? "var(--surface-selected)" : "transparent",
                    color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-3">
            {visibleTemplates.map((tpl) => {
              const active = draftBg === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setDraftBg(tpl.id)}
                  aria-pressed={active}
                  className="group flex flex-col items-center gap-1.5 text-center"
                >
                  <div
                    className="aspect-[3/4] w-full overflow-hidden rounded-xl border-2 shadow-sm transition-transform group-active:scale-[0.97]"
                    style={{
                      borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                      boxShadow: active ? "0 0 0 2px color-mix(in srgb, var(--accent) 30%, transparent)" : undefined,
                    }}
                  >
                    <PaperPreviewGraphic bg={tpl.id} />
                  </div>
                  <span
                    className="text-[11.5px] font-medium leading-tight"
                    style={{
                      color: active ? "var(--accent)" : "var(--text-secondary)",
                    }}
                  >
                    {tpl.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Apply */}
        <div
          className="border-t px-5 py-2.5"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <button
            type="button"
            onClick={() => onApply(draftBg, scope)}
            className="min-h-[42px] w-full rounded-xl text-[14px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
            style={{ color: "var(--accent)" }}
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
