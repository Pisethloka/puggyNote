"use client";

import { useEffect, useRef, useState } from "react";
import { NOTE_COVER_PRESETS, resolveNoteCoverUrl } from "@/lib/note-covers";
import type { SketchPaperBg } from "@/lib/sketch";

type NoteStyleCategory = "basic" | "academic";
type NoteStyleSection = "cover" | "page";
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
      <rect width="120" height="156" fill="var(--pen-paper)" />
      {bg === "ruled" && (
        <g>
          <g stroke="var(--text-secondary)" strokeWidth="1.05" strokeOpacity="0.52">
            {Array.from({ length: 10 }, (_, i) => {
              const y = 20 + i * 13;
              return <line key={y} x1="0" y1={y} x2="120" y2={y} />;
            })}
          </g>
          <line
            x1="22"
            y1="0"
            x2="22"
            y2="156"
            stroke="var(--accent)"
            strokeWidth="1.2"
            strokeOpacity="0.65"
          />
        </g>
      )}
      {bg === "ruled-narrow" && (
        <g>
          <g stroke="var(--text-secondary)" strokeWidth="0.95" strokeOpacity="0.52">
            {Array.from({ length: 16 }, (_, i) => {
              const y = 14 + i * 8.5;
              return <line key={y} x1="0" y1={y} x2="120" y2={y} />;
            })}
          </g>
          <line
            x1="22"
            y1="0"
            x2="22"
            y2="156"
            stroke="var(--accent)"
            strokeWidth="1.2"
            strokeOpacity="0.65"
          />
        </g>
      )}
      {bg === "grid" && (
        <g stroke="var(--text-secondary)" strokeWidth="1" strokeOpacity="0.48">
          {Array.from({ length: 7 }, (_, i) => {
            const x = (i + 1) * 15;
            return <line key={`x-${x}`} x1={x} y1="0" x2={x} y2="156" />;
          })}
          {Array.from({ length: 9 }, (_, i) => {
            const y = (i + 1) * 15;
            return <line key={`y-${y}`} x1="0" y1={y} x2="120" y2={y} />;
          })}
        </g>
      )}
      {bg === "grid-small" && (
        <g stroke="var(--text-secondary)" strokeWidth="0.85" strokeOpacity="0.46">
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
          <g stroke="var(--text-secondary)" strokeWidth="0.95" strokeOpacity="0.48">
            {Array.from({ length: 8 }, (_, i) => {
              const y = 35 + i * 11;
              return <line key={y} x1="36" y1={y} x2="120" y2={y} />;
            })}
            <line x1="0" y1="135" x2="120" y2="135" />
            <line x1="0" y1="146" x2="120" y2="146" />
          </g>
          <g stroke="var(--accent)" strokeWidth="1.35" strokeOpacity="0.72">
            <line x1="0" y1="24" x2="120" y2="24" />
            <line x1="36" y1="24" x2="36" y2="124" />
            <line x1="0" y1="124" x2="120" y2="124" />
          </g>
        </g>
      )}
      {bg === "music" && (
        <g stroke="var(--text-secondary)" strokeWidth="1" strokeOpacity="0.58">
          {[18, 52, 86, 120].map((topY) => {
            const staffBottom = topY + 4 * 4.6;
            return (
              <g key={topY}>
                {[0, 1, 2, 3, 4].map((lineIdx) => {
                  const y = topY + lineIdx * 4.6;
                  return <line key={`${topY}-${lineIdx}`} x1="10" y1={y} x2="110" y2={y} />;
                })}
                <line x1="10" y1={topY} x2="10" y2={staffBottom} />
                <line x1="110" y1={topY} x2="110" y2={staffBottom} />
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}

interface PenNoteStyleModalProps {
  open: boolean;
  currentBg: SketchPaperBg;
  currentCover?: string;
  pageCount: number;
  onUploadCover?: (file: File) => Promise<string | null>;
  onCancel: () => void;
  onApply: (result: {
    bg: SketchPaperBg;
    scope: NoteStyleScope;
    cover?: string;
  }) => void;
}

export function PenNoteStyleModal({
  open,
  currentBg,
  currentCover,
  pageCount,
  onUploadCover,
  onCancel,
  onApply,
}: PenNoteStyleModalProps) {
  const [activeSection, setActiveSection] = useState<NoteStyleSection>("page");
  const [draftBg, setDraftBg] = useState<SketchPaperBg>(currentBg);
  const [draftCover, setDraftCover] = useState<string | undefined>(currentCover);
  const [category, setCategory] = useState<NoteStyleCategory>(() =>
    currentBg === "cornell" || currentBg === "music" ? "academic" : "basic"
  );
  const [scope, setScope] = useState<NoteStyleScope>("page");
  const [uploadingCover, setUploadingCover] = useState<boolean>(false);
  const coverUploadInputRef = useRef<HTMLInputElement>(null);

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
  const draftCoverUrl = resolveNoteCoverUrl(draftCover);
  const isCustomCover = Boolean(draftCover?.startsWith("att:") && draftCoverUrl);

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !onUploadCover) return;
    setUploadingCover(true);
    try {
      const nextCover = await onUploadCover(file);
      if (nextCover) {
        setDraftCover(nextCover);
      }
    } finally {
      setUploadingCover(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3"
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
        className="surface-pop flex max-h-[calc(100dvh-28px)] w-[404px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-3xl border shadow-2xl"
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

        {/* Top Dual Preview Cards: Add cover + Page */}
        <div className="grid grid-cols-2 gap-3 px-5 pb-3">
          <button
            type="button"
            onClick={() => setActiveSection("cover")}
            aria-pressed={activeSection === "cover"}
            className="flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 transition-colors"
            style={{
              backgroundColor:
                activeSection === "cover" ? "var(--surface-selected)" : "var(--bg-chrome)",
              borderColor:
                activeSection === "cover" ? "var(--accent)" : "var(--border-subtle)",
            }}
          >
            {draftCoverUrl ? (
              <div className="relative flex h-[106px] w-fit max-w-full items-center justify-center overflow-hidden rounded-r-md rounded-l-[2px] shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={draftCoverUrl}
                  alt="Selected notebook cover"
                  className="block h-full w-auto max-w-full object-contain"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-2"
                  style={{
                    background:
                      "linear-gradient(to right, rgba(0,0,0,0.4), rgba(255,255,255,0.16), transparent)",
                  }}
                />
              </div>
            ) : (
              <div
                className="flex h-[106px] w-[78px] items-center justify-center overflow-hidden rounded-lg border shadow-md"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-canvas)",
                }}
              >
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-full border"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-secondary)",
                  }}
                >
                  <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <path d="M12 5v14" />
                    <path d="M5 12h14" />
                  </svg>
                </span>
              </div>
            )}
            <span
              className="text-[12.5px] font-semibold"
              style={{
                color:
                  activeSection === "cover" ? "var(--text-primary)" : "var(--text-secondary)",
              }}
            >
              {draftCoverUrl ? "Cover" : "Add cover"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("page")}
            aria-pressed={activeSection === "page"}
            className="flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 transition-colors"
            style={{
              backgroundColor:
                activeSection === "page" ? "var(--surface-selected)" : "var(--bg-chrome)",
              borderColor:
                activeSection === "page" ? "var(--accent)" : "var(--border-subtle)",
            }}
          >
            <div
              className="h-[106px] w-[78px] overflow-hidden rounded-lg border shadow-md"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <PaperPreviewGraphic bg={draftBg} />
            </div>
            <span
              className="text-[12.5px] font-semibold"
              style={{
                color:
                  activeSection === "page" ? "var(--text-primary)" : "var(--text-secondary)",
              }}
            >
              Page
            </span>
          </button>
        </div>

        {/* Lower Selector Area */}
        <div
          className="smooth-scroll-pane flex-1 overflow-y-auto border-t px-5 pt-3 pb-4"
          style={{
            backgroundColor: "var(--bg-chrome)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {activeSection === "cover" ? (
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Cover Designs
                </span>
                {onUploadCover && (
                  <>
                    <input
                      ref={coverUploadInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleCoverFileChange}
                    />
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => coverUploadInputRef.current?.click()}
                      className="min-h-[32px] rounded-full border px-3 text-[12px] font-semibold transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--accent)",
                      }}
                    >
                      {uploadingCover ? "Uploading..." : "Upload photo"}
                    </button>
                  </>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setDraftCover(undefined)}
                  aria-pressed={!draftCover}
                  className="group flex flex-col items-center gap-1.5 text-center"
                >
                  <div
                    className="flex h-[124px] w-[86px] flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed transition-transform group-active:scale-[0.97]"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: !draftCover ? "var(--accent)" : "var(--border-subtle)",
                    }}
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5 text-[var(--text-muted)]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="8" />
                      <path d="m7.5 16.5 9-9" />
                    </svg>
                  </div>
                  <span
                    className="text-[11.5px] font-medium leading-tight"
                    style={{
                      color: !draftCover ? "var(--accent)" : "var(--text-secondary)",
                    }}
                  >
                    No cover
                  </span>
                </button>

                {isCustomCover && draftCoverUrl && (
                  <button
                    type="button"
                    onClick={() => setDraftCover(draftCover)}
                    aria-pressed
                    className="group flex flex-col items-center gap-1.5 text-center"
                  >
                    <div
                      className="relative flex h-[124px] w-fit max-w-full items-center justify-center overflow-hidden rounded-r-lg rounded-l-[2px] shadow-sm transition-transform group-active:scale-[0.97]"
                      style={{
                        boxShadow: "0 0 0 2px var(--bg-chrome), 0 0 0 4px var(--accent)",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={draftCoverUrl}
                        alt="Custom uploaded cover"
                        className="block h-full w-auto max-w-full object-contain"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-0 w-1.5"
                        style={{
                          background:
                            "linear-gradient(to right, rgba(0,0,0,0.34), rgba(255,255,255,0.14), transparent)",
                        }}
                      />
                    </div>
                    <span
                      className="text-[11.5px] font-medium leading-tight"
                      style={{ color: "var(--accent)" }}
                    >
                      Custom
                    </span>
                  </button>
                )}

                {NOTE_COVER_PRESETS.map((preset) => {
                  const active = draftCover === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setDraftCover(preset.id)}
                      aria-pressed={active}
                      className="group flex flex-col items-center gap-1.5 text-center"
                    >
                      <div
                        className="relative flex h-[124px] w-fit max-w-full items-center justify-center overflow-hidden rounded-r-lg rounded-l-[2px] shadow-sm transition-transform group-active:scale-[0.97]"
                        style={{
                          boxShadow: active
                            ? "0 0 0 2px var(--bg-chrome), 0 0 0 4px var(--accent)"
                            : undefined,
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={preset.src}
                          alt={preset.label}
                          className="block h-full w-auto max-w-full object-contain"
                          loading="lazy"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-0 w-1.5"
                          style={{
                            background:
                              "linear-gradient(to right, rgba(0,0,0,0.34), rgba(255,255,255,0.14), transparent)",
                          }}
                        />
                      </div>
                      <span
                        className="text-[11.5px] font-medium leading-tight"
                        style={{
                          color: active ? "var(--accent)" : "var(--text-secondary)",
                        }}
                      >
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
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
                      All {pageCount}
                    </button>
                  </div>
                )}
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
                          boxShadow: active
                            ? "0 0 0 2px color-mix(in srgb, var(--accent) 30%, transparent)"
                            : undefined,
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
          )}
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
            onClick={() => onApply({ bg: draftBg, scope, cover: draftCover })}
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
