"use client";

import { useEffect, useRef, useState } from "react";
import type { FocusStatsSummary } from "@/types/notes";
import type { AmbientSoundId, FocusPhase } from "@/lib/useFocusTimer";
import { formatTimerClock } from "@/lib/useFocusTimer";
import { spawnClickRipple } from "@/lib/motion";
import {
  PauseGlyph,
  PlayGlyph,
  ResetGlyph,
  SkipForwardGlyph,
  SlidersGlyph,
  SunGlyph,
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
  onToggle: () => void;
  onReset: () => void;
  onSkip: () => void;
  onUpdateDurations: (focusMins: number, breakMins: number) => void;
  onToggleSound: () => void;
  onChangeAmbientSound?: (mode: AmbientSoundId) => void;
  onChangeAmbientVolume?: (vol: number) => void;
}

const PRESETS: Array<{ label: string; focus: number; brk: number; hint: string }> = [
  { label: "Quick", focus: 15, brk: 3, hint: "15m / 3m" },
  { label: "Classic", focus: 25, brk: 5, hint: "25m / 5m" },
  { label: "Deep", focus: 50, brk: 10, hint: "50m / 10m" },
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
        width="11"
        height="11"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d="M6 1.5C6 1.5 9 5.1 9 7.3a3 3 0 1 1-6 0C3 5.1 6 1.5 6 1.5Z" />
      </svg>
    );
  }
  if (mode === "hum") {
    return <SunGlyph size={11} className="shrink-0" />;
  }
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="6" cy="6" r="4" />
      <path d="M3.4 8.6 8.6 3.4" />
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

  function commitDurations(nextFocusRaw: string, nextBreakRaw: string) {
    const f = Number.parseInt(nextFocusRaw, 10);
    const b = Number.parseInt(nextBreakRaw, 10);
    const nextF = Number.isFinite(f) ? Math.min(120, Math.max(1, f)) : focusMinutes;
    const nextB = Number.isFinite(b) ? Math.min(120, Math.max(1, b)) : breakMinutes;
    setFocusDraft(String(nextF));
    setBreakDraft(String(nextB));
    if (nextF !== focusMinutes || nextB !== breakMinutes) {
      onUpdateDurations(nextF, nextB);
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
    commitDurations(focusDraft, breakDraft);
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
      commitDurations(focusDraft, breakDraft);
      setSettingsOpen(false);
      settingsButtonRef.current?.focus();
    }
  }

  return (
    <section
      aria-label="Study Focus Timer"
      onKeyDown={handleSectionKeyDown}
      className="border-t px-2 py-2"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-chrome)",
      }}
    >
      <div
        className="timer-instrument-card p-2.5"
        data-running={running ? "true" : "false"}
        data-phase={phase}
        data-applied={appliedPulse ? "true" : "false"}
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
                commitDurations(focusDraft, breakDraft);
                setSettingsOpen(false);
              } else {
                setFocusDraft(String(focusMinutes));
                setBreakDraft(String(breakMinutes));
                setSettingsOpen(true);
              }
            }}
            className="ui-press ui-ripple-host flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded border text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            style={{
              borderColor: settingsOpen ? "var(--accent)" : "var(--border-subtle)",
              backgroundColor: settingsOpen ? "var(--surface-selected)" : "transparent",
              color: settingsOpen ? "var(--accent)" : undefined,
            }}
          >
            <span
              aria-hidden="true"
              className="inline-flex transition-transform duration-200"
              style={{
                transform: settingsOpen ? "rotate(90deg)" : "rotate(0deg)",
              }}
            >
              <SlidersGlyph size={13} />
            </span>
          </button>
        </div>

        {/* Clock readout & transport controls */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div
            aria-live="off"
            className="font-mono text-[22px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums select-none"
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
              className="ui-press ui-ripple-host flex h-8 min-w-[68px] cursor-pointer items-center justify-center gap-1 rounded px-2 text-[12px] font-semibold transition-colors"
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
              className="ui-press ui-ripple-host flex h-8 w-8 cursor-pointer items-center justify-center rounded border text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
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
              className="ui-press ui-ripple-host flex h-8 w-8 cursor-pointer items-center justify-center rounded border text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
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
          <div className="timer-drawer-inner smooth-scroll-pane max-h-[42vh] overflow-y-auto">
            <form
              onSubmit={applyDrafts}
              className="space-y-2.5 border-t pt-2.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              {/* Timer presets with friendly names */}
              <div className="space-y-1">
                <p className="text-[10.5px] font-medium text-[var(--text-secondary)]">
                  Timer Presets
                </p>
                <div
                  className="relative grid grid-cols-3 rounded-md border p-[2px]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-chrome)",
                  }}
                >
                  {activePresetIndex >= 0 && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-[2px] bottom-[2px] left-[2px] rounded-[4px] border transition-transform duration-200 ease-out"
                      style={{
                        width: "calc((100% - 4px) / 3)",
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
                        key={preset.label}
                        type="button"
                        tabIndex={settingsOpen ? 0 : -1}
                        aria-pressed={active}
                        title={preset.hint}
                        onClick={() => {
                          onUpdateDurations(preset.focus, preset.brk);
                          setFocusDraft(String(preset.focus));
                          setBreakDraft(String(preset.brk));
                        }}
                        className="relative z-10 cursor-pointer rounded-[4px] py-1 text-[11px] font-semibold transition-colors"
                        style={{
                          color: active ? "var(--accent)" : "var(--text-secondary)",
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Focus & Break custom steppers (no native OS white spinner) */}
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label
                    htmlFor="focus-timer-focus-minutes"
                    className="block text-[10.5px] font-medium text-[var(--text-secondary)]"
                  >
                    Focus (min)
                  </label>
                  <div
                    className="mt-0.5 flex h-8 items-center overflow-hidden rounded border"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
                  >
                    <button
                      type="button"
                      tabIndex={settingsOpen ? 0 : -1}
                      aria-label="Decrease focus minutes"
                      onClick={() => {
                        const next = stepDraftMinutes(focusDraft, -1, focusMinutes);
                        commitDurations(next, breakDraft);
                      }}
                      className="flex h-full w-6 shrink-0 cursor-pointer items-center justify-center text-[13px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      -
                    </button>
                    <input
                      id="focus-timer-focus-minutes"
                      name="focusMinutes"
                      type="number"
                      min={1}
                      max={120}
                      tabIndex={settingsOpen ? 0 : -1}
                      value={focusDraft}
                      onChange={(e) => setFocusDraft(e.target.value)}
                      onBlur={() => commitDurations(focusDraft, breakDraft)}
                      className="timer-num-input h-full w-full min-w-0 bg-transparent text-center text-[12px] font-semibold text-[var(--text-primary)] tabular-nums"
                    />
                    <button
                      type="button"
                      tabIndex={settingsOpen ? 0 : -1}
                      aria-label="Increase focus minutes"
                      onClick={() => {
                        const next = stepDraftMinutes(focusDraft, 1, focusMinutes);
                        commitDurations(next, breakDraft);
                      }}
                      className="flex h-full w-6 shrink-0 cursor-pointer items-center justify-center text-[13px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="focus-timer-break-minutes"
                    className="block text-[10.5px] font-medium text-[var(--text-secondary)]"
                  >
                    Break (min)
                  </label>
                  <div
                    className="mt-0.5 flex h-8 items-center overflow-hidden rounded border"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
                  >
                    <button
                      type="button"
                      tabIndex={settingsOpen ? 0 : -1}
                      aria-label="Decrease break minutes"
                      onClick={() => {
                        const next = stepDraftMinutes(breakDraft, -1, breakMinutes);
                        commitDurations(focusDraft, next);
                      }}
                      className="flex h-full w-6 shrink-0 cursor-pointer items-center justify-center text-[13px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      -
                    </button>
                    <input
                      id="focus-timer-break-minutes"
                      name="breakMinutes"
                      type="number"
                      min={1}
                      max={120}
                      tabIndex={settingsOpen ? 0 : -1}
                      value={breakDraft}
                      onChange={(e) => setBreakDraft(e.target.value)}
                      onBlur={() => commitDurations(focusDraft, breakDraft)}
                      className="timer-num-input h-full w-full min-w-0 bg-transparent text-center text-[12px] font-semibold text-[var(--text-primary)] tabular-nums"
                    />
                    <button
                      type="button"
                      tabIndex={settingsOpen ? 0 : -1}
                      aria-label="Increase break minutes"
                      onClick={() => {
                        const next = stepDraftMinutes(breakDraft, 1, breakMinutes);
                        commitDurations(focusDraft, next);
                      }}
                      className="flex h-full w-6 shrink-0 cursor-pointer items-center justify-center text-[13px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      +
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
                    className="relative grid grid-cols-3 rounded-md border p-[2px]"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-chrome)",
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-[2px] bottom-[2px] left-[2px] rounded-[4px] border transition-transform duration-200 ease-out"
                      style={{
                        width: "calc((100% - 4px) / 3)",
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
                          onClick={() => onChangeAmbientSound(opt.id)}
                          className="relative z-10 flex cursor-pointer items-center justify-center gap-1 rounded-[4px] py-1 text-[10.5px] font-semibold transition-colors"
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

                  {ambientSound !== "off" && onChangeAmbientVolume && (
                    <label
                      htmlFor="focus-timer-ambient-volume"
                      className="flex cursor-pointer items-center justify-between gap-2 pt-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]"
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
                          tabIndex={settingsOpen ? 0 : -1}
                          value={ambientVolume}
                          onChange={(e) =>
                            onChangeAmbientVolume(Number.parseFloat(e.target.value))
                          }
                          className="timer-range w-24"
                          style={{
                            background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${sliderFillPct}%, var(--border-subtle) ${sliderFillPct}%, var(--border-subtle) 100%)`,
                          }}
                        />
                        <span className="w-7 text-right text-[10.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                          {volumePercent}%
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
