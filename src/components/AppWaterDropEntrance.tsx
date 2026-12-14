"use client";

import type { CSSProperties } from "react";
import { useEffect } from "react";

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

    const timer = window.setTimeout(onComplete, 860);
    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
    };
  }, [onComplete]);

  if (!active) return null;

  return (
    <div
      className="water-drop-overlay"
      data-water-entrance="active"
      aria-hidden="true"
    >
      <div className="water-drop-veil" />
      <span
        className="water-drop-ring"
        style={{ "--ring-delay": "250ms" } as CSSProperties}
      />
      <span
        className="water-drop-ring"
        style={{ "--ring-delay": "355ms" } as CSSProperties}
      />
      <svg
        width="18"
        height="24"
        viewBox="0 0 18 24"
        className="water-drop-droplet"
        aria-hidden="true"
      >
        <path
          d="M9 1C9 1 16 9.6 16 15.1C16 19.2 12.86 22.5 9 22.5C5.14 22.5 2 19.2 2 15.1C2 9.6 9 1 9 1Z"
          fill="var(--accent)"
          fillOpacity="0.88"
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
    </div>
  );
}
