"use client";

import { useEffect, useRef, useState } from "react";
import type { FocusStatsSummary } from "@/types/notes";
import type { AmbientSoundId, FocusPhase } from "@/lib/useFocusTimer";
import { formatTimerClock } from "@/lib/useFocusTimer";
import { spawnClickRipple } from "@/lib/motion";
import {
  ChevronDownGlyph,
  PauseGlyph,
  PlayGlyph,
  ResetGlyph,
  SkipForwardGlyph,
} from "@/components/icons/UiGlyphs";

interface FocusTimerProps {
  phase: FocusPhase;
  secondsLeft: number;
  progress: number;
  running: boolean;
  focusMinutes: number;
  breakMinutes: number;
  soundEnabled: boolean;
  ambientSound?: AmbientSoundId;
  ambientVolume?: number;
  completedSessions: number;
  focusStats?: FocusStatsSummary;
  variant?: "sidebar" | "banner";
  onToggle: () => void;
  onReset: () => void;
  onSkip: () => void;
  onUpdateDurations: (focusMins: number, breakMins: number) => void;
  onToggleSound: () => void;
  onChangeAmbientSound?: (mode: AmbientSoundId) => void;
  onChangeAmbientVolume?: (vol: number) => void;
}

const PRESETS: Array<{ id: string; name: string; focus: number; brk: number }> = [
  { id: "quick", name: "Quick", focus: 15, brk: 3 },
  { id: "classic", name: "Classic", focus: 25, brk: 5 },
  { id: "deep", name: "Deep", focus: 50, brk: 10 },
];

const AMBIENT_OPTIONS: Array<{ id: AmbientSoundId; label: string }> = [
  { id: "off", label: "Off" },
  { id: "rain", label: "Rain" },
  { id: "hum", label: "Warm" },
];

const RING_RADIUS = 7.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function stepDraftMinutes(raw: string, delta: number, fallback: number): string {
  const parsed = Number.parseInt(raw, 10);
  const base = Number.isFinite(parsed) ? parsed : fallback;
  const clamped = Math.min(120, Math.max(1, base + delta));
  return String(clamped);
}

function AmbientModeGlyph({ mode }: { mode: AmbientSoundId }) {
  if (mode === "rain") {
    return (
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d="M8 2C8 2 12 6.8 12 9.8a4 4 0 1 1-8 0C4 6.8 8 2 8 2Z" />
      </svg>
    );
  }
  if (mode === "hum") {
    return (
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle cx="8" cy="8" r="2.75" />
        <path d="M8 1.75v1.6" />
        <path d="M8 12.65v1.6" />
        <path d="M1.75 8h1.6" />
        <path d="M12.65 8h1.6" />
        <path d="m3.58 3.58 1.13 1.13" />
        <path d="m11.29 11.29 1.13 1.13" />
        <path d="m12.42 3.58-1.13 1.13" />
        <path d="m4.71 11.29-1.13 1.13" />
      </svg>
    );
  }
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="8" cy="8" r="5" />
      <path d="M4.5 11.5 11.5 4.5" />
    </svg>
  );
}

