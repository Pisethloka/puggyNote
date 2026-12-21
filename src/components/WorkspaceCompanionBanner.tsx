"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { FocusStatsSummary, ThemeId } from "@/types/notes";
import type {
  AmbientSoundId,
  FocusPhase,
  PugCheerEvent,
} from "@/lib/useFocusTimer";
import { formatTimerClock } from "@/lib/useFocusTimer";
import { FocusTimer } from "@/components/FocusTimer";
import { SidebarPugRunner } from "@/components/SidebarPugRunner";
import { PuggyBrandMark } from "@/components/icons/PuggyBrandMark";
import { spawnClickRipple } from "@/lib/motion";
import {
  ChevronDownGlyph,
  PauseGlyph,
  PlayGlyph,
} from "@/components/icons/UiGlyphs";

const COMPANION_COLLAPSED_KEY = "puggy-companion-collapsed";
const COMPANION_EVENT = "puggy-companion-collapse-change";

interface WorkspaceCompanionBannerProps {
  theme: ThemeId;
  paused?: boolean;
  onOpenWardrobe?: () => void;
  focusTimer: {
    phase: FocusPhase;
    secondsLeft: number;
    progress: number;
    running: boolean;
    focusMinutes: number;
    breakMinutes: number;
    soundEnabled: boolean;
    ambientSound: AmbientSoundId;
    ambientVolume: number;
    completedSessions: number;
    focusStats: FocusStatsSummary;
    pugCheer: PugCheerEvent | null;
    onToggle: () => void;
    onReset: () => void;
    onSkip: () => void;
    onUpdateDurations: (focusMins: number, breakMins: number) => void;
    onToggleSound: () => void;
    onChangeAmbientSound: (mode: AmbientSoundId) => void;
    onChangeAmbientVolume: (vol: number) => void;
  };
}

