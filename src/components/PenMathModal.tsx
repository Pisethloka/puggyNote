"use client";

import React, { useEffect, useMemo, useState } from "react";
import { getLoadedKatex, loadKatex, renderLatexToHtml } from "@/lib/math-render";
import { CloseGlyph, CopyGlyph } from "@/components/icons/UiGlyphs";
import { solveMathText } from "@/lib/math-solver";

interface PenMathModalProps {
  open: boolean;
  initialExpression: string;
  onClose: () => void;
  onInsertOnPage: (formattedText: string) => void;
}

const QUICK_KEYS = [
  { label: "+", value: " + " },
  { label: "-", value: " - " },
  { label: "×", value: " * " },
  { label: "÷", value: " / " },
  { label: "=", value: " = " },
  { label: "x²", value: "^2" },
  { label: "√", value: "sqrt(" },
  { label: "π", value: "pi" },
  { label: "(", value: "(" },
  { label: ")", value: ")" },
];

export function PenMathModal({
  open,
  initialExpression,
  onClose,
  onInsertOnPage,
}: PenMathModalProps) {
  const [expr, setExpr] = useState(initialExpression);
  const [copied, setCopied] = useState(false);
  const [katexReady, setKatexReady] = useState<boolean>(() =>
    Boolean(getLoadedKatex())
  );

  useEffect(() => {
    if (!open || getLoadedKatex()) return;
    let cancelled = false;
    void loadKatex()
      .then(() => {
        if (!cancelled) setKatexReady(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, open]);

  const solution = useMemo(() => solveMathText(expr), [expr]);

  const latexInputHtml = useMemo(() => {
    const katexApi = katexReady ? getLoadedKatex() : null;
    if (!katexApi || !solution.latexInput) return "";
    try {
      return renderLatexToHtml(katexApi, solution.latexInput, false);
    } catch {
      return "";
    }
  }, [katexReady, solution.latexInput]);

  const latexResultHtml = useMemo(() => {
    const katexApi = katexReady ? getLoadedKatex() : null;
    if (!katexApi || !solution.ok || !solution.latexResult) return "";
    try {
      return renderLatexToHtml(katexApi, solution.latexResult, true);
    } catch {
      return "";
    }
  }, [katexReady, solution.latexResult, solution.ok]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!solution.ok) return;
    try {
      await navigator.clipboard.writeText(`${solution.normalized} => ${solution.resultText}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Offline Math Solver"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="surface-pop flex max-h-[calc(100dvh-28px)] w-full max-w-md flex-col overflow-hidden rounded-3xl border shadow-2xl"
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
            <h2 className="text-[15px] font-semibold">Math Solver (Offline)</h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Arithmetic, fractions, trig, percentages, linear &amp; quadratic equations
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close math solver"
            className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[var(--surface-hover)]"
            style={{ color: "var(--text-secondary)" }}
          >
            <CloseGlyph size={16} />
          </button>
        </div>

        <div className="smooth-scroll-pane space-y-3 overflow-y-auto p-4">
          <div>
            <label
              htmlFor="pen-math-input"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]"
            >
              Expression or Equation
            </label>
            <input
              id="pen-math-input"
              type="text"
              value={expr}
              onChange={(e) => setExpr(e.target.value)}
              placeholder="e.g. 2x + 5 = 17  or  3/4 + 2/5"
              autoFocus
              className="min-h-[44px] w-full rounded-xl border px-3 font-mono text-sm outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_KEYS.map((k) => (
              <button
                key={k.label}
                type="button"
                onClick={() => setExpr((prev) => `${prev}${k.value}`)}
                className="min-h-[36px] min-w-[38px] rounded-lg border px-2 font-mono text-xs font-semibold hover:bg-[var(--surface-hover)]"
                style={{
                  backgroundColor: "var(--bg-chrome)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-primary)",
                }}
              >
                {k.label}
              </button>
            ))}
          </div>

          <div
            className="rounded-2xl border p-3.5"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: solution.ok ? "var(--accent)" : "var(--border-subtle)",
            }}
          >
            {latexInputHtml && (
              <div
                className="mb-2 overflow-x-auto text-center text-sm text-[var(--text-secondary)]"
                dangerouslySetInnerHTML={{ __html: latexInputHtml }}
              />
            )}
            {solution.ok ? (
              <>
                <div
                  className="overflow-x-auto py-1 text-center text-lg font-semibold"
                  dangerouslySetInnerHTML={{ __html: latexResultHtml }}
                />
                {solution.steps.length > 0 && (
                  <div
                    className="mt-2.5 space-y-1 border-t pt-2.5 text-[11.5px] text-[var(--text-secondary)]"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    {solution.steps.map((step, i) => (
                      <p key={i}>
                        {i + 1}. {step}
                      </p>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <p className="text-center text-xs text-[var(--text-secondary)]">
                {solution.error || "Enter an expression to solve."}
              </p>
            )}
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <button
            type="button"
            onClick={handleCopy}
            disabled={!solution.ok}
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium disabled:opacity-40"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <CopyGlyph size={14} />
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!solution.ok) return;
              onInsertOnPage(`${solution.normalized}\n=> ${solution.resultText}`);
              onClose();
            }}
            disabled={!solution.ok}
            className="min-h-[42px] rounded-xl px-4 text-xs font-semibold disabled:opacity-40"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg, #ffffff)",
            }}
          >
            Insert Answer on Page
          </button>
        </div>
      </div>
    </div>
  );
}
