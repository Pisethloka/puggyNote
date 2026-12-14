"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FocusStatsSummary } from "@/types/notes";
import {
  type AmbientSoundId,
  stopAmbientSoundscape,
  syncAmbientSoundscape,
} from "@/lib/ambient-audio";

export type FocusPhase = "focus" | "break";
export type { AmbientSoundId };

export interface PugCheerEvent {
  id: number;
  message: string;
  phaseFinished: FocusPhase;
}

interface StoredTimerPrefs {
  focusMinutes: number;
  breakMinutes: number;
  soundEnabled: boolean;
  ambientSound: AmbientSoundId;
  ambientVolume: number;
  dateKey: string;
  completedSessions: number;
}

const STORAGE_KEY = "personal-notes-focus-timer";
const DEFAULT_FOCUS_MINUTES = 25;
const DEFAULT_BREAK_MINUTES = 5;
const DEFAULT_AMBIENT_VOLUME = 0.45;

const STATIC_EMPTY_FOCUS_STATS: FocusStatsSummary = {
  todaySessions: 0,
  todayMinutes: 0,
  weekMinutes: 0,
  streakDays: 0,
  last7Days: [
    { dateKey: "day-0", label: "Mon", sessions: 0, minutes: 0 },
    { dateKey: "day-1", label: "Tue", sessions: 0, minutes: 0 },
    { dateKey: "day-2", label: "Wed", sessions: 0, minutes: 0 },
    { dateKey: "day-3", label: "Thu", sessions: 0, minutes: 0 },
    { dateKey: "day-4", label: "Fri", sessions: 0, minutes: 0 },
    { dateKey: "day-5", label: "Sat", sessions: 0, minutes: 0 },
    { dateKey: "day-6", label: "Sun", sessions: 0, minutes: 0 },
  ],
};

const FOCUS_COMPLETE_CHEERS = [
  "Focus done! Take 5!",
  "Nice work! Rest up!",
  "Session done! Stretch!",
  "Great study sprint!",
  "Break time! You earned it!",
] as const;

const BREAK_COMPLETE_CHEERS = [
  "Break over! Ready?",
  "Back to it! You got this!",
  "Fresh mind, next round!",
  "Ready for Focus!",
] as const;

function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildEmptyFocusStats(todayDateKey: string): FocusStatsSummary {
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
  const [y, m, d] = todayDateKey.split("-").map((n) => Number.parseInt(n, 10));
  const todayMs = Date.UTC(y || 2026, (m || 1) - 1, d || 1);
  const last7Days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = new Date(todayMs - offset * 86400000);
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(dt.getUTCDate()).padStart(2, "0");
    last7Days.push({
      dateKey: `${yy}-${mm}-${dd}`,
      label: WEEKDAYS[dt.getUTCDay()] ?? "Day",
      sessions: 0,
      minutes: 0,
    });
  }
  return {
    todaySessions: 0,
    todayMinutes: 0,
    weekMinutes: 0,
    streakDays: 0,
    last7Days,
  };
}

function clampMinutes(raw: number, fallback: number): number {
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(120, Math.max(1, Math.round(raw)));
}

function clampVolume(raw: number, fallback: number): number {
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(1, Math.max(0.1, Math.round(raw * 20) / 20));
}

function normalizeAmbientSound(raw: unknown): AmbientSoundId {
  return raw === "rain" || raw === "hum" ? raw : "off";
}

