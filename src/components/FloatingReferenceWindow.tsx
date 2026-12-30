"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { NoteItem } from "@/types/notes";
import {
  SKETCH_COLORS,
  extractPenNoteSvgPreview,
  isHexColor,
  isPenNoteContent,
} from "@/lib/sketch";
import {
  CloseGlyph,
  ExternalLinkGlyph,
  FloatWindowGlyph,
  LinkGlyph,
  LockGlyph,
  PinGlyph,
  UploadGlyph,
} from "@/components/icons/UiGlyphs";

interface FloatingReferenceWindowProps {
  open: boolean;
  allNotes: NoteItem[];
  currentNoteId: string;
  onClose: () => void;
}

const OPACITY_STEPS = [1, 0.85, 0.65] as const;
const FLOAT_MIN_ZOOM = 0.5;
const FLOAT_MAX_ZOOM = 3;

function clampFloatZoom(val: number): number {
  return Math.max(FLOAT_MIN_ZOOM, Math.min(FLOAT_MAX_ZOOM, Math.round(val * 100) / 100));
}

const FLOATING_WEB_PRESETS = [
  { label: "Google", url: "https://www.google.com" },
  { label: "YouTube", url: "https://m.youtube.com" },
  { label: "ChatGPT", url: "https://chatgpt.com" },
  { label: "Wikipedia", url: "https://en.wikipedia.org" },
  { label: "Telegram", url: "https://web.telegram.org/k/" },
  { label: "Desmos", url: "https://www.desmos.com/calculator" },
] as const;

interface AndroidFloatBridge {
  hasNativeFloatingBrowser?: () => boolean;
  openFloatingBrowser?: (url: string) => void;
}

function getAndroidFloatBridge(): AndroidFloatBridge | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { PuggyAndroid?: AndroidFloatBridge }).PuggyAndroid ?? null;
}