export function FocusTimer({
  phase,
  secondsLeft,
  progress,
  running,
  focusMinutes,
  breakMinutes,
  soundEnabled,
  ambientSound = "off",
  ambientVolume = 0.45,
  completedSessions,
  focusStats,
  variant = "sidebar",
  onToggle,
  onReset,
  onSkip,
  onUpdateDurations,
  onToggleSound,
  onChangeAmbientSound,
  onChangeAmbientVolume,
}: FocusTimerProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [focusDraft, setFocusDraft] = useState(String(focusMinutes));
  const [breakDraft, setBreakDraft] = useState(String(breakMinutes));
  const [resetSpinning, setResetSpinning] = useState(false);
  const [appliedPulse, setAppliedPulse] = useState(false);
  const [focusTick, setFocusTick] = useState<{ seq: number; dir: 1 | -1 }>({
    seq: 0,
    dir: 1,
  });
  const [breakTick, setBreakTick] = useState<{ seq: number; dir: 1 | -1 }>({
    seq: 0,
    dir: 1,
  });
  const [clockPopSeq, setClockPopSeq] = useState(0);

  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const spinTimeoutRef = useRef<number | null>(null);
  const applyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimeoutRef.current !== null) {
        window.clearTimeout(spinTimeoutRef.current);
      }
      if (applyTimeoutRef.current !== null) {
        window.clearTimeout(applyTimeoutRef.current);
      }
    };
  }, []);

  const clockString = formatTimerClock(secondsLeft);
  const [clockMinutes, clockSeconds] = clockString.split(":");
  const colonDimmed = running && secondsLeft % 2 === 1;
  const clampedProgress = Math.min(1, Math.max(0, progress));
  const ringOffset = RING_CIRCUMFERENCE * (1 - clampedProgress);
  const phaseColor = phase === "focus" ? "var(--accent)" : "var(--ink-green)";
  const ambienceLive = running && phase === "focus" && ambientSound !== "off";

  const activePresetIndex = PRESETS.findIndex(
    (p) => focusMinutes === p.focus && breakMinutes === p.brk
  );
  const activeAmbientIndex = Math.max(
    0,
    AMBIENT_OPTIONS.findIndex((o) => o.id === ambientSound)
  );
  const volumePercent = Math.round(ambientVolume * 100);
  const sliderFillPct = Math.round(((ambientVolume - 0.1) / 0.9) * 100);
  const focusParsed = Number.parseInt(focusDraft, 10);
  const focusValue = Number.isFinite(focusParsed) ? focusParsed : focusMinutes;
  const breakParsed = Number.parseInt(breakDraft, 10);
  const breakValue = Number.isFinite(breakParsed) ? breakParsed : breakMinutes;

  function commitDraftDurations(nextFocusRaw?: string, nextBreakRaw?: string) {
    const f = Number.parseInt(nextFocusRaw ?? focusDraft, 10);
    const b = Number.parseInt(nextBreakRaw ?? breakDraft, 10);
    const finalF = Number.isFinite(f) ? Math.max(1, Math.min(120, f)) : focusMinutes;
    const finalB = Number.isFinite(b) ? Math.max(1, Math.min(120, b)) : breakMinutes;
    setFocusDraft(String(finalF));
    setBreakDraft(String(finalB));
    if (finalF !== focusMinutes || finalB !== breakMinutes) {
      onUpdateDurations(finalF, finalB);
    }
    setAppliedPulse(true);
    if (applyTimeoutRef.current !== null) {
      window.clearTimeout(applyTimeoutRef.current);
    }
    applyTimeoutRef.current = window.setTimeout(() => {
      setAppliedPulse(false);
    }, 650);
  }

  function applyDrafts(e: React.FormEvent) {
    e.preventDefault();
    commitDraftDurations();
    setSettingsOpen(false);
  }

  function handleResetClick(e: React.MouseEvent<HTMLButtonElement>) {
    spawnClickRipple(e);
    onReset();
    setResetSpinning(true);
    if (spinTimeoutRef.current !== null) {
      window.clearTimeout(spinTimeoutRef.current);
    }
    spinTimeoutRef.current = window.setTimeout(() => {
      setResetSpinning(false);
    }, 380);
  }

  function handleSectionKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    if (e.key === "Escape" && settingsOpen) {
      e.stopPropagation();
      setSettingsOpen(false);
      settingsButtonRef.current?.focus();
    }
  }

  return (
    <section
      aria-label="Study Focus Timer"
      onKeyDown={handleSectionKeyDown}
      className={variant === "banner" ? "w-full" : "border-t px-2 py-2"}
      style={
        variant === "banner"
          ? undefined
          : {
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-chrome)",
            }
      }
    >
      <div
        className={`timer-instrument-card ${variant === "banner" ? "p-3" : "p-2.5"}`}
        data-running={running ? "true" : "false"}
        data-phase={phase}
        data-applied={appliedPulse ? "true" : "false"}
        style={
          variant === "banner"
            ? {
                border: "none",
                backgroundColor: "transparent",
                boxShadow: "none",
              }
            : undefined
        }
      >
        {/* Instrument top row: radial progress ring, phase badge, session milestones & settings toggle */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              aria-hidden="true"
              className="shrink-0 -rotate-90"
            >
              <circle
                cx="10"
                cy="10"
                r={RING_RADIUS}
                fill="none"
                stroke="var(--border-subtle)"
                strokeWidth="2.4"
              />
              <circle
                cx="10"
                cy="10"
                r={RING_RADIUS}
                fill="none"
                stroke={phaseColor}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={ringOffset}
                style={{
                  transition: "stroke-dashoffset 320ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
            </svg>

            <span
              className="inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.04em]"
              style={{
                backgroundColor:
                  phase === "focus" ? "var(--surface-selected)" : "var(--bg-chrome)",
                color: phaseColor,
                border: "1px solid var(--border-subtle)",
              }}
            >
              {phase === "focus" ? "Focus" : "Break"}
            </span>

            {completedSessions > 0 && (
              <span
                className="truncate text-[11px] font-medium text-[var(--text-secondary)] tabular-nums"
                title={`${completedSessions} session${completedSessions === 1 ? "" : "s"} finished today`}
              >
                {completedSessions} done
              </span>
            )}

            {ambienceLive && (
              <span
                data-ambience-live="true"
                aria-hidden="true"
                title={`Desk Ambience: ${ambientSound === "rain" ? "Rain" : "Warm"}`}
                className="inline-flex h-3 items-end gap-[2px] pl-0.5"
              >
                <span
                  className="timer-eq-bar timer-eq-bar-1 w-[2px] rounded-[1px]"
                  style={{ backgroundColor: phaseColor }}
                />
                <span
                  className="timer-eq-bar timer-eq-bar-2 w-[2px] rounded-[1px]"
                  style={{ backgroundColor: phaseColor }}
                />
                <span
                  className="timer-eq-bar timer-eq-bar-3 w-[2px] rounded-[1px]"
                  style={{ backgroundColor: phaseColor }}
                />
              </span>
            )}
          </div>

          <button
            ref={settingsButtonRef}
            type="button"
            aria-expanded={settingsOpen}
            aria-controls="focus-timer-settings-drawer"
            aria-label="Configure study timer durations"
            title="Timer settings"
            onClick={(e) => {
              spawnClickRipple(e);
              if (settingsOpen) {
                commitDraftDurations();
                setSettingsOpen(false);
              } else {
                setFocusDraft(String(focusMinutes));
                setBreakDraft(String(breakMinutes));
                setSettingsOpen(true);
              }
            }}
            className={`flex shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
              variant === "banner" ? "h-9 w-9" : "h-7 w-7"
            }`}
            style={{
              border: "none",
              backgroundColor: "transparent",
              boxShadow: "none",
              color: settingsOpen ? "var(--accent)" : "var(--text-secondary)",
            }}
          >
            <span
              aria-hidden="true"
              className="inline-flex transition-transform duration-200"
              style={{
                transform: settingsOpen ? "rotate(180deg)" : "rotate(0deg)",
              }}
            >
              <ChevronDownGlyph size={16} />
            </span>
          </button>
        </div>

        {/* Clock readout & transport controls */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div
            aria-live="off"
            className="font-mono text-[22px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums select-none"
            style={
              clockPopSeq > 0
                ? {
                    animation: `${clockPopSeq % 2 === 0 ? "timer-clock-pop-a" : "timer-clock-pop-b"} 240ms cubic-bezier(0.22, 1, 0.36, 1)`,
                  }
                : undefined
            }
          >
            <span>{clockMinutes}</span>
            <span
              className="transition-opacity duration-200"
              style={{ opacity: colonDimmed ? 0.35 : 1 }}
            >
              :
            </span>
            <span>{clockSeconds}</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={(e) => {
                spawnClickRipple(e);
                onToggle();
              }}
              aria-label={running ? "Pause focus timer" : "Start focus timer"}
              title={running ? "Pause" : "Start"}
              className={`ui-press ui-ripple-host flex cursor-pointer items-center justify-center gap-1 rounded px-2.5 text-[12px] font-semibold transition-colors ${
                variant === "banner" ? "h-9 min-w-[74px]" : "h-8 min-w-[68px]"
              }`}
              style={{
                backgroundColor: running ? "var(--surface-selected)" : "var(--accent)",
                color: running ? "var(--accent)" : "var(--accent-fg)",
                border: running ? "1px solid var(--accent)" : "1px solid transparent",
              }}
            >
              {running ? <PauseGlyph size={13} /> : <PlayGlyph size={13} />}
              <span>{running ? "Pause" : "Start"}</span>
            </button>

            <button
              type="button"
              onClick={handleResetClick}
              aria-label="Reset timer"
              title="Reset timer"
              className={`ui-press ui-ripple-host flex cursor-pointer items-center justify-center rounded border text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] ${
                variant === "banner" ? "h-9 w-9" : "h-8 w-8"
              }`}
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span
                aria-hidden="true"
                className={`inline-flex ${resetSpinning ? "timer-reset-spin" : ""}`}
              >
                <ResetGlyph size={13} />
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                spawnClickRipple(e);
                onSkip();
              }}
              aria-label={phase === "focus" ? "Finish focus session now" : "Skip break"}
              title={phase === "focus" ? "Complete session" : "Skip break"}
              className={`ui-press ui-ripple-host flex cursor-pointer items-center justify-center rounded border text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] ${
                variant === "banner" ? "h-9 w-9" : "h-8 w-8"
              }`}
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <SkipForwardGlyph size={13} />
            </button>
          </div>
        </div>

        {/* Calibrated 6px progress track with quarter-mark ticks & running sheen */}
        <div
          aria-hidden="true"
          className="relative mt-2.5 h-[6px] w-full overflow-hidden rounded-[1px]"
          style={{ backgroundColor: "var(--bg-chrome)" }}
        >
          <span
            className="pointer-events-none absolute top-0 bottom-0 left-1/4 w-px opacity-40"
            style={{ backgroundColor: "var(--border-control)" }}
          />
          <span
            className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px opacity-40"
            style={{ backgroundColor: "var(--border-control)" }}
          />
          <span
            className="pointer-events-none absolute top-0 bottom-0 left-3/4 w-px opacity-40"
            style={{ backgroundColor: "var(--border-control)" }}
          />
          <div
            className="relative h-full overflow-hidden rounded-[1px] transition-[width] duration-300"
            style={{
              width: `${Math.round(clampedProgress * 100)}%`,
              backgroundColor: phaseColor,
            }}
          >
            <div className="timer-progress-sheen" />
          </div>
        </div>

        {/* Smooth accordion drawer for durations, ambience & chime */}
        <div
          id="focus-timer-settings-drawer"
          data-open={settingsOpen ? "true" : "false"}
          aria-hidden={!settingsOpen}
          className="timer-drawer"
        >
          <div className="timer-drawer-inner">
            <form
              onSubmit={applyDrafts}
              className="space-y-2.5 border-t pt-2.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              {/* Friendly named timer preset selector with sliding indicator */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Timer Presets
                  </span>
                  <span className="text-[10px] text-[var(--text-secondary)]">
                    Pick a length
                  </span>
                </div>
                <div
                  className="relative grid grid-cols-3 rounded-xl border p-[3px]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-chrome)",
                  }}
                >
                  {activePresetIndex >= 0 && (
                    <span
                      aria-hidden="true"
                      className="timer-segment-thumb pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] rounded-lg border shadow-sm"
                      style={{
                        width: "calc((100% - 6px) / 3)",
                        transform: `translateX(${activePresetIndex * 100}%)`,
                        backgroundColor: "var(--surface-selected)",
                        borderColor: "var(--accent)",
                      }}
                    />
                  )}
                  {PRESETS.map((preset) => {
                    const active =
                      focusMinutes === preset.focus && breakMinutes === preset.brk;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        tabIndex={settingsOpen ? 0 : -1}
                        aria-pressed={active}
                        onClick={(e) => {
                          spawnClickRipple(e);
                          onUpdateDurations(preset.focus, preset.brk);
                          setFocusDraft(String(preset.focus));
                          setBreakDraft(String(preset.brk));
                          setClockPopSeq((s) => s + 1);
                        }}
                        className="ui-ripple-host relative z-10 flex min-h-[52px] cursor-pointer flex-col items-center justify-center rounded-lg px-1.5 py-1.5 leading-tight transition-colors"
                        style={{
                          color: active ? "var(--accent)" : "var(--text-secondary)",
                        }}
                      >
                        <span
                          className="text-[11.5px] font-semibold"
                          style={{
                            color: active ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          {preset.name}
                        </span>
                        <span className="mt-0.5 text-[10px] font-medium tabular-nums">
                          {preset.focus}m focus
                        </span>
                        <span className="text-[9.5px] opacity-80 tabular-nums">
                          {preset.brk}m break
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Focus & Break custom tactile steppers (no native OS spinner) */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="focus-timer-focus-minutes"
                    className="block text-[10.5px] font-medium text-[var(--text-secondary)]"
                  >
                    Focus minutes
                  </label>
                  <div
                    className="mt-1 flex h-11 items-center gap-1 rounded-xl border p-1 transition-colors focus-within:border-[var(--accent)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-chrome)",
                    }}
                  >
                    <button
                      type="button"
                      tabIndex={settingsOpen ? 0 : -1}
                      disabled={focusValue <= 1}
                      aria-label="Decrease focus minutes"
                      onClick={(e) => {
                        spawnClickRipple(e);
                        const nextF = stepDraftMinutes(focusDraft, -1, focusMinutes);
                        setFocusDraft(nextF);
                        setFocusTick((t) => ({ seq: t.seq + 1, dir: -1 }));
                        commitDraftDurations(nextF, breakDraft);
                      }}
                      className="timer-stepper-btn ui-ripple-host flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M5 12h14" />
                      </svg>
                    </button>
                    <div className="flex min-w-0 flex-1 items-center justify-center gap-0.5 overflow-hidden">
                      <input
                        id="focus-timer-focus-minutes"
                        name="focusMinutes"
                        type="number"
                        min={1}
                        max={120}
                        tabIndex={settingsOpen ? 0 : -1}
                        value={focusDraft}
                        onChange={(e) => setFocusDraft(e.target.value)}
                        onBlur={() => commitDraftDurations(focusDraft, breakDraft)}
                        className="timer-num-input h-full bg-transparent text-center text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums"
                        style={{
                          width: `${Math.min(3, Math.max(1, focusDraft.length)) * 0.62 + 0.25}rem`,
                          ...(focusTick.seq > 0
                            ? {
                                animation: `${
                                  focusTick.dir > 0
                                    ? focusTick.seq % 2 === 0
                                      ? "timer-num-tick-up-a"
                                      : "timer-num-tick-up-b"
                                    : focusTick.seq % 2 === 0
                                      ? "timer-num-tick-down-a"
                                      : "timer-num-tick-down-b"
                                } 180ms cubic-bezier(0.22, 1, 0.36, 1)`,
                              }
                            : undefined),
                        }}
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none select-none text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        m
                      </span>
                    </div>
                    <button
                      type="button"
                      tabIndex={settingsOpen ? 0 : -1}
                      disabled={focusValue >= 120}
                      aria-label="Increase focus minutes"
                      onClick={(e) => {
                        spawnClickRipple(e);
                        const nextF = stepDraftMinutes(focusDraft, 1, focusMinutes);
                        setFocusDraft(nextF);
                        setFocusTick((t) => ({ seq: t.seq + 1, dir: 1 }));
                        commitDraftDurations(nextF, breakDraft);
                      }}
                      className="timer-stepper-btn ui-ripple-host flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M12 5v14" />
                        <path d="M5 12h14" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="focus-timer-break-minutes"
                    className="block text-[10.5px] font-medium text-[var(--text-secondary)]"
                  >
                    Break minutes
                  </label>
                  <div
                    className="mt-1 flex h-11 items-center gap-1 rounded-xl border p-1 transition-colors focus-within:border-[var(--accent)]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-chrome)",
                    }}
                  >
                    <button
                      type="button"
                      tabIndex={settingsOpen ? 0 : -1}
                      disabled={breakValue <= 1}
                      aria-label="Decrease break minutes"
                      onClick={(e) => {
                        spawnClickRipple(e);
                        const nextB = stepDraftMinutes(breakDraft, -1, breakMinutes);
                        setBreakDraft(nextB);
                        setBreakTick((t) => ({ seq: t.seq + 1, dir: -1 }));
                        commitDraftDurations(focusDraft, nextB);
                      }}
                      className="timer-stepper-btn ui-ripple-host flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M5 12h14" />
                      </svg>
                    </button>
                    <div className="flex min-w-0 flex-1 items-center justify-center gap-0.5 overflow-hidden">
                      <input
                        id="focus-timer-break-minutes"
                        name="breakMinutes"
                        type="number"
                        min={1}
                        max={120}
                        tabIndex={settingsOpen ? 0 : -1}
                        value={breakDraft}
                        onChange={(e) => setBreakDraft(e.target.value)}
                        onBlur={() => commitDraftDurations(focusDraft, breakDraft)}
                        className="timer-num-input h-full bg-transparent text-center text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums"
                        style={{
                          width: `${Math.min(3, Math.max(1, breakDraft.length)) * 0.62 + 0.25}rem`,
                          ...(breakTick.seq > 0
                            ? {
                                animation: `${
                                  breakTick.dir > 0
                                    ? breakTick.seq % 2 === 0
                                      ? "timer-num-tick-up-a"
                                      : "timer-num-tick-up-b"
                                    : breakTick.seq % 2 === 0
                                      ? "timer-num-tick-down-a"
                                      : "timer-num-tick-down-b"
                                } 180ms cubic-bezier(0.22, 1, 0.36, 1)`,
                              }
                            : undefined),
                        }}
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none select-none text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        m
                      </span>
                    </div>
                    <button
                      type="button"
                      tabIndex={settingsOpen ? 0 : -1}
                      disabled={breakValue >= 120}
                      aria-label="Increase break minutes"
                      onClick={(e) => {
                        spawnClickRipple(e);
                        const nextB = stepDraftMinutes(breakDraft, 1, breakMinutes);
                        setBreakDraft(nextB);
                        setBreakTick((t) => ({ seq: t.seq + 1, dir: 1 }));
                        commitDraftDurations(focusDraft, nextB);
                      }}
                      className="timer-stepper-btn ui-ripple-host flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M12 5v14" />
                        <path d="M5 12h14" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>

              {/* Desk Ambience segmented picker + tactile volume slider */}
              {onChangeAmbientSound && (
                <div
                  className="space-y-1.5 border-t pt-2"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-medium text-[var(--text-secondary)]">
                      Desk Ambience
                    </span>
                  </div>
                  <div
                    className="relative grid grid-cols-3 rounded-xl border p-[3px]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-chrome)",
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="timer-segment-thumb pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] rounded-lg border shadow-sm"
                      style={{
                        width: "calc((100% - 6px) / 3)",
                        transform: `translateX(${activeAmbientIndex * 100}%)`,
                        backgroundColor: "var(--surface-selected)",
                        borderColor: "var(--accent)",
                      }}
                    />
                    {AMBIENT_OPTIONS.map((opt) => {
                      const active = ambientSound === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          tabIndex={settingsOpen ? 0 : -1}
                          aria-pressed={active}
                          onClick={(e) => {
                            spawnClickRipple(e);
                            onChangeAmbientSound(opt.id);
                          }}
                          className="ui-ripple-host relative z-10 flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1 text-[11px] font-semibold transition-colors"
                          style={{
                            color: active ? "var(--accent)" : "var(--text-secondary)",
                          }}
                        >
                          <AmbientModeGlyph mode={opt.id} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {onChangeAmbientVolume && (
                    <label
                      htmlFor="focus-timer-ambient-volume"
                      aria-disabled={ambientSound === "off"}
                      className={`flex items-center justify-between gap-2 pt-0.5 text-[10.5px] font-medium text-[var(--text-secondary)] transition-opacity duration-150 ${
                        ambientSound === "off"
                          ? "cursor-not-allowed opacity-45"
                          : "cursor-pointer opacity-100"
                      }`}
                    >
                      <span>Volume</span>
                      <span className="flex items-center gap-2">
                        <input
                          id="focus-timer-ambient-volume"
                          name="ambientVolume"
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          disabled={ambientSound === "off"}
                          tabIndex={settingsOpen && ambientSound !== "off" ? 0 : -1}
                          value={ambientVolume}
                          onChange={(e) =>
                            onChangeAmbientVolume(Number.parseFloat(e.target.value))
                          }
                          className="timer-range w-24 disabled:cursor-not-allowed"
                          style={{
                            background:
                              ambientSound === "off"
                                ? "var(--border-subtle)"
                                : `linear-gradient(to right, var(--accent) 0%, var(--accent) ${sliderFillPct}%, var(--border-subtle) ${sliderFillPct}%, var(--border-subtle) 100%)`,
                          }}
                        />
                        <span className="w-8 text-right text-[10.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                          {ambientSound === "off" ? "Off" : `${volumePercent}%`}
                        </span>
                      </span>
                    </label>
                  )}
                </div>
              )}

              {/* Compact 7-day Focus Log summary from SQLite */}
              {focusStats && (
                <div
                  className="space-y-1.5 border-t pt-2"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-medium text-[var(--text-secondary)]">
                      7-Day Focus Log
                    </span>
                    <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                      {focusStats.weekMinutes > 0
                        ? `${focusStats.weekMinutes}m | ${focusStats.streakDays}d streak`
                        : "0m this week"}
                    </span>
                  </div>
                  {focusStats.weekMinutes === 0 ? (
                    <p className="text-[10px] text-[var(--text-secondary)]">
                      No sessions logged this week yet.
                    </p>
                  ) : (
                    <div
                      className="grid grid-cols-7 items-end gap-1 rounded border px-1.5 py-1.5"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-canvas)",
                      }}
                      aria-label="7-day study minutes"
                    >
                      {(() => {
                        const maxMins = Math.max(
                          1,
                          ...focusStats.last7Days.map((d) => d.minutes)
                        );
                        return focusStats.last7Days.map((day) => {
                          const barPx =
                            day.minutes > 0
                              ? Math.max(4, Math.round((day.minutes / maxMins) * 16))
                              : 2;
                          return (
                            <div
                              key={day.dateKey}
                              title={`${day.label} (${day.dateKey}): ${day.minutes}m (${day.sessions} sessions)`}
                              className="flex flex-col items-center gap-0.5"
                            >
                              <span
                                className="w-2.5 rounded-[1px] transition-[height]"
                                style={{
                                  height: `${barPx}px`,
                                  backgroundColor:
                                    day.minutes > 0
                                      ? "var(--accent)"
                                      : "var(--border-subtle)",
                                }}
                              />
                              <span className="text-[9px] font-medium text-[var(--text-secondary)]">
                                {day.label.slice(0, 1)}
                              </span>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                </div>
              )}

              {/* Footer: Sliding Chime switch + Apply */}
              <div
                className="flex items-center justify-between gap-2 border-t pt-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={soundEnabled}
                  tabIndex={settingsOpen ? 0 : -1}
                  onClick={onToggleSound}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--surface-hover)]"
                  style={{
                    borderColor: soundEnabled
                      ? "var(--accent)"
                      : "var(--border-subtle)",
                    color: soundEnabled
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-[4px] border transition-colors duration-200"
                    style={{
                      backgroundColor: soundEnabled
                        ? "var(--accent)"
                        : "var(--bg-chrome)",
                      borderColor: soundEnabled
                        ? "var(--accent)"
                        : "var(--border-control)",
                    }}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-[2px] transition-transform duration-200"
                      style={{
                        backgroundColor: soundEnabled
                          ? "var(--accent-fg)"
                          : "var(--text-secondary)",
                        transform: soundEnabled
                          ? "translateX(11px)"
                          : "translateX(1px)",
                      }}
                    />
                  </span>
                  <span>Chime: {soundEnabled ? "On" : "Off"}</span>
                </button>

                <button
                  type="submit"
                  tabIndex={settingsOpen ? 0 : -1}
                  className="ui-press cursor-pointer rounded px-2.5 py-1 text-[11.5px] font-semibold transition-colors"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-fg)",
                  }}
                >
                  {appliedPulse ? "Saved" : "Done"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