function readStoredPrefs(): StoredTimerPrefs {
  const today = todayKey();
  if (typeof window === "undefined") {
    return {
      focusMinutes: 25,
      breakMinutes: 5,
      soundEnabled: true,
      ambientSound: "off",
      ambientVolume: 0.45,
      dateKey: today,
      completedSessions: 0,
    };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        focusMinutes: 25,
        breakMinutes: 5,
        soundEnabled: true,
        ambientSound: "off",
        ambientVolume: 0.45,
        dateKey: today,
        completedSessions: 0,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredTimerPrefs>;
    const sameDay = parsed.dateKey === today;
    return {
      focusMinutes: clampMinutes(Number(parsed.focusMinutes ?? 25), 25),
      breakMinutes: clampMinutes(Number(parsed.breakMinutes ?? 5), 5),
      soundEnabled: parsed.soundEnabled !== false,
      ambientSound: normalizeAmbientSound(parsed.ambientSound),
      ambientVolume: clampVolume(Number(parsed.ambientVolume ?? 0.45), 0.45),
      dateKey: today,
      completedSessions: sameDay
        ? Math.max(0, Math.floor(Number(parsed.completedSessions ?? 0)))
        : 0,
    };
  } catch {
    return {
      focusMinutes: 25,
      breakMinutes: 5,
      soundEnabled: true,
      ambientSound: "off",
      ambientVolume: 0.45,
      dateKey: today,
      completedSessions: 0,
    };
  }
}

function writeStoredPrefs(prefs: StoredTimerPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function playGentleChime(finishedPhase: FocusPhase): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes =
      finishedPhase === "focus"
        ? [523.25, 659.25, 783.99]
        : [440, 523.25, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? "triangle" : "sine";
      const startAt = now + idx * 0.14;
      osc.frequency.setValueAtTime(freq, startAt);
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.055, startAt + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.48);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1150);
  } catch {
    // Audio playback may be blocked before user gesture
  }
}