export function WorkspaceCompanionBanner({
  theme,
  paused = false,
  onOpenWardrobe,
  focusTimer,
}: WorkspaceCompanionBannerProps) {
  const collapsed = useSyncExternalStore(
    useCallback((onStoreChange) => {
      const onStorage = (e: StorageEvent) => {
        if (e.key === COMPANION_COLLAPSED_KEY) onStoreChange();
      };
      window.addEventListener("storage", onStorage);
      window.addEventListener(COMPANION_EVENT, onStoreChange);
      return () => {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener(COMPANION_EVENT, onStoreChange);
      };
    }, []),
    () => {
      try {
        return localStorage.getItem(COMPANION_COLLAPSED_KEY) === "1";
      } catch {
        return false;
      }
    },
    () => false
  );

  const setCollapsed = useCallback((next: boolean) => {
    try {
      localStorage.setItem(COMPANION_COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage errors in restricted WebViews
    }
    window.dispatchEvent(new Event(COMPANION_EVENT));
  }, []);

  const [arrowVisible, setArrowVisible] = useState(false);
  const meadowBoxRef = useRef<HTMLDivElement>(null);
  const hideArrowTimerRef = useRef<number | null>(null);

  const revealArrowBriefly = useCallback(() => {
    setArrowVisible(true);
    if (hideArrowTimerRef.current !== null) {
      window.clearTimeout(hideArrowTimerRef.current);
    }
    hideArrowTimerRef.current = window.setTimeout(() => {
      setArrowVisible(false);
      hideArrowTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (hideArrowTimerRef.current !== null) {
        window.clearTimeout(hideArrowTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!arrowVisible) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!meadowBoxRef.current?.contains(e.target as Node)) {
        setArrowVisible(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [arrowVisible]);

  const phaseColor =
    focusTimer.phase === "focus" ? "var(--accent)" : "var(--ink-green)";
  const pct = Math.round(Math.min(1, Math.max(0, focusTimer.progress)) * 100);

  if (collapsed) {
    return (
      <section
        aria-label="Study companion summary"
        className="theme-surface mb-4 flex min-h-[48px] items-center justify-between gap-2 overflow-hidden border px-3 py-1.5"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <PuggyBrandMark size={20} className="shrink-0" />
          <span
            className="rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.04em]"
            style={{
              backgroundColor:
                focusTimer.phase === "focus"
                  ? "var(--surface-selected)"
                  : "var(--bg-chrome)",
              color: phaseColor,
              border: "1px solid var(--border-subtle)",
            }}
          >
            {focusTimer.phase === "focus" ? "Focus" : "Break"}
          </span>
          <span className="font-mono text-[15px] font-semibold text-[var(--text-primary)] tabular-nums">
            {formatTimerClock(focusTimer.secondsLeft)}
          </span>
          {focusTimer.completedSessions > 0 && (
            <span className="hidden text-[12px] text-[var(--text-secondary)] sm:inline tabular-nums">
              {focusTimer.completedSessions} done
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              spawnClickRipple(e);
              focusTimer.onToggle();
            }}
            aria-label={
              focusTimer.running ? "Pause focus timer" : "Start focus timer"
            }
            className="ui-press ui-ripple-host flex min-h-[36px] cursor-pointer items-center gap-1 rounded px-2.5 text-[12px] font-semibold"
            style={{
              backgroundColor: focusTimer.running
                ? "var(--surface-selected)"
                : "var(--accent)",
              color: focusTimer.running ? "var(--accent)" : "var(--accent-fg)",
              border: focusTimer.running
                ? "1px solid var(--accent)"
                : "1px solid transparent",
            }}
          >
            {focusTimer.running ? (
              <PauseGlyph size={12} />
            ) : (
              <PlayGlyph size={12} />
            )}
            <span>{focusTimer.running ? "Pause" : "Start"}</span>
          </button>

          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-expanded="false"
            aria-label="Expand study companion"
            title="Expand study companion"
            className="ui-press flex h-9 w-9 cursor-pointer items-center justify-center rounded border text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <ChevronDownGlyph size={14} />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Study desk companion"
      className="theme-surface relative mb-4 overflow-hidden border"
      style={{
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="flex flex-col md:grid md:grid-cols-[minmax(280px,330px)_1fr]">
        {/* Mobile shows meadow first cleanly above controls; desktop puts timer left & meadow right */}
        <div
          ref={meadowBoxRef}
          onClick={revealArrowBriefly}
          className="order-1 relative cursor-pointer border-b md:order-2 md:border-b-0 md:border-l [&>div]:h-[78px] sm:[&>div]:h-[92px] md:[&>div]:h-full"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <SidebarPugRunner
            variant="banner"
            paused={paused}
            externalCheer={focusTimer.pugCheer}
            theme={theme}
            focusPhase={focusTimer.phase}
            focusRunning={focusTimer.running}
            completedSessions={focusTimer.completedSessions}
            ambientSound={focusTimer.ambientSound}
          />
          <div
            className={`absolute right-2 top-2 z-20 flex items-center gap-1.5 transition-opacity duration-200 ${
              arrowVisible
                ? "opacity-60 hover:opacity-90 active:opacity-95"
                : "pointer-events-none opacity-0"
            }`}
          >
            {onOpenWardrobe && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setArrowVisible(false);
                  onOpenWardrobe();
                }}
                aria-hidden={!arrowVisible}
                tabIndex={arrowVisible ? 0 : -1}
                aria-label="Open companion wardrobe"
                title="Companion wardrobe"
                className="ui-press flex h-9 cursor-pointer items-center justify-center rounded border px-2.5 text-[11.5px] font-semibold"
                style={{
                  backgroundColor: "color-mix(in srgb, var(--bg-elevated) 68%, transparent)",
                  borderColor: "color-mix(in srgb, var(--border-subtle) 65%, transparent)",
                  color: "var(--text-primary)",
                }}
              >
                Wardrobe
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setArrowVisible(false);
                setCollapsed(true);
              }}
              aria-expanded="true"
              aria-hidden={!arrowVisible}
              tabIndex={arrowVisible ? 0 : -1}
              aria-label="Minimize study companion"
              title="Minimize study companion"
              className="ui-press flex h-9 w-9 cursor-pointer items-center justify-center rounded border"
              style={{
                backgroundColor: "color-mix(in srgb, var(--bg-elevated) 48%, transparent)",
                borderColor: "color-mix(in srgb, var(--border-subtle) 55%, transparent)",
                color: "var(--text-primary)",
              }}
            >
              <ChevronDownGlyph size={14} className="rotate-180" />
            </button>
          </div>
        </div>

        {/* Hairline active session seam on phone */}
        <div
          aria-hidden="true"
          className="order-2 h-[2px] w-full md:hidden"
          style={{ backgroundColor: "var(--border-subtle)" }}
        >
          <div
            className="h-full transition-[width] duration-300"
            style={{ width: `${pct}%`, backgroundColor: phaseColor }}
          />
        </div>

        <div className="order-3 md:order-1">
          <FocusTimer
            variant="banner"
            phase={focusTimer.phase}
            secondsLeft={focusTimer.secondsLeft}
            progress={focusTimer.progress}
            running={focusTimer.running}
            focusMinutes={focusTimer.focusMinutes}
            breakMinutes={focusTimer.breakMinutes}
            soundEnabled={focusTimer.soundEnabled}
            ambientSound={focusTimer.ambientSound}
            ambientVolume={focusTimer.ambientVolume}
            completedSessions={focusTimer.completedSessions}
            focusStats={focusTimer.focusStats}
            onToggle={focusTimer.onToggle}
            onReset={focusTimer.onReset}
            onSkip={focusTimer.onSkip}
            onUpdateDurations={focusTimer.onUpdateDurations}
            onToggleSound={focusTimer.onToggleSound}
            onChangeAmbientSound={focusTimer.onChangeAmbientSound}
            onChangeAmbientVolume={focusTimer.onChangeAmbientVolume}
          />
        </div>
      </div>
    </section>
  );
}
