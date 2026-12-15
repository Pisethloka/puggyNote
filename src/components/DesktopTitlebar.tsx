"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { PuggyBrandMark } from "@/components/icons/PuggyBrandMark";
import { spawnClickRipple } from "@/lib/motion";

type WindowAction =
  | "medium"
  | "minimize"
  | "toggle-maximize"
  | "toggle-always-on-top"
  | "close"
  | "start-drag";

const emptySubscribe = () => () => {};

function getIsDesktopClient(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(
      (window as Window & { __PERSONAL_NOTES_DESKTOP__?: boolean })
        .__PERSONAL_NOTES_DESKTOP__
    )
  );
}

function MinimizeGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <path d="M1.5 5.5H9.5" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function MaximizeGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <rect
        x="1.6"
        y="1.6"
        width="7.8"
        height="7.8"
        stroke="currentColor"
        strokeWidth="1.15"
      />
    </svg>
  );
}

function RestoreGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <path
        d="M3.2 3.2V1.6H9.4V7.8H7.8"
        stroke="currentColor"
        strokeWidth="1.15"
      />
      <rect
        x="1.6"
        y="3.2"
        width="6.2"
        height="6.2"
        stroke="currentColor"
        strokeWidth="1.15"
      />
    </svg>
  );
}

function CloseWindowGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <path
        d="M2 2L9 9M9 2L2 9"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PinWindowGlyph({ pinned }: { pinned: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
      className={`transition-transform duration-150 ${pinned ? "rotate-0" : "rotate-45"}`}
    >
      <path
        d="M4.2 1.8h3.6l-.5 2.7 1.7 1.4v.9H6.5v3.4h-1V6.8H3v-.9l1.7-1.4-.5-2.7Z"
        fill={pinned ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function DesktopTitlebar() {
  const isDesktop = useSyncExternalStore(
    emptySubscribe,
    getIsDesktopClient,
    () => false
  );
  const [isMaximized, setIsMaximized] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);

  const syncWindowState = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/internal/window/state", { signal });
      if (!res.ok) return;
      const data = (await res.json()) as {
        maximized?: boolean;
        alwaysOnTop?: boolean;
      };
      if (typeof data.maximized === "boolean") {
        setIsMaximized(data.maximized);
      }
      if (typeof data.alwaysOnTop === "boolean") {
        setAlwaysOnTop(data.alwaysOnTop);
      }
    } catch {
      // Ignore transient abort or standalone preview server misses.
    }
  }, []);

  useEffect(() => {
    if (!isDesktop) return;
    const controller = new AbortController();
    const initialTimer = window.setTimeout(() => {
      void syncWindowState(controller.signal);
    }, 0);

    let debounceTimer: number | null = null;
    const handleResize = () => {
      if (document.hidden) return;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        void syncWindowState(controller.signal);
      }, 150);
    };

    window.addEventListener("resize", handleResize, { passive: true });
    return () => {
      controller.abort();
      window.clearTimeout(initialTimer);
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      window.removeEventListener("resize", handleResize);
    };
  }, [isDesktop, syncWindowState]);

  const sendWindowAction = useCallback(async (action: WindowAction) => {
    try {
      const res = await fetch("/api/internal/window/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        maximized?: boolean;
        alwaysOnTop?: boolean;
      };
      if (action === "medium") {
        setIsMaximized(false);
      } else if (typeof data.maximized === "boolean") {
        setIsMaximized(data.maximized);
      }
      if (typeof data.alwaysOnTop === "boolean") {
        setAlwaysOnTop(data.alwaysOnTop);
      } else if (action === "toggle-always-on-top") {
        setAlwaysOnTop((prev) => !prev);
      }
    } catch {
      // Ignore when running outside the desktop shell.
    }
  }, []);

  if (!isDesktop) return null;

  return (
    <div
      data-testid="desktop-titlebar"
      className="no-print relative z-[60] flex h-[34px] shrink-0 select-none items-center justify-between border-b"
      style={{
        backgroundColor: "var(--bg-chrome)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <button
        type="button"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          spawnClickRipple(e);
          void sendWindowAction("medium");
        }}
        title="Resize window to medium size"
        aria-label="Resize puggyNote window to medium size"
        className="ui-press ui-ripple-host flex h-full shrink-0 items-center gap-2 px-3 text-[12.5px] font-semibold tracking-tight text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)]"
      >
        <PuggyBrandMark size={16} />
        <span>puggyNote</span>
      </button>

      <div
        aria-hidden="true"
        onMouseDown={(e) => {
          if (e.button === 0 && e.detail === 1) {
            void sendWindowAction("start-drag");
          }
        }}
        onDoubleClick={() => {
          void sendWindowAction("toggle-maximize");
        }}
        className="h-full min-w-[24px] flex-1 cursor-default"
      />

      <div className="flex h-full shrink-0 items-center">
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => {
            void sendWindowAction("toggle-always-on-top");
          }}
          aria-pressed={alwaysOnTop}
          aria-label={
            alwaysOnTop ? "Unpin window from top" : "Pin window always on top"
          }
          title={
            alwaysOnTop
              ? "Pinned on top (click to unpin)"
              : "Keep window always on top"
          }
          className="ui-press flex h-full w-10 items-center justify-center transition-colors hover:bg-[var(--surface-hover)]"
          style={{
            backgroundColor: alwaysOnTop ? "var(--surface-selected)" : undefined,
            color: alwaysOnTop ? "var(--accent)" : "var(--text-secondary)",
          }}
        >
          <PinWindowGlyph pinned={alwaysOnTop} />
        </button>

        <span
          aria-hidden="true"
          className="h-3.5 w-px shrink-0"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />

        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => {
            void sendWindowAction("minimize");
          }}
          aria-label="Minimize window"
          title="Minimize"
          className="flex h-full w-11 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          <MinimizeGlyph />
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => {
            void sendWindowAction("toggle-maximize");
          }}
          aria-label={isMaximized ? "Restore window" : "Maximize window"}
          title={isMaximized ? "Restore" : "Maximize"}
          className="flex h-full w-11 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
        >
          {isMaximized ? <RestoreGlyph /> : <MaximizeGlyph />}
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => {
            void sendWindowAction("close");
          }}
          aria-label="Close window"
          title="Close"
          className="flex h-full w-11 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[#e81123] hover:text-white"
        >
          <CloseWindowGlyph />
        </button>
      </div>
    </div>
  );
}
