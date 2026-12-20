"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  MicGlyph,
  PauseGlyph,
  PlayGlyph,
  StopSquareGlyph,
  TrashGlyph,
} from "@/components/icons/UiGlyphs";
import type { SketchAudioMemo } from "@/lib/sketch";

interface PenVoiceBarProps {
  visible: boolean;
  memos: SketchAudioMemo[];
  activeMemoId: string | null;
  seekRequest: { memoId: string; ms: number; seq: number } | null;
  onSelectMemo: (id: string | null) => void;
  onUploadAudio: (blob: Blob, filename: string, durationMs: number) => Promise<SketchAudioMemo | null>;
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
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartPerfRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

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
      const startStamp = Date.now();
      recordStartPerfRef.current = performance.now();
      setRecordMs(0);
      setRecording(true);
      onRecordStateChange(true, startStamp);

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
          const saved = await onUploadAudio(
            blob,
            `voice-memo-${stamp}.${ext}`,
            finalDurationMs
          );
          if (saved) onSelectMemo(saved.id);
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
          Strokes are synced to audio time
        </span>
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

      {error && (
        <span className="text-[11px]" style={{ color: "var(--danger)" }}>
          {error}
        </span>
      )}
    </div>
  );
}
