"use client";

import React, { useEffect, useState } from "react";
import { CloseGlyph, CopyGlyph, OcrTextGlyph } from "@/components/icons/UiGlyphs";
import { looksLikeMathExpression } from "@/lib/math-solver";

interface PenOcrModalProps {
  open: boolean;
  loading: boolean;
  progress: number;
  statusLabel?: string;
  initialText: string;
  error: string | null;
  onClose: () => void;
  onSaveForSearch: (text: string) => void;
  onInsertOnPage?: (text: string) => void;
  onSolveMath?: (text: string) => void;
  onCreateTextNote: ((text: string) => Promise<void> | void) | null;
}

export function PenOcrModal({
  open,
  loading,
  progress,
  statusLabel,
  initialText,
  error,
  onClose,
  onSaveForSearch,
  onInsertOnPage,
  onSolveMath,
  onCreateTextNote,
}: PenOcrModalProps) {
  const [draftOverride, setDraftOverride] = useState<{
    source: string;
    value: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [creatingNote, setCreatingNote] = useState(false);

  const text =
    draftOverride && draftOverride.source === initialText
      ? draftOverride.value
      : initialText;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable inside restricted contexts
    }
  };

  const handleCreateNote = async () => {
    if (!onCreateTextNote || !text.trim() || creatingNote) return;
    setCreatingNote(true);
    try {
      await onCreateTextNote(text.trim());
      onClose();
    } finally {
      setCreatingNote(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(10, 12, 16, 0.56)" }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Handwriting to Text"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border p-4 shadow-2xl"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
        }}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <OcrTextGlyph size={18} />
            <h2 className="text-sm font-semibold">Handwriting to Text (OCR)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close OCR dialog"
            className="flex h-11 w-11 items-center justify-center rounded-xl transition-colors"
            style={{ color: "var(--text-secondary)" }}
          >
            <CloseGlyph size={16} />
          </button>
        </div>

        {loading ? (
          <div
            className="flex flex-col items-center justify-center rounded-xl border px-4 py-10 text-center"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <p className="text-sm font-medium">
              {statusLabel || "Reading handwriting..."} {progress}%
            </p>
            <div
              className="mt-3 h-2 w-full max-w-xs overflow-hidden rounded-full"
              style={{ backgroundColor: "var(--bg-elevated)" }}
            >
              <div
                className="h-full transition-all duration-200"
                style={{
                  width: `${Math.max(8, progress)}%`,
                  backgroundColor: "var(--accent)",
                }}
              />
            </div>
          </div>
        ) : error ? (
          <div
            className="rounded-xl border px-3 py-3 text-xs"
            style={{
              borderColor: "var(--danger)",
              color: "var(--danger)",
              backgroundColor: "var(--bg-canvas)",
            }}
          >
            {error}
          </div>
        ) : (
          <>
            <textarea
              value={text}
              onChange={(e) =>
                setDraftOverride({ source: initialText, value: e.target.value })
              }
              rows={8}
              placeholder="No readable handwriting detected yet. Try clearer spacing or draw larger strokes."
              className="w-full rounded-xl border p-3 text-sm leading-relaxed outline-none"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            />

            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!text.trim()}
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium disabled:opacity-40"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--text-primary)",
                }}
              >
                <CopyGlyph size={14} />
                <span>{copied ? "Copied" : "Copy Text"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSaveForSearch(text.trim());
                  onClose();
                }}
                className="min-h-[44px] rounded-xl border px-3 text-xs font-medium"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--text-primary)",
                }}
              >
                Save to Search Index
              </button>

              {onSolveMath && looksLikeMathExpression(text) && (
                <button
                  type="button"
                  onClick={() => {
                    onSolveMath(text.trim());
                    onClose();
                  }}
                  className="min-h-[44px] rounded-xl border px-3 text-xs font-semibold"
                  style={{
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--surface-selected)",
                    color: "var(--accent)",
                  }}
                >
                  Solve Math
                </button>
              )}

              {onInsertOnPage && (
                <button
                  type="button"
                  onClick={() => {
                    if (!text.trim()) return;
                    onInsertOnPage(text.trim());
                    onClose();
                  }}
                  disabled={!text.trim()}
                  className="min-h-[44px] rounded-xl px-3.5 text-xs font-semibold disabled:opacity-40"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-fg, #ffffff)",
                  }}
                >
                  Insert on Page
                </button>
              )}

              {onCreateTextNote && (
                <button
                  type="button"
                  onClick={handleCreateNote}
                  disabled={!text.trim() || creatingNote}
                  className={
                    onInsertOnPage
                      ? "min-h-[44px] rounded-xl border px-3 text-xs font-medium disabled:opacity-40"
                      : "min-h-[44px] rounded-xl px-3.5 text-xs font-semibold disabled:opacity-40"
                  }
                  style={
                    onInsertOnPage
                      ? {
                          borderColor: "var(--border-subtle)",
                          backgroundColor: "var(--bg-elevated)",
                          color: "var(--text-primary)",
                        }
                      : {
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-contrast, #ffffff)",
                        }
                  }
                >
                  {creatingNote ? "Creating..." : "New Note"}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