export function FloatingReferenceWindow({
  open,
  allNotes,
  currentNoteId,
  onClose,
}: FloatingReferenceWindowProps) {
  const candidates = useMemo(
    () =>
      allNotes.filter(
        (n) =>
          n.id !== currentNoteId &&
          !n.deletedAt &&
          !n.isLocked &&
          n.inheritedLockFolderId === null
      ),
    [allNotes, currentNoteId]
  );

  const [selectedNoteId, setSelectedNoteId] = useState<string>(() => candidates[0]?.id ?? "");
  const [localMedia, setLocalMedia] = useState<{
    name: string;
    url: string;
    isPdf: boolean;
  } | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [positionLocked, setPositionLocked] = useState(false);
  const [webMode, setWebMode] = useState(false);
  const [webUrlInput, setWebUrlInput] = useState("https://en.wikipedia.org");
  const [webUrlActive, setWebUrlActive] = useState<string | null>(null);
  const [opacityIdx, setOpacityIdx] = useState(0);
  const [contentZoom, setContentZoom] = useState(1);
  const [bounds, setBounds] = useState(() => {
    if (typeof window === "undefined") {
      return { x: 24, y: 112, w: 340, h: 300 };
    }
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    if (winH > winW) {
      const w = Math.min(540, Math.round(winW * 0.92));
      const h = Math.max(220, Math.min(340, Math.round(winH * 0.34)));
      const x = Math.max(8, Math.round((winW - w) / 2));
      return { x, y: 108, w, h };
    }
    const w = Math.min(380, Math.round(winW * 0.44));
    const h = 300;
    const x = Math.max(12, winW - w - 16);
    return { x, y: 112, w: Math.max(250, w), h };
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollPaneRef = useRef<HTMLDivElement | null>(null);
  const contentZoomRef = useRef<number>(1);
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const dragRef = useRef<{
    mode: "move" | "resize-se" | "resize-sw";
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    contentZoomRef.current = contentZoom;
  }, [contentZoom]);

  useEffect(() => {
    const clampToViewport = () => {
      const winW = window.innerWidth;
      const winH = window.innerHeight;
      setBounds((prev) => {
        const isPortrait = winH > winW;
        const maxW = isPortrait
          ? Math.max(240, Math.round(winW * 0.94))
          : Math.min(Math.round(winW * 0.9), 720);
        const maxH = Math.max(180, Math.round(winH * (isPortrait ? 0.48 : 0.78)));
        const w = Math.max(240, Math.min(prev.w, maxW));
        const h = Math.max(180, Math.min(prev.h, maxH));
        const x = Math.max(8, Math.min(winW - w - 8, prev.x));
        const y = Math.max(56, Math.min(winH - h - 8, prev.y));
        if (x === prev.x && y === prev.y && w === prev.w && h === prev.h) return prev;
        return { x, y, w, h };
      });
    };
    window.addEventListener("resize", clampToViewport, { passive: true });
    window.addEventListener("orientationchange", clampToViewport, { passive: true });
    return () => {
      window.removeEventListener("resize", clampToViewport);
      window.removeEventListener("orientationchange", clampToViewport);
    };
  }, []);

  useEffect(() => {
    if (!open || collapsed) return;
    const pane = scrollPaneRef.current;
    if (!pane) return;
    const onWheel = (e: WheelEvent) => {
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setContentZoom((prev) => clampFloatZoom(prev + (e.deltaY < 0 ? 0.15 : -0.15)));
      }
    };
    const onTouchStart = (e: TouchEvent) => {
      e.stopPropagation();
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchRef.current = {
          startDist: Math.max(1, Math.hypot(dx, dy)),
          startZoom: contentZoomRef.current,
        };
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      e.stopPropagation();
      if (e.touches.length === 2 && pinchRef.current) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        setContentZoom(
          clampFloatZoom(pinchRef.current.startZoom * (dist / pinchRef.current.startDist))
        );
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      e.stopPropagation();
      if (e.touches.length < 2) {
        pinchRef.current = null;
      }
    };
    const onTouchCancel = () => {
      pinchRef.current = null;
    };
    pane.addEventListener("wheel", onWheel, { passive: false });
    pane.addEventListener("touchstart", onTouchStart, { passive: true });
    pane.addEventListener("touchmove", onTouchMove, { passive: false });
    pane.addEventListener("touchend", onTouchEnd, { passive: true });
    pane.addEventListener("touchcancel", onTouchCancel);
    return () => {
      pane.removeEventListener("wheel", onWheel);
      pane.removeEventListener("touchstart", onTouchStart);
      pane.removeEventListener("touchmove", onTouchMove);
      pane.removeEventListener("touchend", onTouchEnd);
      pane.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [open, collapsed]);

  useEffect(() => {
    const clampBounds = () => {
      if (typeof window === "undefined") return;
      const winW = window.innerWidth;
      const winH = window.innerHeight;
      setBounds((prev) => {
        const w = Math.max(240, Math.min(prev.w, winW - 16));
        const h = Math.max(180, Math.min(prev.h, winH - 72));
        const x = Math.max(8, Math.min(winW - w - 8, prev.x));
        const y = Math.max(56, Math.min(winH - h - 8, prev.y));
        if (x === prev.x && y === prev.y && w === prev.w && h === prev.h) {
          return prev;
        }
        return { x, y, w, h };
      });
    };
    window.addEventListener("resize", clampBounds);
    return () => window.removeEventListener("resize", clampBounds);
  }, []);

  if (!open) return null;

  const activeNote =
    candidates.find((n) => n.id === selectedNoteId) ?? candidates[0] ?? null;
  const penPreview =
    !localMedia && activeNote && isPenNoteContent(activeNote.content)
      ? extractPenNoteSvgPreview(activeNote.content, 80)
      : null;
  const textPreview =
    !localMedia && activeNote && !penPreview
      ? activeNote.content
          .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
          .replace(/File:\[[^\]]*\]\([^)]*\)/g, "")
          .replace(/\{color:[a-z]+\}([\s\S]*?)\{\/color\}/gi, "$1")
          .replace(/\[\[([^\]]+)\]\]/g, "$1")
          .slice(0, 3200)
          .trim()
      : "";

  const headerTitle = localMedia
    ? localMedia.name
    : webUrlActive
      ? webUrlActive.replace(/^https?:\/\//i, "").split("/")[0] || "Web Page"
      : activeNote?.title || "Reference";

  const opacity = OPACITY_STEPS[opacityIdx] ?? 1;
  const zoomPercent = Math.round(contentZoom * 100);
  const stepContentZoom = (delta: number) => {
    setContentZoom((prev) => clampFloatZoom(prev + delta));
  };

  const sanitizeWebUrl = (raw: string): string | null => {
    const trimmed = raw.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    if (!trimmed) return null;
    const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed);
    if (schemeMatch) {
      const scheme = schemeMatch[1].toLowerCase();
      if (scheme !== "http" && scheme !== "https") {
        return null;
      }
      try {
        const parsed = new URL(trimmed);
        return parsed.protocol === "http:" || parsed.protocol === "https:"
          ? parsed.href
          : null;
      } catch {
        return null;
      }
    }
    const hasSpaces = /\s/.test(trimmed);
    const lower = trimmed.toLowerCase();
    const looksLikeUrl =
      !hasSpaces &&
      (trimmed.includes(".") ||
        lower === "localhost" ||
        lower.startsWith("localhost:") ||
        lower.startsWith("localhost/"));
    if (!looksLikeUrl) {
      return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
    }
    const probe = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsedHost = new URL(probe).hostname.toLowerCase();
      const useHttp = parsedHost === "localhost" || parsedHost === "127.0.0.1";
      const parsed = new URL(useHttp ? `http://${trimmed}` : `https://${trimmed}`);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
      return null;
    } catch {
      return null;
    }
  };

  const launchWebUrl = (raw: string) => {
    const safe = sanitizeWebUrl(raw);
    if (!safe) return;
    setWebUrlInput(safe);
    const bridge = getAndroidFloatBridge();
    if (bridge?.hasNativeFloatingBrowser?.() && bridge.openFloatingBrowser) {
      bridge.openFloatingBrowser(safe);
      onClose();
      return;
    }
    if (localMedia) {
      URL.revokeObjectURL(localMedia.url);
      setLocalMedia(null);
    }
    setWebUrlActive(safe);
  };

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button, select, input")) return;
    if (positionLocked) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error
    }
    dragRef.current = {
      mode: "move",
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: bounds.x,
      origY: bounds.y,
      origW: bounds.w,
      origH: bounds.h,
    };
  };

  const handleResizePointerDown = (
    corner: "resize-se" | "resize-sw",
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (positionLocked) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error
    }
    dragRef.current = {
      mode: corner,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: bounds.x,
      origY: bounds.y,
      origW: bounds.w,
      origH: bounds.h,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const winW = typeof window !== "undefined" ? window.innerWidth : 1024;
    const winH = typeof window !== "undefined" ? window.innerHeight : 768;

    if (d.mode === "move") {
      const boxW = collapsed ? 180 : d.origW;
      const boxH = collapsed ? 44 : d.origH;
      const nextX = Math.max(8, Math.min(winW - boxW - 8, d.origX + dx));
      const nextY = Math.max(56, Math.min(winH - boxH - 8, d.origY + dy));
      setBounds((prev) => ({ ...prev, x: nextX, y: nextY }));
    } else if (d.mode === "resize-se") {
      const maxW = Math.min(Math.round(winW * 0.9), winW - d.origX - 8, 720);
      const maxH = Math.min(Math.round(winH * 0.78), winH - d.origY - 8, 640);
      const nextW = Math.max(240, Math.min(maxW, d.origW + dx));
      const nextH = Math.max(180, Math.min(maxH, d.origH + dy));
      setBounds((prev) => ({ ...prev, w: nextW, h: nextH }));
    } else {
      const maxW = Math.min(Math.round(winW * 0.9), d.origX + d.origW - 8, 720);
      const maxH = Math.min(Math.round(winH * 0.78), winH - d.origY - 8, 640);
      const nextW = Math.max(240, Math.min(maxW, d.origW - dx));
      const nextX = Math.max(8, d.origX + (d.origW - nextW));
      const nextH = Math.max(180, Math.min(maxH, d.origH + dy));
      setBounds((prev) => ({ ...prev, x: nextX, w: nextW, h: nextH }));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release error
      }
    }
  };

  if (collapsed) {
    return (
      <div
        role="region"
        aria-label="Collapsed reference window"
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onTouchStart={(e) => e.stopPropagation()}
        className="fixed z-40 flex h-11 cursor-grab items-center gap-2 rounded-full border px-3 shadow-xl select-none active:cursor-grabbing"
        style={{
          left: `${bounds.x}px`,
          top: `${bounds.y}px`,
          maxWidth: "220px",
          touchAction: "none",
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--accent)",
          color: "var(--text-primary)",
          opacity,
        }}
      >
        <FloatWindowGlyph size={14} className="shrink-0 text-[var(--accent)]" />
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="min-w-0 flex-1 truncate text-left text-xs font-semibold"
          title="Expand floating reference"
        >
          {headerTitle}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close floating reference"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full hover:bg-[var(--surface-hover)]"
        >
          <CloseGlyph size={12} />
        </button>
      </div>
    );
  }

  return (
    <section
      role="region"
      aria-label="Floating Reference Window"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="surface-pop fixed z-40 flex flex-col overflow-hidden rounded-2xl border shadow-2xl"
      style={{
        left: `${bounds.x}px`,
        top: `${bounds.y}px`,
        width: `${bounds.w}px`,
        height: `${bounds.h}px`,
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-subtle)",
        color: "var(--text-primary)",
        opacity,
      }}
    >
      {/* Draggable header bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`flex min-h-[44px] shrink-0 items-center gap-1 border-b px-2 py-1 select-none ${
          positionLocked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
        }`}
        style={{
          touchAction: "none",
          backgroundColor: "var(--bg-chrome)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <FloatWindowGlyph size={14} className="shrink-0 text-[var(--accent)]" />

        <select
          aria-label="Reference note selector"
          value={webUrlActive ? "__web__" : localMedia ? "__file__" : activeNote?.id ?? ""}
          onChange={(e) => {
            const val = e.target.value;
            if (val === "__file__" || val === "__web__") return;
            if (localMedia) {
              URL.revokeObjectURL(localMedia.url);
              setLocalMedia(null);
            }
            setWebUrlActive(null);
            setWebMode(false);
            setSelectedNoteId(val);
          }}
          className="h-8 min-w-0 flex-1 rounded-md border px-1.5 text-xs font-medium outline-none"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          {webUrlActive && <option value="__web__">Web: {headerTitle}</option>}
          {localMedia && <option value="__file__">File: {localMedia.name}</option>}
          {candidates.length === 0 ? (
            <option value="">No unlocked notes</option>
          ) : (
            candidates.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title}
              </option>
            ))
          )}
        </select>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (localMedia) URL.revokeObjectURL(localMedia.url);
            const url = URL.createObjectURL(f);
            setWebUrlActive(null);
            setWebMode(false);
            setLocalMedia({
              name: f.name,
              url,
              isPdf: f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"),
            });
          }}
        />

        <button
          type="button"
          onClick={() => setWebMode((prev) => !prev)}
          aria-pressed={webMode || Boolean(webUrlActive)}
          aria-label="Open web page URL"
          title="Pin web page URL"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border hover:bg-[var(--surface-hover)]"
          style={{
            borderColor: webMode || webUrlActive ? "var(--accent)" : "var(--border-subtle)",
            backgroundColor: webMode || webUrlActive ? "var(--surface-selected)" : undefined,
          }}
        >
          <LinkGlyph size={13} />
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Open reference image or PDF"
          title="Open image or PDF"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border hover:bg-[var(--surface-hover)]"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <UploadGlyph size={13} />
        </button>

        <button
          type="button"
          onClick={() => setPositionLocked((prev) => !prev)}
          aria-pressed={positionLocked}
          aria-label={positionLocked ? "Unlock window position" : "Pin window position"}
          title={positionLocked ? "Unlock drag and resize" : "Pin position (lock drag and resize)"}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border hover:bg-[var(--surface-hover)]"
          style={{
            borderColor: positionLocked ? "var(--accent)" : "var(--border-subtle)",
            backgroundColor: positionLocked ? "var(--surface-selected)" : undefined,
          }}
        >
          <PinGlyph
            size={13}
            filled={positionLocked}
            className={positionLocked ? "text-[var(--accent)]" : undefined}
          />
        </button>

        <button
          type="button"
          onClick={() => setOpacityIdx((prev) => (prev + 1) % OPACITY_STEPS.length)}
          aria-label="Cycle window opacity"
          title="Window opacity"
          className="flex h-8 shrink-0 items-center justify-center rounded-md border px-1.5 text-[10.5px] font-semibold tabular-nums hover:bg-[var(--surface-hover)]"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {Math.round(opacity * 100)}%
        </button>

        <div
          className="flex h-8 shrink-0 items-center overflow-hidden rounded-md border"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <button
            type="button"
            onClick={() => stepContentZoom(-0.2)}
            aria-label="Zoom out floating window"
            title="Zoom out floating content"
            className="flex h-full w-6 items-center justify-center text-xs font-semibold hover:bg-[var(--surface-hover)]"
          >
            -
          </button>
          <button
            type="button"
            onClick={() => setContentZoom(1)}
            aria-label="Reset floating window zoom"
            title="Reset floating zoom to 100%"
            className="flex h-full min-w-[38px] items-center justify-center border-x px-1 text-[10.5px] font-semibold tabular-nums hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={() => stepContentZoom(0.2)}
            aria-label="Zoom in floating window"
            title="Zoom in floating content"
            className="flex h-full w-6 items-center justify-center text-xs font-semibold hover:bg-[var(--surface-hover)]"
          >
            +
          </button>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label="Minimize reference window"
          title="Minimize to pill"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border text-xs font-bold hover:bg-[var(--surface-hover)]"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          _
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close floating reference"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-[var(--surface-hover)]"
        >
          <CloseGlyph size={14} />
        </button>
      </div>

      {webMode && (
        <div
          className="flex shrink-0 flex-col gap-1.5 border-b px-2 py-1.5"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-chrome)",
          }}
        >
          <div className="flex flex-wrap items-center gap-1">
            {FLOATING_WEB_PRESETS.map((preset) => (
              <button
                key={preset.url}
                type="button"
                onClick={() => launchWebUrl(preset.url)}
                className="h-7 rounded-md border px-2 text-[11px] font-medium hover:bg-[var(--surface-hover)]"
                style={{
                  borderColor:
                    webUrlActive === preset.url ? "var(--accent)" : "var(--border-subtle)",
                  backgroundColor:
                    webUrlActive === preset.url ? "var(--surface-selected)" : "var(--bg-canvas)",
                  color:
                    webUrlActive === preset.url ? "var(--accent)" : "var(--text-primary)",
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              launchWebUrl(webUrlInput);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              inputMode="url"
              value={webUrlInput}
              onChange={(e) => setWebUrlInput(e.target.value)}
              placeholder="Search or enter website..."
              aria-label="Floating web page URL or search"
              className="h-8 min-w-0 flex-1 rounded-md border px-2 text-xs outline-none"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-primary)",
              }}
            />
            <button
              type="submit"
              className="h-8 shrink-0 rounded-md border px-2.5 text-xs font-semibold hover:bg-[var(--surface-hover)]"
              style={{
                borderColor: "var(--accent)",
                color: "var(--accent)",
              }}
            >
              Load
            </button>
            {webUrlActive && (
              <button
                type="button"
                onClick={() => {
                  setWebUrlActive(null);
                  setWebMode(false);
                }}
                className="h-8 shrink-0 rounded-md border px-2 text-xs hover:bg-[var(--surface-hover)]"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                Note
              </button>
            )}
          </form>
          <p className="text-[10.5px]" style={{ color: "var(--text-secondary)" }}>
            Pins Telegram Web, YouTube, or study links on top while writing.
          </p>
        </div>
      )}

      {/* Scrollable content preview (zoom & pinch isolated from underlying note) */}
      <div
        ref={scrollPaneRef}
        className="min-h-0 flex-1 overflow-auto p-3 text-xs leading-relaxed"
        style={{ overscrollBehavior: "contain" }}
      >
        {webUrlActive ? (
          <div className="flex h-full flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: "var(--text-secondary)" }}>
              <span className="truncate">Some sites block embedded frames.</span>
              <a
                href={webUrlActive}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 font-semibold underline"
                style={{ color: "var(--accent)" }}
              >
                <span>Open tab</span>
                <ExternalLinkGlyph size={11} />
              </a>
            </div>
            <div className="min-h-0 flex-1 overflow-auto rounded-md border bg-white" style={{ borderColor: "var(--border-subtle)" }}>
              <iframe
                src={webUrlActive}
                title={headerTitle}
                referrerPolicy="no-referrer"
                className="h-full w-full border-0 bg-white"
                style={
                  contentZoom !== 1
                    ? {
                        width: `${Math.round(contentZoom * 100)}%`,
                        height: `${Math.round(contentZoom * 100)}%`,
                      }
                    : undefined
                }
              />
            </div>
          </div>
        ) : localMedia ? (
          localMedia.isPdf ? (
            <div className="h-full w-full overflow-auto rounded-md bg-white">
              <iframe
                src={localMedia.url}
                title={localMedia.name}
                className="h-full w-full border-0 bg-white"
                style={
                  contentZoom !== 1
                    ? {
                        width: `${Math.round(contentZoom * 100)}%`,
                        height: `${Math.round(contentZoom * 100)}%`,
                      }
                    : undefined
                }
              />
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={localMedia.url}
              alt={localMedia.name}
              className="h-auto rounded-md object-contain"
              style={{
                width: `${zoomPercent}%`,
                maxWidth: "none",
              }}
            />
          )
        ) : !activeNote ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center" style={{ color: "var(--text-secondary)" }}>
            <LockGlyph size={18} className="text-[var(--accent)]" />
            <p>Select a note or upload a formula image/PDF to pin it here while writing.</p>
          </div>
        ) : penPreview ? (
          <div
            className="relative overflow-hidden rounded-lg border"
            style={{
              width: `${zoomPercent}%`,
              borderColor: "var(--border-subtle)",
              backgroundColor: penPreview.pdfBgAttId ? "#ffffff" : "var(--bg-canvas)",
            }}
          >
            {penPreview.pdfBgAttId && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/attachments/${penPreview.pdfBgAttId}`}
                alt=""
                className="w-full object-contain"
              />
            )}
            <svg
              viewBox={`0 0 ${penPreview.width} ${penPreview.height}`}
              className="h-auto w-full"
            >
              {penPreview.paths.map((p, idx) => {
                const cm = SKETCH_COLORS.find((c) => c.id === p.color) ?? SKETCH_COLORS[0];
                const strokeVal = isHexColor(p.color)
                  ? p.color
                  : `var(${cm.cssVar}, ${cm.fallback})`;
                return (
                  <path
                    key={idx}
                    d={p.d}
                    fill="none"
                    stroke={strokeVal}
                    strokeWidth={Math.max(3, p.width)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={p.isHighlighter ? 0.35 : 0.95}
                  />
                );
              })}
            </svg>
          </div>
        ) : (
          <div
            className="whitespace-pre-wrap break-words leading-relaxed"
            style={{ fontSize: `${Math.round(12.5 * contentZoom * 10) / 10}px` }}
          >
            {textPreview || "Empty note."}
          </div>
        )}
      </div>

      {/* Bottom-left resize handle */}
      {!positionLocked && (
        <div
          role="separator"
          aria-label="Resize reference window bottom left"
          onPointerDown={(e) => handleResizePointerDown("resize-sw", e)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="absolute bottom-0 left-0 h-7 w-7 cursor-nesw-resize select-none"
          style={{ touchAction: "none" }}
        >
          <svg viewBox="0 0 16 16" className="h-full w-full opacity-55" aria-hidden="true">
            <path d="M11 13L3 5M7 13L3 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* Bottom-right resize handle */}
      {!positionLocked && (
        <div
          role="separator"
          aria-label="Resize reference window"
          onPointerDown={(e) => handleResizePointerDown("resize-se", e)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="absolute right-0 bottom-0 h-7 w-7 cursor-nwse-resize select-none"
          style={{ touchAction: "none" }}
        >
          <svg viewBox="0 0 16 16" className="h-full w-full opacity-55" aria-hidden="true">
            <path d="M5 13L13 5M9 13L13 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
      )}
    </section>
  );
}
