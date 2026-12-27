"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { StudyFlashcard } from "@/lib/flashcards";
import { CloseGlyph, FlashcardsGlyph, ResetGlyph } from "@/components/icons/UiGlyphs";

interface FlashcardStudyModalProps {
  open: boolean;
  noteTitle: string;
  cards: StudyFlashcard[];
  onClose: () => void;
  onInsertSampleCard: () => void;
  onDeckComplete: (totalCards: number) => void;
}

export function FlashcardStudyModal({
  open,
  noteTitle,
  cards,
  onClose,
  onInsertSampleCard,
  onDeckComplete,
}: FlashcardStudyModalProps) {
  const [queue, setQueue] = useState<StudyFlashcard[]>(cards);
  const [masteredCount, setMasteredCount] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const completedNotifiedRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cardBtnRef = useRef<HTMLButtonElement>(null);

  const resetDeck = useCallback(
    (shuffle = false) => {
      const copy = [...cards];
      if (shuffle && copy.length > 1) {
        for (let i = copy.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = copy[i];
          copy[i] = copy[j];
          copy[j] = tmp;
        }
      }
      completedNotifiedRef.current = false;
      setQueue(copy);
      setMasteredCount(0);
      setFlipped(false);
    },
    [cards]
  );

  useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      resetDeck(false);
      (cardBtnRef.current ?? dialogRef.current)?.focus();
    }, 0);
    return () => {
      window.clearTimeout(t);
      prevFocused?.focus?.();
    };
  }, [open, resetDeck]);

  const currentCard = queue[0] ?? null;
  const deckDone = open && cards.length > 0 && queue.length === 0;

  const handleReviewAgain = useCallback(() => {
    if (!currentCard) return;
    setQueue((prev) => {
      if (prev.length <= 1) return prev;
      return [...prev.slice(1), prev[0]];
    });
    setFlipped(false);
  }, [currentCard]);

  const handleGotIt = useCallback(() => {
    if (!currentCard) return;
    setQueue((prev) => {
      const next = prev.slice(1);
      if (next.length === 0 && !completedNotifiedRef.current) {
        completedNotifiedRef.current = true;
        window.setTimeout(() => {
          onDeckComplete(cards.length);
        }, 0);
      }
      return next;
    });
    setMasteredCount((c) => c + 1);
    setFlipped(false);
  }, [cards.length, currentCard, onDeckComplete]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (cards.length === 0 || deckDone) return;
      if (e.key === " " || e.key === "Enter") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "BUTTON") return;
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (flipped && (e.key === "1" || e.key === "ArrowLeft")) {
        e.preventDefault();
        handleReviewAgain();
      } else if (flipped && (e.key === "2" || e.key === "ArrowRight")) {
        e.preventDefault();
        handleGotIt();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cards.length, deckDone, flipped, handleGotIt, handleReviewAgain, onClose, open]);

  if (!open) return null;

  const total = cards.length;
  const pct = total > 0 ? Math.round((masteredCount / total) * 100) : 0;

  return (
    <div className="no-print fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        className="backdrop-fade fixed inset-0 bg-black/50"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Study flashcards for ${noteTitle || "Untitled Note"}`}
        className="surface-pop relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col rounded-lg border p-5 shadow-2xl focus:outline-none"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <FlashcardsGlyph size={17} className="shrink-0 text-[var(--accent)]" />
            <h2 className="truncate text-[16px] font-bold text-[var(--text-primary)]">
              Study Flashcards
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {total > 1 && !deckDone && (
              <button
                type="button"
                onClick={() => resetDeck(true)}
                className="ui-press ui-ripple-host flex min-h-[34px] cursor-pointer items-center gap-1 rounded border px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <ResetGlyph size={13} />
                <span>Shuffle</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close flashcards"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <CloseGlyph size={15} />
            </button>
          </div>
        </div>

        {total === 0 ? (
          <div
            className="space-y-3 rounded-md border p-4"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              No flashcards detected in this note yet.
            </p>
            <p className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
              Add study pairs anywhere in your note using either format:
            </p>
            <pre
              className="rounded border p-2.5 font-mono text-[12px] text-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-chrome)",
                borderColor: "var(--border-subtle)",
              }}
            >
{`Q: What does ACID stand for?\nA: Atomicity, Consistency, Isolation, Durability\n\nPrimary Key :: Unique row identifier`}
            </pre>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onInsertSampleCard();
                  onClose();
                }}
                className="ui-press ui-ripple-host min-h-[38px] cursor-pointer rounded-md px-3.5 text-[13px] font-semibold"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                Insert Sample Card
              </button>
            </div>
          </div>
        ) : deckDone ? (
          <div
            className="space-y-3 rounded-md border p-5 text-center"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <p className="text-[16px] font-bold text-[var(--text-primary)]">
              Deck Complete
            </p>
            <p className="text-[13.5px] text-[var(--text-secondary)]">
              You reviewed all {total} flashcard{total === 1 ? "" : "s"} from {noteTitle || "this note"}.
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => resetDeck(false)}
                className="ui-press ui-ripple-host min-h-[38px] cursor-pointer rounded-md border px-3.5 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                style={{ borderColor: "var(--border-control)" }}
              >
                Study Again
              </button>
              <button
                type="button"
                onClick={onClose}
                className="ui-press ui-ripple-host min-h-[38px] cursor-pointer rounded-md px-4 text-[13px] font-semibold"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)] tabular-nums">
              <span>
                Mastered {masteredCount} of {total}
              </span>
              <span>{queue.length} left</span>
            </div>
            <div
              aria-hidden="true"
              className="h-1.5 w-full overflow-hidden rounded-[2px]"
              style={{ backgroundColor: "var(--bg-chrome)" }}
            >
              <div
                className="h-full transition-[width] duration-200"
                style={{
                  width: `${pct}%`,
                  backgroundColor: "var(--accent)",
                }}
              />
            </div>

            {currentCard && (
              <button
                ref={cardBtnRef}
                type="button"
                onClick={() => setFlipped((v) => !v)}
                aria-label={
                  flipped
                    ? "Showing answer. Click to show question."
                    : "Showing question. Click to reveal answer."
                }
                className="smooth-scroll-pane flex max-h-[48vh] min-h-[176px] w-full cursor-pointer flex-col items-start justify-between overflow-y-auto rounded-md border p-4 text-left transition-colors hover:border-[var(--accent)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: flipped ? "var(--accent)" : "var(--border-subtle)",
                }}
              >
                <span
                  className="rounded px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em]"
                  style={{
                    backgroundColor: flipped
                      ? "var(--surface-selected)"
                      : "var(--bg-chrome)",
                    color: flipped ? "var(--accent)" : "var(--text-secondary)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  {flipped ? "Answer" : "Question"}
                </span>
                <div className="my-3 w-full whitespace-pre-wrap text-[15px] font-semibold leading-relaxed text-[var(--text-primary)]">
                  {flipped ? currentCard.back : currentCard.front}
                </div>
                <span className="text-[11.5px] text-[var(--text-secondary)]">
                  {flipped ? "Click card to flip back" : "Click card or press Space to reveal"}
                </span>
              </button>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              {!flipped ? (
                <button
                  type="button"
                  onClick={() => setFlipped(true)}
                  className="min-h-[40px] flex-1 cursor-pointer rounded-md px-4 text-[13px] font-semibold"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-fg)",
                  }}
                >
                  Reveal Answer
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleReviewAgain}
                    className="min-h-[40px] flex-1 cursor-pointer rounded-md border px-3 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    style={{ borderColor: "var(--border-control)" }}
                  >
                    Review Again
                  </button>
                  <button
                    type="button"
                    onClick={handleGotIt}
                    className="min-h-[40px] flex-1 cursor-pointer rounded-md px-3 text-[13px] font-semibold"
                    style={{
                      backgroundColor: "var(--accent)",
                      color: "var(--accent-fg)",
                    }}
                  >
                    Got It
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
