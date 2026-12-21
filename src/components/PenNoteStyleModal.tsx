"use client";

import { useEffect, useRef, useState } from "react";
import { NOTE_COVER_PRESETS, resolveNoteCoverUrl } from "@/lib/note-covers";
import {
  PAGE_COLOR_PRESETS,
  getPaperLineColors,
  type PenPageOrientation,
  type SketchPaperBg,
} from "@/lib/sketch";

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

function PaperPreviewGraphic({
  bg,
  paperColor,
  landscape = false,
}: {
  bg: SketchPaperBg;
  paperColor?: string;
  landscape?: boolean;
}) {
  const vw = landscape ? 156 : 120;
  const vh = landscape ? 120 : 156;
  const { lineColor, accentColor } = getPaperLineColors(
    paperColor,
    "var(--text-secondary)",
    "var(--accent)"
  );
  const fill = paperColor || "var(--pen-paper)";
  const lineOpacity = paperColor ? 0.85 : 0.52;
  const accentOpacity = paperColor ? 0.95 : 0.68;

  return (
    <svg
      viewBox={`0 0 ${vw} ${vh}`}
      className="h-full w-full"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <rect width={vw} height={vh} fill={fill} />
      {bg === "ruled" && (
        <g>
          <g stroke={lineColor} strokeWidth="1.05" strokeOpacity={lineOpacity}>
            {Array.from({ length: Math.floor((vh - 20) / 13) }, (_, i) => {
              const y = 20 + i * 13;
              return <line key={y} x1="0" y1={y} x2={vw} y2={y} />;
            })}
          </g>
          <line
            x1="22"
            y1="0"
            x2="22"
            y2={vh}
            stroke={accentColor}
            strokeWidth="1.2"
            strokeOpacity={accentOpacity}
          />
        </g>
      )}
      {bg === "ruled-narrow" && (
        <g>
          <g stroke={lineColor} strokeWidth="0.95" strokeOpacity={lineOpacity}>
            {Array.from({ length: Math.floor((vh - 14) / 8.5) }, (_, i) => {
              const y = 14 + i * 8.5;
              return <line key={y} x1="0" y1={y} x2={vw} y2={y} />;
            })}
          </g>
          <line
            x1="22"
            y1="0"
            x2="22"
            y2={vh}
            stroke={accentColor}
            strokeWidth="1.2"
            strokeOpacity={accentOpacity}
          />
        </g>
      )}
      {bg === "grid" && (
        <g stroke={lineColor} strokeWidth="1" strokeOpacity={lineOpacity}>
          {Array.from({ length: Math.floor(vw / 15) }, (_, i) => {
            const x = (i + 1) * 15;
            return <line key={`x-${x}`} x1={x} y1="0" x2={x} y2={vh} />;
          })}
          {Array.from({ length: Math.floor(vh / 15) }, (_, i) => {
            const y = (i + 1) * 15;
            return <line key={`y-${y}`} x1="0" y1={y} x2={vw} y2={y} />;
          })}
        </g>
      )}
      {bg === "grid-small" && (
        <g stroke={lineColor} strokeWidth="0.85" strokeOpacity={lineOpacity}>
          {Array.from({ length: Math.floor(vw / 9.5) }, (_, i) => {
            const x = (i + 1) * 9.5;
            return <line key={`x-${x}`} x1={x} y1="0" x2={x} y2={vh} />;
          })}
          {Array.from({ length: Math.floor(vh / 9.5) }, (_, i) => {
            const y = (i + 1) * 9.5;
            return <line key={`y-${y}`} x1="0" y1={y} x2={vw} y2={y} />;
          })}
        </g>
      )}
      {bg === "cornell" && (
        <g>
          <g stroke={lineColor} strokeWidth="0.95" strokeOpacity={lineOpacity}>
            {Array.from({ length: Math.floor((vh - 58) / 11) }, (_, i) => {
              const y = 34 + i * 11;
              return <line key={y} x1="36" y1={y} x2={vw} y2={y} />;
            })}
            <line x1="0" y1={vh - 20} x2={vw} y2={vh - 20} />
            <line x1="0" y1={vh - 10} x2={vw} y2={vh - 10} />
          </g>
          <g stroke={accentColor} strokeWidth="1.35" strokeOpacity={accentOpacity}>
            <line x1="0" y1="22" x2={vw} y2="22" />
            <line x1="36" y1="22" x2="36" y2={vh - 28} />
            <line x1="0" y1={vh - 28} x2={vw} y2={vh - 28} />
          </g>
        </g>
      )}
      {bg === "music" && (
        <g stroke={lineColor} strokeWidth="1" strokeOpacity={lineOpacity}>
          {[18, 48, 78, 108]
            .filter((topY) => topY + 20 < vh)
            .map((topY) => {
              const staffBottom = topY + 4 * 4.4;
              return (
                <g key={topY}>
                  {[0, 1, 2, 3, 4].map((lineIdx) => {
                    const y = topY + lineIdx * 4.4;
                    return (
                      <line
                        key={`${topY}-${lineIdx}`}
                        x1="10"
                        y1={y}
                        x2={vw - 10}
                        y2={y}
                      />
                    );
                  })}
                  <line x1="10" y1={topY} x2="10" y2={staffBottom} />
                  <line x1={vw - 10} y1={topY} x2={vw - 10} y2={staffBottom} />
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
  currentOrientation?: PenPageOrientation;
  currentPaperColor?: string;
  currentInvertPdfDark?: boolean;
  defaultScope?: NoteStyleScope;
  pageCount: number;
  onUploadCover?: (file: File) => Promise<string | null>;
  onCancel: () => void;
  onApply: (result: {
    bg: SketchPaperBg;
    scope: NoteStyleScope;
    cover?: string;
    orientation: PenPageOrientation;
    paperColor?: string;
    invertPdfDark: boolean;
  }) => void;
}

export function PenNoteStyleModal({
  open,
  currentBg,
  currentCover,
  currentOrientation = "portrait",
  currentPaperColor,
  currentInvertPdfDark = false,
  defaultScope = "page",
  pageCount,
  onUploadCover,
  onCancel,
  onApply,
}: PenNoteStyleModalProps) {
  const [activeSection, setActiveSection] = useState<NoteStyleSection>("page");
  const [draftBg, setDraftBg] = useState<SketchPaperBg>(currentBg);
  const [draftCover, setDraftCover] = useState<string | undefined>(currentCover);
  const [draftOrientation, setDraftOrientation] =
    useState<PenPageOrientation>(currentOrientation);
  const [draftPaperColor, setDraftPaperColor] = useState<string | undefined>(
    currentPaperColor
  );
  const [draftInvertPdfDark, setDraftInvertPdfDark] =
    useState<boolean>(currentInvertPdfDark);
  const [category, setCategory] = useState<NoteStyleCategory>(() =>
    currentBg === "cornell" || currentBg === "music" ? "academic" : "basic"
  );
  const [scope, setScope] = useState<NoteStyleScope>(defaultScope);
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

  const handleCommitAndClose = () => {
    onApply({
      bg: draftBg,
      scope,
      cover: draftCover,
      orientation: draftOrientation,
      paperColor: draftPaperColor,
      invertPdfDark: draftInvertPdfDark,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) handleCommitAndClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCommitAndClose();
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
            onClick={handleCommitAndClose}
            aria-label="Close and save note style"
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
              className="flex h-[106px] items-center justify-center"
            >
              <div
                className={`overflow-hidden rounded-lg border shadow-md transition-all ${
                  draftOrientation === "landscape"
                    ? "h-[78px] w-[108px]"
                    : "h-[106px] w-[78px]"
                }`}
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <PaperPreviewGraphic
                  bg={draftBg}
                  paperColor={draftPaperColor}
                  landscape={draftOrientation === "landscape"}
                />
              </div>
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
                        className={`w-full overflow-hidden rounded-xl border-2 shadow-sm transition-transform group-active:scale-[0.97] ${
                          draftOrientation === "landscape"
                            ? "aspect-[4/3]"
                            : "aspect-[3/4]"
                        }`}
                        style={{
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          boxShadow: active
                            ? "0 0 0 2px color-mix(in srgb, var(--accent) 30%, transparent)"
                            : undefined,
                        }}
                      >
                        <PaperPreviewGraphic
                          bg={tpl.id}
                          paperColor={draftPaperColor}
                          landscape={draftOrientation === "landscape"}
                        />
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

              {/* Orientation & Page Color & Dark PDF Controls */}
              <div
                className="mt-4 space-y-3 border-t pt-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    Orientation
                  </span>
                  <div
                    className="inline-flex rounded-full border p-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    {(["portrait", "landscape"] as const).map((ori) => {
                      const active = draftOrientation === ori;
                      return (
                        <button
                          key={ori}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setDraftOrientation(ori)}
                          className="min-h-[30px] rounded-full px-3 capitalize transition-colors"
                          style={{
                            backgroundColor: active
                              ? "var(--surface-selected)"
                              : "transparent",
                            color: active
                              ? "var(--accent)"
                              : "var(--text-secondary)",
                          }}
                        >
                          {ori}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-[12px] font-semibold text-[var(--text-primary)]">
                    Page Color
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={!draftPaperColor}
                      onClick={() => setDraftPaperColor(undefined)}
                      className="min-h-[34px] rounded-full border px-2.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: !draftPaperColor
                          ? "var(--surface-selected)"
                          : "var(--bg-canvas)",
                        borderColor: !draftPaperColor
                          ? "var(--accent)"
                          : "var(--border-subtle)",
                        color: !draftPaperColor
                          ? "var(--accent)"
                          : "var(--text-secondary)",
                      }}
                    >
                      Auto
                    </button>
                    {PAGE_COLOR_PRESETS.map((preset) => {
                      const active = draftPaperColor === preset.value;
                      return (
                        <button
                          key={preset.value}
                          type="button"
                          aria-label={`Page color ${preset.label}`}
                          title={preset.label}
                          aria-pressed={active}
                          onClick={() => setDraftPaperColor(preset.value)}
                          className="h-8 w-8 rounded-full border transition-transform active:scale-95"
                          style={{
                            backgroundColor: preset.value,
                            borderColor: active
                              ? "var(--accent)"
                              : "var(--border-control)",
                            boxShadow: active
                              ? "0 0 0 2px var(--bg-chrome), 0 0 0 3.5px var(--accent)"
                              : undefined,
                          }}
                        />
                      );
                    })}
                    <label
                      title="Custom page color"
                      className="relative flex h-8 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border transition-transform active:scale-95"
                      style={{
                        borderColor:
                          draftPaperColor &&
                          !PAGE_COLOR_PRESETS.some((p) => p.value === draftPaperColor)
                            ? "var(--accent)"
                            : "var(--border-control)",
                        background:
                          draftPaperColor &&
                          !PAGE_COLOR_PRESETS.some((p) => p.value === draftPaperColor)
                            ? draftPaperColor
                            : "conic-gradient(from 0deg, #ef4444, #f59e0b, #22c55e, #3b82f6, #a855f7, #ef4444)",
                        boxShadow:
                          draftPaperColor &&
                          !PAGE_COLOR_PRESETS.some((p) => p.value === draftPaperColor)
                            ? "0 0 0 2px var(--bg-chrome), 0 0 0 3.5px var(--accent)"
                            : undefined,
                      }}
                    >
                      <input
                        type="color"
                        aria-label="Custom page color"
                        value={draftPaperColor || "#ffffff"}
                        onChange={(e) =>
                          setDraftPaperColor(e.target.value.toLowerCase())
                        }
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-[12px] font-semibold text-[var(--text-primary)]">
                      Dark Mode PDF Slides
                    </span>
                    <span className="block text-[10.5px] text-[var(--text-secondary)]">
                      Softly dims white PDFs for night reading
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftInvertPdfDark}
                    onClick={() => setDraftInvertPdfDark((v) => !v)}
                    className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors"
                    style={{
                      backgroundColor: draftInvertPdfDark
                        ? "var(--accent)"
                        : "var(--bg-canvas)",
                      borderColor: draftInvertPdfDark
                        ? "var(--accent)"
                        : "var(--border-control)",
                    }}
                  >
                    <span
                      className="h-4 w-4 rounded-full transition-transform"
                      style={{
                        backgroundColor: draftInvertPdfDark
                          ? "#ffffff"
                          : "var(--text-secondary)",
                        transform: draftInvertPdfDark
                          ? "translateX(22px)"
                          : "translateX(3px)",
                      }}
                    />
                  </button>
                </div>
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
            onClick={handleCommitAndClose}
            className="min-h-[42px] w-full rounded-xl text-[14px] font-semibold transition-colors hover:bg-[var(--surface-hover)]"
            style={{ color: "var(--accent)" }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
