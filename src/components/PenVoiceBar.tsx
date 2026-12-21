"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CopyGlyph,
  MicGlyph,
  PauseGlyph,
  PlayGlyph,
  StopSquareGlyph,
  TrashGlyph,
} from "@/components/icons/UiGlyphs";
import type { SketchAudioMemo } from "@/lib/sketch";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface PenVoiceBarProps {
  visible: boolean;
  memos: SketchAudioMemo[];
  activeMemoId: string | null;
  seekRequest: { memoId: string; ms: number; seq: number } | null;
  onSelectMemo: (id: string | null) => void;
  onUploadAudio: (
    blob: Blob,
    filename: string,
    durationMs: number,
    transcript?: string
  ) => Promise<SketchAudioMemo | null>;
  onUpdateMemoTranscript?: (memoId: string, transcript: string) => void;
  onInsertTranscriptOnPage?: (transcript: string) => void;
  onDeleteMemo: (id: string) => void;
  onRecordStateChange: (recording: boolean, startMs: number) => void;
  onPlaybackChange: (playing: boolean, currentMs: number, memoId: string | null) => void;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function PenVoiceBar({
  visible,
  memos,
  activeMemoId,
  seekRequest,
  onSelectMemo,
  onUploadAudio,
  onUpdateMemoTranscript,
  onInsertTranscriptOnPage,
  onDeleteMemo,
  onRecordStateChange,
  onPlaybackChange,
}: PenVoiceBarProps) {
  const [recording, setRecording] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const [savingAudio, setSavingAudio] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playMs, setPlayMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [transcribeLive, setTranscribeLive] = useState(true);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartPerfRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTranscriptRef = useRef<string>("");

  const selectedMemo =
    memos.find((m) => m.id === activeMemoId) ?? memos[memos.length - 1] ?? null;

  useEffect(() => {
    if (!selectedMemo && memos.length > 0) {
      onSelectMemo(memos[memos.length - 1].id);
    }
  }, [memos, selectedMemo, onSelectMemo]);

  useEffect(() => {
    if (!seekRequest || !audioElRef.current) return;
    if (selectedMemo?.id !== seekRequest.memoId) {
      onSelectMemo(seekRequest.memoId);
    }
    const targetSec = Math.max(0, seekRequest.ms / 1000);
    const el = audioElRef.current;
    const applySeek = () => {
      el.currentTime = targetSec;
      setPlayMs(seekRequest.ms);
      void el.play().catch(() => {});
    };
    if (el.readyState >= 1) {
      applySeek();
    } else {
      const onLoaded = () => {
        el.removeEventListener("loadedmetadata", onLoaded);
        applySeek();
      };
      el.addEventListener("loadedmetadata", onLoaded);
    }
  }, [seekRequest, selectedMemo?.id, onSelectMemo]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (speechRef.current) {
        try {
          speechRef.current.stop();
        } catch {
          // Ignore stop errors
        }
        speechRef.current = null;
      }
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) t.stop();
      }
    };
  }, []);

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (speechRef.current) {
      try {
        speechRef.current.stop();
      } catch {
        // Ignore
      }
      speechRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
    onRecordStateChange(false, 0);
  };

  const startRecording = async () => {
    if (recording || savingAudio) return;
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice recording is not supported on this device.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      finalTranscriptRef.current = "";
      setLiveTranscript("");
      const startStamp = Date.now();
      recordStartPerfRef.current = performance.now();
      setRecordMs(0);
      setRecording(true);
      onRecordStateChange(true, startStamp);

      if (transcribeLive && typeof window !== "undefined") {
        const w = window as unknown as {
          SpeechRecognition?: SpeechRecognitionCtor;
          webkitSpeechRecognition?: SpeechRecognitionCtor;
        };
        const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
        if (Ctor) {
          try {
            const sr = new Ctor();
            sr.continuous = true;
            sr.interimResults = true;
            sr.lang = navigator.language || "en-US";
            sr.onresult = (ev) => {
              let interim = "";
              for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
                const res = ev.results[i];
                const piece = res[0]?.transcript ?? "";
                if (res.isFinal) {
                  finalTranscriptRef.current = `${finalTranscriptRef.current} ${piece}`.trim();
                } else {
                  interim += piece;
                }
              }
              setLiveTranscript(
                `${finalTranscriptRef.current}${interim ? ` ${interim}` : ""}`.trim()
              );
            };
            sr.onerror = () => {
              // Speech recognition is optional and must not interrupt recording
            };
            sr.start();
            speechRef.current = sr;
          } catch {
            // Optional API unavailable on some WebViews
          }
        }
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const finalDurationMs = Math.max(
          500,
          Math.round(performance.now() - recordStartPerfRef.current)
        );
        for (const t of stream.getTracks()) t.stop();
        streamRef.current = null;
        const mime = recorder.mimeType || "audio/webm";
        const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
        if (blob.size < 64) return;
        setSavingAudio(true);
        try {
          const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, "-");
          const transcriptText = finalTranscriptRef.current.trim() || undefined;
          const saved = await onUploadAudio(
            blob,
            `voice-memo-${stamp}.${ext}`,
            finalDurationMs,
            transcriptText
          );
          if (saved) {
            onSelectMemo(saved.id);
            if (transcriptText) setTranscriptOpen(true);
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed to save recording.");
        } finally {
          setSavingAudio(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start(300);
      timerRef.current = window.setInterval(() => {
        setRecordMs(Math.round(performance.now() - recordStartPerfRef.current));
      }, 200);
    } catch (err) {
      setRecording(false);
      onRecordStateChange(false, 0);
      setError(
        err instanceof Error ? err.message : "Microphone access was denied."
      );
    }
  };

  if (!visible && !recording && memos.length === 0) return null;

  const effectiveDuration = durationMs || selectedMemo?.durationMs || 0;

  return (
    <div
      className="flex flex-wrap items-center gap-2 border-b px-3 py-1.5 text-xs"
      style={{
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-subtle)",
        color: "var(--text-primary)",
      }}
    >
      <button
        type="button"
        onClick={recording ? stopRecording : startRecording}
        disabled={savingAudio}
        className="flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors disabled:opacity-50"
        style={{
          backgroundColor: recording ? "var(--danger)" : "var(--accent)",
          color: "#ffffff",
        }}
      >
        {recording ? <StopSquareGlyph size={12} /> : <MicGlyph size={14} />}
        <span>
          {recording
            ? `Stop (${formatClock(recordMs)})`
            : savingAudio
              ? "Saving..."
              : "Record Audio"}
        </span>
      </button>

      {recording && (
        <span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
          {liveTranscript
            ? `"${liveTranscript.slice(-90)}"`
            : "Strokes are synced to audio time"}
        </span>
      )}

      {!recording && (
        <button
          type="button"
          aria-pressed={transcribeLive}
          onClick={() => setTranscribeLive((v) => !v)}
          className="min-h-[34px] rounded-lg border px-2 text-[11px] font-medium"
          style={{
            borderColor: transcribeLive ? "var(--accent)" : "var(--border-subtle)",
            backgroundColor: transcribeLive
              ? "var(--surface-selected)"
              : "var(--bg-canvas)",
            color: transcribeLive ? "var(--accent)" : "var(--text-secondary)",
          }}
        >
          Transcript: {transcribeLive ? "On" : "Off"}
        </button>
      )}

      {!recording && selectedMemo && (
        <>
          <audio
            ref={audioElRef}
            src={selectedMemo.url}
            preload="metadata"
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (Number.isFinite(dur) && dur > 0) {
                setDurationMs(Math.round(dur * 1000));
              } else {
                setDurationMs(selectedMemo.durationMs);
              }
            }}
            onPlay={() => {
              setPlaying(true);
              onPlaybackChange(true, Math.round((audioElRef.current?.currentTime ?? 0) * 1000), selectedMemo.id);
            }}
            onPause={() => {
              setPlaying(false);
              onPlaybackChange(false, Math.round((audioElRef.current?.currentTime ?? 0) * 1000), selectedMemo.id);
            }}
            onEnded={() => {
              setPlaying(false);
              onPlaybackChange(false, effectiveDuration, selectedMemo.id);
            }}
            onTimeUpdate={(e) => {
              const curMs = Math.round(e.currentTarget.currentTime * 1000);
              setPlayMs(curMs);
              onPlaybackChange(!e.currentTarget.paused, curMs, selectedMemo.id);
            }}
          />

          <button
            type="button"
            onClick={() => {
              const el = audioElRef.current;
              if (!el) return;
              if (el.paused) void el.play();
              else el.pause();
            }}
            aria-label={playing ? "Pause voice memo" : "Play voice memo"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            {playing ? <PauseGlyph size={14} /> : <PlayGlyph size={14} />}
          </button>

          <input
            type="range"
            min={0}
            max={Math.max(100, effectiveDuration)}
            value={Math.min(playMs, Math.max(100, effectiveDuration))}
            onChange={(e) => {
              const nextMs = Number(e.target.value);
              setPlayMs(nextMs);
              if (audioElRef.current) {
                audioElRef.current.currentTime = nextMs / 1000;
              }
              onPlaybackChange(playing, nextMs, selectedMemo.id);
            }}
            aria-label="Audio playback progress"
            className="h-2 min-w-[110px] flex-1 max-w-[240px] cursor-pointer accent-[var(--accent)]"
          />

          <span className="tabular-nums text-[11px]" style={{ color: "var(--text-muted)" }}>
            {formatClock(playMs)} / {formatClock(effectiveDuration)}
          </span>

          {memos.length > 1 && (
            <select
              value={selectedMemo.id}
              onChange={(e) => {
                setPlaying(false);
                setPlayMs(0);
                onSelectMemo(e.target.value);
              }}
              aria-label="Select voice memo"
              className="h-9 max-w-[140px] rounded-lg border px-2 text-xs outline-none"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
              }}
            >
              {memos.map((m, idx) => (
                <option key={m.id} value={m.id}>
                  Take {idx + 1} ({formatClock(m.durationMs)})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            aria-expanded={transcriptOpen}
            onClick={() => setTranscriptOpen((v) => !v)}
            className="min-h-[36px] rounded-lg border px-2.5 text-[11px] font-medium"
            style={{
              borderColor: transcriptOpen ? "var(--accent)" : "var(--border-subtle)",
              backgroundColor: transcriptOpen
                ? "var(--surface-selected)"
                : "var(--bg-elevated)",
              color: transcriptOpen ? "var(--accent)" : "var(--text-primary)",
            }}
          >
            {selectedMemo.transcript ? "View Transcript" : "Add Transcript"}
          </button>

          <button
            type="button"
            onClick={() => onDeleteMemo(selectedMemo.id)}
            aria-label="Delete voice memo"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--danger)",
            }}
          >
            <TrashGlyph size={13} />
          </button>
        </>
      )}

      {transcriptOpen && selectedMemo && !recording && (
        <div
          className="mt-1 w-full space-y-2 rounded-xl border p-2.5"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-canvas)",
          }}
        >
          <textarea
            value={selectedMemo.transcript ?? ""}
            onChange={(e) =>
              onUpdateMemoTranscript?.(selectedMemo.id, e.target.value)
            }
            rows={3}
            placeholder="Lecture transcript appears here when recorded with Speech Recognition, or type/paste notes manually."
            aria-label="Voice memo transcript"
            className="w-full resize-y rounded-lg border p-2 text-xs leading-relaxed outline-none"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
            }}
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={!selectedMemo.transcript?.trim()}
              onClick={async () => {
                if (!selectedMemo.transcript) return;
                try {
                  await navigator.clipboard.writeText(selectedMemo.transcript);
                  setCopiedTranscript(true);
                  window.setTimeout(() => setCopiedTranscript(false), 1600);
                } catch {
                  // Ignore
                }
              }}
              className="flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium disabled:opacity-40"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <CopyGlyph size={12} />
              <span>{copiedTranscript ? "Copied" : "Copy"}</span>
            </button>
            {onInsertTranscriptOnPage && (
              <button
                type="button"
                disabled={!selectedMemo.transcript?.trim()}
                onClick={() => {
                  const tx = selectedMemo.transcript?.trim();
                  if (tx) onInsertTranscriptOnPage(tx);
                }}
                className="min-h-[34px] rounded-lg px-2.5 text-[11px] font-semibold disabled:opacity-40"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "#ffffff",
                }}
              >
                Insert on Page
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <span className="text-[11px]" style={{ color: "var(--danger)" }}>
          {error}
        </span>
      )}
    </div>
  );
}
