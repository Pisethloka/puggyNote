"use client";

import React, { useRef } from "react";
import { CloseGlyph } from "@/components/icons/UiGlyphs";

export interface RulerState {
  /** Center position in stage-relative logical CSS px? Actually screen-independent doc coordinates! */
  cx: number;
  cy: number;
  angleDeg: number;
  length: number;
}

export const RULER_THICKNESS_PX = 68;
const SNAP_ANGLES = [0, 30, 45, 60, 90, 120, 135, 150, 180, -30, -45, -60, -90, -120, -135, -150, -180];

function normalizeAngle(deg: number): number {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}

function snapAngle(deg: number): number {
  const norm = normalizeAngle(deg);
  for (const target of SNAP_ANGLES) {
    if (Math.abs(norm - target) <= 2.5) return target === -180 ? 180 : target;
  }
  return Math.round(norm * 2) / 2;
}

export function snapPointToRulerEdge(
  x: number,
  y: number,
  ruler: RulerState,
  halfThicknessDoc: number,
  thresholdDoc: number
): { snapped: boolean; x: number; y: number; edge: -1 | 1 } {
  const rad = (ruler.angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const nx = -uy;
  const ny = ux;

  const dx = x - ruler.cx;
  const dy = y - ruler.cy;
  const along = dx * ux + dy * uy;
  const perp = dx * nx + dy * ny;

  const maxAlong = ruler.length * 0.5 + thresholdDoc;
  if (Math.abs(along) > maxAlong) {
    return { snapped: false, x, y, edge: -1 };
  }

  const distTop = Math.abs(perp - -halfThicknessDoc);
  const distBot = Math.abs(perp - halfThicknessDoc);
  const minDist = Math.min(distTop, distBot);
  if (minDist > thresholdDoc) {
    return { snapped: false, x, y, edge: -1 };
  }
  const edge: -1 | 1 = distTop <= distBot ? -1 : 1;
  const targetPerp = edge * halfThicknessDoc;
  return {
    snapped: true,
    x: ruler.cx + along * ux + targetPerp * nx,
    y: ruler.cy + along * uy + targetPerp * ny,
    edge,
  };
}

interface PenRulerOverlayProps {
  ruler: RulerState;
  effectiveScale: number;
  panX: number;
  offsetY: number;
  scrollY: number;
  onChange: (next: RulerState) => void;
  onClose: () => void;
}

export function PenRulerOverlay({
  ruler,
  effectiveScale,
  panX,
  offsetY,
  scrollY,
  onChange,
  onClose,
}: PenRulerOverlayProps) {
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragRef = useRef<{
    mode: "move" | "rotate" | "pinch";
    startX: number;
    startY: number;
    orig: RulerState;
    startAngle?: number;
    startPinchAngle?: number;
    startMidX?: number;
    startMidY?: number;
  } | null>(null);

  const screenCx = panX + ruler.cx * effectiveScale;
  const screenCy = offsetY + ruler.cy * effectiveScale - scrollY;
  const screenLen = Math.max(220, ruler.length * effectiveScale);
  const tickCount = Math.floor(screenLen / 10);

  const startMoveOrPinch = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture failure
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = Array.from(pointersRef.current.values());
    if (pts.length >= 2) {
      const angle = (Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * 180) / Math.PI;
      dragRef.current = {
        mode: "pinch",
        startX: e.clientX,
        startY: e.clientY,
        orig: { ...ruler },
        startPinchAngle: angle,
        startMidX: (pts[0].x + pts[1].x) / 2,
        startMidY: (pts[0].y + pts[1].y) / 2,
      };
    } else {
      dragRef.current = {
        mode: "move",
        startX: e.clientX,
        startY: e.clientY,
        orig: { ...ruler },
      };
    }
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const drag = dragRef.current;

    if (drag.mode === "pinch") {
      const pts = Array.from(pointersRef.current.values());
      if (pts.length < 2) return;
      const curAngle = (Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * 180) / Math.PI;
      const curMidX = (pts[0].x + pts[1].x) / 2;
      const curMidY = (pts[0].y + pts[1].y) / 2;
      const deltaAngle = curAngle - (drag.startPinchAngle ?? curAngle);
      const dx = (curMidX - (drag.startMidX ?? curMidX)) / Math.max(0.25, effectiveScale);
      const dy = (curMidY - (drag.startMidY ?? curMidY)) / Math.max(0.25, effectiveScale);
      onChange({
        ...drag.orig,
        cx: drag.orig.cx + dx,
        cy: drag.orig.cy + dy,
        angleDeg: snapAngle(drag.orig.angleDeg + deltaAngle),
      });
      return;
    }

    if (drag.mode === "rotate") {
      const parentRect = e.currentTarget.parentElement?.getBoundingClientRect();
      if (!parentRect) return;
      const cxClient = parentRect.left + screenCx;
      const cyClient = parentRect.top + screenCy;
      const curAngle = (Math.atan2(e.clientY - cyClient, e.clientX - cxClient) * 180) / Math.PI;
      const delta = curAngle - (drag.startAngle ?? curAngle);
      onChange({
        ...drag.orig,
        angleDeg: snapAngle(drag.orig.angleDeg + delta),
      });
      return;
    }

    const dx = (e.clientX - drag.startX) / Math.max(0.25, effectiveScale);
    const dy = (e.clientY - drag.startY) / Math.max(0.25, effectiveScale);
    onChange({
      ...drag.orig,
      cx: drag.orig.cx + dx,
      cy: drag.orig.cy + dy,
    });
  };

  const handleEnd = (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      dragRef.current = null;
    }
  };

  const startRotate = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const hostRect = e.currentTarget.closest("[data-ruler-host]")?.parentElement?.getBoundingClientRect();
    if (!hostRect) return;
    const cxClient = hostRect.left + screenCx;
    const cyClient = hostRect.top + screenCy;
    const startAngle = (Math.atan2(e.clientY - cyClient, e.clientX - cxClient) * 180) / Math.PI;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    dragRef.current = {
      mode: "rotate",
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...ruler },
      startAngle,
    };
  };

  const handleRotateMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.mode !== "rotate") return;
    e.preventDefault();
    e.stopPropagation();
    const hostRect = e.currentTarget.closest("[data-ruler-host]")?.parentElement?.getBoundingClientRect();
    if (!hostRect) return;
    const cxClient = hostRect.left + screenCx;
    const cyClient = hostRect.top + screenCy;
    const curAngle = (Math.atan2(e.clientY - cyClient, e.clientX - cxClient) * 180) / Math.PI;
    onChange({
      ...drag.orig,
      angleDeg: snapAngle(drag.orig.angleDeg + (curAngle - (drag.startAngle ?? curAngle))),
    });
  };

  const displayAngle = Math.round(ruler.angleDeg);

  return (
    <div
      data-ruler-host="true"
      onPointerDown={startMoveOrPinch}
      onPointerMove={handleMove}
      onPointerUp={handleEnd}
      onPointerCancel={handleEnd}
      role="region"
      aria-label="Drafting ruler"
      className="absolute z-20 flex touch-none select-none items-center justify-center rounded-md border shadow-xl"
      style={{
        width: `${screenLen}px`,
        height: `${RULER_THICKNESS_PX}px`,
        left: `${screenCx}px`,
        top: `${screenCy}px`,
        transform: `translate(-50%, -50%) rotate(${ruler.angleDeg}deg)`,
        backgroundColor: "color-mix(in srgb, var(--bg-elevated) 84%, transparent)",
        borderColor: "var(--accent)",
        cursor: "grab",
      }}
    >
      {/* Top & bottom millimeter tick marks */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox={`0 0 ${screenLen} ${RULER_THICKNESS_PX}`}
      >
        {Array.from({ length: tickCount + 1 }, (_, i) => {
          const x = i * 10;
          const isMajor = i % 5 === 0;
          const len = isMajor ? 14 : 7;
          return (
            <g
              key={i}
              stroke="var(--text-primary)"
              strokeOpacity={isMajor ? 0.68 : 0.35}
              strokeWidth={isMajor ? 1.4 : 1}
            >
              <line x1={x} y1={0} x2={x} y2={len} />
              <line x1={x} y1={RULER_THICKNESS_PX - len} x2={x} y2={RULER_THICKNESS_PX} />
            </g>
          );
        })}
      </svg>

      {/* Center controls */}
      <div
        className="relative z-10 flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold shadow-sm"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => onChange({ ...ruler, angleDeg: 0 })}
          title="Reset angle to 0 degrees"
          className="min-h-[28px] rounded-full px-1.5 font-mono tabular-nums hover:bg-[var(--surface-hover)]"
        >
          {displayAngle}&deg;
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide ruler"
          className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-[var(--surface-hover)]"
          style={{ color: "var(--text-secondary)" }}
        >
          <CloseGlyph size={12} />
        </button>
      </div>

      {/* Left & Right rotation handles */}
      <button
        type="button"
        aria-label="Rotate ruler left handle"
        onPointerDown={startRotate}
        onPointerMove={handleRotateMove}
        onPointerUp={handleEnd}
        onPointerCancel={handleEnd}
        className="absolute left-1.5 flex h-9 w-9 cursor-alias items-center justify-center rounded-full border"
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: "var(--accent)",
          color: "var(--accent)",
        }}
      >
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <path d="M12.5 8A4.5 4.5 0 1 1 8 3.5" />
          <path d="M8 1.5 10.5 3.5 8 5.5" />
        </svg>
      </button>

      <button
        type="button"
        aria-label="Rotate ruler right handle"
        onPointerDown={startRotate}
        onPointerMove={handleRotateMove}
        onPointerUp={handleEnd}
        onPointerCancel={handleEnd}
        className="absolute right-1.5 flex h-9 w-9 cursor-alias items-center justify-center rounded-full border"
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: "var(--accent)",
          color: "var(--accent)",
        }}
      >
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <path d="M3.5 8A4.5 4.5 0 1 0 8 3.5" />
          <path d="M8 1.5 5.5 3.5 8 5.5" />
        </svg>
      </button>
    </div>
  );
}
