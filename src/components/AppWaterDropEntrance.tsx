"use client";

import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { PuggyBrandMark } from "@/components/icons/PuggyBrandMark";

interface DesktopWindow extends Window {
  __PERSONAL_NOTES_DESKTOP__?: boolean;
}

export function AppWaterDropEntrance({
  active,
  onComplete,
}: {
  active: boolean;
  onComplete: () => void;
}) {
  const [phase, setPhase] = useState<"hold" | "play">("hold");

  useEffect(() => {
    if (typeof window === "undefined") return;

    let raf1 = 0;
    let raf2 = 0;
    if ((window as DesktopWindow).__PERSONAL_NOTES_DESKTOP__) {
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          void fetch("/api/internal/ready", { method: "POST" }).catch(() => {});
        });
      });
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onComplete();
      return () => {
        if (raf1) window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }

    let playRaf1 = 0;
    let playRaf2 = 0;
    let startTimer = 0;
    let doneTimer = 0;

    // Wait for initial hydration + paint settle before playing GPU-composited intro
    playRaf1 = window.requestAnimationFrame(() => {
      playRaf2 = window.requestAnimationFrame(() => {
        startTimer = window.setTimeout(() => {
          setPhase("play");
          doneTimer = window.setTimeout(onComplete, 1180);
        }, 80);
      });
    });

    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (playRaf1) window.cancelAnimationFrame(playRaf1);
      if (playRaf2) window.cancelAnimationFrame(playRaf2);
      if (startTimer) window.clearTimeout(startTimer);
      if (doneTimer) window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  if (!active) return null;

  const playing = phase === "play";

  return (
    <div
      className="water-drop-overlay"
      data-water-entrance={playing ? "play" : "hold"}
      aria-hidden="true"
    >
      <div
        className={`water-drop-veil${playing ? " water-drop-veil-active" : ""}`}
      />
      <div
        className={`water-drop-emblem${playing ? " water-drop-emblem-active" : ""}`}
      >
        <PuggyBrandMark size={44} />
      </div>
      {playing && (
        <>
          <svg
            width="220"
            height="220"
            viewBox="0 0 220 220"
            className="water-drop-ring"
            style={{ "--ring-delay": "340ms" } as CSSProperties}
            aria-hidden="true"
          >
            <circle
              cx="110"
              cy="110"
              r="104"
              fill="none"
              stroke="var(--accent)"
              strokeOpacity="0.48"
              strokeWidth="1.8"
            />
          </svg>
          <svg
            width="220"
            height="220"
            viewBox="0 0 220 220"
            className="water-drop-ring"
            style={{ "--ring-delay": "470ms" } as CSSProperties}
            aria-hidden="true"
          >
            <circle
              cx="110"
              cy="110"
              r="104"
              fill="none"
              stroke="var(--accent)"
              strokeOpacity="0.34"
              strokeWidth="1.5"
            />
          </svg>
          <svg
            width="20"
            height="26"
            viewBox="0 0 18 24"
            className="water-drop-droplet"
            aria-hidden="true"
          >
            <path
              d="M9 1C9 1 16 9.6 16 15.1C16 19.2 12.86 22.5 9 22.5C5.14 22.5 2 19.2 2 15.1C2 9.6 9 1 9 1Z"
              fill="var(--accent)"
              fillOpacity="0.9"
            />
            <path
              d="M6.4 13.8C6.1 15.4 6.7 17.3 8.1 18.4"
              stroke="#ffffff"
              strokeOpacity="0.72"
              strokeWidth="1.5"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        </>
      )}
    </div>
  );
}