export function formatTimerClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function useFocusTimer() {
  const [focusMinutes, setFocusMinutes] = useState<number>(DEFAULT_FOCUS_MINUTES);
  const [breakMinutes, setBreakMinutes] = useState<number>(DEFAULT_BREAK_MINUTES);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [ambientSound, setAmbientSound] = useState<AmbientSoundId>("off");
  const [ambientVolume, setAmbientVolume] = useState<number>(DEFAULT_AMBIENT_VOLUME);
  const [completedSessions, setCompletedSessions] = useState<number>(0);
  const [focusStats, setFocusStats] = useState<FocusStatsSummary>(
    STATIC_EMPTY_FOCUS_STATS
  );
  const [phase, setPhase] = useState<FocusPhase>("focus");
  const [secondsLeft, setSecondsLeft] = useState<number>(
    DEFAULT_FOCUS_MINUTES * 60
  );
  const [running, setRunning] = useState<boolean>(false);
  const [pugCheer, setPugCheer] = useState<PugCheerEvent | null>(null);

  const cheerSeqRef = useRef(0);
  const soundEnabledRef = useRef(soundEnabled);
  const prefsLoadedRef = useRef(false);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    if (!prefsLoadedRef.current) return;
    writeStoredPrefs({
      focusMinutes,
      breakMinutes,
      soundEnabled,
      ambientSound,
      ambientVolume,
      dateKey: todayKey(),
      completedSessions,
    });
  }, [
    ambientSound,
    ambientVolume,
    breakMinutes,
    completedSessions,
    focusMinutes,
    soundEnabled,
  ]);

  useEffect(() => {
    syncAmbientSoundscape(
      ambientSound,
      running && phase === "focus",
      ambientVolume
    );
  }, [ambientSound, ambientVolume, phase, running]);

  useEffect(() => {
    return () => {
      stopAmbientSoundscape();
    };
  }, []);

  useEffect(() => {
    let active = true;
    let statsFetched = false;
    const hydrateTimer = window.setTimeout(() => {
      if (!active) return;
      const stored = readStoredPrefs();
      setFocusMinutes(stored.focusMinutes);
      setBreakMinutes(stored.breakMinutes);
      setSoundEnabled(stored.soundEnabled);
      setAmbientSound(stored.ambientSound);
      setAmbientVolume(stored.ambientVolume);
      setSecondsLeft((prev) =>
        prev === DEFAULT_FOCUS_MINUTES * 60 ? stored.focusMinutes * 60 : prev
      );
      if (!statsFetched) {
        setCompletedSessions(stored.completedSessions);
        setFocusStats(buildEmptyFocusStats(todayKey()));
      }
      prefsLoadedRef.current = true;
    }, 0);

    fetch(`/api/focus-sessions?today=${encodeURIComponent(todayKey())}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: FocusStatsSummary | null) => {
        if (!active || !data || !Array.isArray(data.last7Days)) return;
        statsFetched = true;
        setFocusStats(data);
        setCompletedSessions(data.todaySessions);
      })
      .catch(() => {
        // Keep local fallback count when running offline/without DB
      });
    return () => {
      active = false;
      window.clearTimeout(hydrateTimer);
    };
  }, []);

  const emitPhaseFinished = useCallback((finished: FocusPhase) => {
    cheerSeqRef.current += 1;
    const pool =
      finished === "focus" ? FOCUS_COMPLETE_CHEERS : BREAK_COMPLETE_CHEERS;
    const message =
      pool[Math.floor(Math.random() * pool.length)] ?? pool[0];
    setPugCheer({
      id: cheerSeqRef.current,
      message,
      phaseFinished: finished,
    });
    if (soundEnabledRef.current) {
      playGentleChime(finished);
    }
    if (finished === "focus") {
      setCompletedSessions((c) => c + 1);
      const dk = todayKey();
      const mins = focusMinutes;
      void fetch("/api/focus-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dateKey: dk, durationMinutes: mins }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: FocusStatsSummary | null) => {
          if (data && Array.isArray(data.last7Days)) {
            setFocusStats(data);
            setCompletedSessions(data.todaySessions);
          }
        })
        .catch(() => {
          // Local count already updated above
        });
    }
    const nextPhase: FocusPhase = finished === "focus" ? "break" : "focus";
    setPhase(nextPhase);
    setSecondsLeft(
      (nextPhase === "focus" ? focusMinutes : breakMinutes) * 60
    );
  }, [breakMinutes, focusMinutes]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          emitPhaseFinished(phase);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [emitPhaseFinished, phase, running]);

  const toggle = useCallback(() => {
    setRunning((prev) => !prev);
  }, []);

  const reset = useCallback(() => {
    setRunning(false);
    setSecondsLeft((phase === "focus" ? focusMinutes : breakMinutes) * 60);
  }, [breakMinutes, focusMinutes, phase]);

  const skipPhase = useCallback(() => {
    setRunning(false);
    emitPhaseFinished(phase);
  }, [emitPhaseFinished, phase]);

  const updateDurations = useCallback(
    (nextFocus: number, nextBreak: number) => {
      const f = clampMinutes(nextFocus, focusMinutes);
      const b = clampMinutes(nextBreak, breakMinutes);
      setFocusMinutes(f);
      setBreakMinutes(b);
      setRunning(false);
      setSecondsLeft((phase === "focus" ? f : b) * 60);
    },
    [breakMinutes, focusMinutes, phase]
  );

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => !prev);
  }, []);

  const updateAmbientSound = useCallback((mode: AmbientSoundId) => {
    setAmbientSound(mode);
  }, []);

  const updateAmbientVolume = useCallback((vol: number) => {
    setAmbientVolume(clampVolume(vol, 0.45));
  }, []);

  const dismissCheer = useCallback(() => {
    setPugCheer(null);
  }, []);

  const triggerCustomCheer = useCallback((message: string) => {
    cheerSeqRef.current += 1;
    setPugCheer({
      id: cheerSeqRef.current,
      message,
      phaseFinished: "focus",
    });
  }, []);

  const totalPhaseSeconds =
    (phase === "focus" ? focusMinutes : breakMinutes) * 60;
  const progress =
    totalPhaseSeconds > 0
      ? Math.min(1, Math.max(0, 1 - secondsLeft / totalPhaseSeconds))
      : 0;
  const isMidSession = running || secondsLeft < totalPhaseSeconds || phase === "break";

  return {
    phase,
    secondsLeft,
    totalPhaseSeconds,
    progress,
    running,
    isMidSession,
    focusMinutes,
    breakMinutes,
    soundEnabled,
    ambientSound,
    ambientVolume,
    completedSessions,
    focusStats,
    pugCheer,
    toggle,
    reset,
    skipPhase,
    updateDurations,
    toggleSound,
    updateAmbientSound,
    updateAmbientVolume,
    dismissCheer,
    triggerCustomCheer,
  };
}
