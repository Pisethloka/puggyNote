"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const RECENT_COLORS_KEY = "puggynote.recentInkColors";
const DEFAULT_RECENT_COLORS: Array<`#${string}`> = [
  "#2f8f2f",
  "#2f6b9e",
  "#e03e3e",
  "#f59e0b",
  "#6e4d94",
];

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): `#${string}` {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0,
    ];
  }
  if (clean.length !== 6) return [28, 27, 26];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = v - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [
    clampByte((r1 + m) * 255),
    clampByte((g1 + m) * 255),
    clampByte((b1 + m) * 255),
  ];
}

function hslToHex(h: number, sPct: number, lPct: number): `#${string}` {
  const s = sPct / 100;
  const l = lPct / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return rgbToHex(Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255));
}

export function loadRecentColors(): Array<`#${string}`> {
  if (typeof window === "undefined") return DEFAULT_RECENT_COLORS;
  try {
    const raw = window.localStorage.getItem(RECENT_COLORS_KEY);
    if (!raw) return DEFAULT_RECENT_COLORS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_RECENT_COLORS;
    const valid = parsed.filter(
      (item): item is `#${string}` =>
        typeof item === "string" && /^#[0-9a-f]{6}$/i.test(item)
    );
    return valid.length > 0 ? valid.slice(0, 5) : DEFAULT_RECENT_COLORS;
  } catch {
    return DEFAULT_RECENT_COLORS;
  }
}

export function recordRecentInkColor(hex: `#${string}`): Array<`#${string}`> {
  const normalized = hex.toLowerCase() as `#${string}`;
  const current = loadRecentColors();
  const next = [normalized, ...current.filter((c) => c.toLowerCase() !== normalized)].slice(
    0,
    5
  );
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  }
  return next;
}

interface PenColorPickerPopoverProps {
  open: boolean;
  initialHex: `#${string}`;
  coords: { top: number; left: number };
  presetColors?: Array<`#${string}`>;
  onCancel: () => void;
  onApply: (hex: `#${string}`) => void;
  onStartEyedropper: () => void;
}

export function PenColorPickerPopover({
  open,
  initialHex,
  coords,
  presetColors,
  onCancel,
  onApply,
  onStartEyedropper,
}: PenColorPickerPopoverProps) {
  const [tab, setTab] = useState<"swatches" | "spectrum">("swatches");
  const [draftHex, setDraftHex] = useState<`#${string}`>(initialHex);
  const [hexField, setHexField] = useState<string>(initialHex.toUpperCase());
  const [hsv, setHsv] = useState<[number, number, number]>(() =>
    rgbToHsv(...hexToRgb(initialHex))
  );
  const [recentColors, setRecentColors] = useState<Array<`#${string}`>>(() =>
    loadRecentColors()
  );

  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);
  const spectrumDragRef = useRef<boolean>(false);
  const brightnessDragRef = useRef<boolean>(false);
  const brightnessBarRef = useRef<HTMLDivElement>(null);

  const swatchMatrix = useMemo(() => {
    const grayRows = [100, 91, 80, 68, 56, 44, 32, 20, 10, 0];
    const hueCols = [0, 28, 52, 88, 132, 168, 200, 226, 258, 292, 332];
    const hueRowsL = [95, 86, 76, 65, 53, 45, 37, 29, 21, 13];
    const hueRowsS = [86, 90, 94, 96, 96, 92, 88, 86, 84, 82];

    const cells: Array<`#${string}`> = [];
    for (let r = 0; r < 10; r += 1) {
      cells.push(hslToHex(0, 0, grayRows[r]));
      for (let c = 0; c < hueCols.length; c += 1) {
        cells.push(hslToHex(hueCols[c], hueRowsS[r], hueRowsL[r]));
      }
    }
    return cells;
  }, []);

  const [rVal, gVal, bVal] = useMemo(() => hexToRgb(draftHex), [draftHex]);

  const syncFromRgb = (r: number, g: number, b: number) => {
    const nextHex = rgbToHex(r, g, b);
    setDraftHex(nextHex);
    setHexField(nextHex.toUpperCase());
    setHsv(rgbToHsv(r, g, b));
  };

  const syncFromHex = (hex: `#${string}`) => {
    const norm = hex.toLowerCase() as `#${string}`;
    setDraftHex(norm);
    setHexField(norm.toUpperCase());
    setHsv(rgbToHsv(...hexToRgb(norm)));
  };

  const syncFromHsv = (nextH: number, nextS: number, nextV: number) => {
    const clamped: [number, number, number] = [
      ((nextH % 360) + 360) % 360,
      Math.max(0, Math.min(1, nextS)),
      Math.max(0, Math.min(1, nextV)),
    ];
    setHsv(clamped);
    const [r, g, b] = hsvToRgb(clamped[0], clamped[1], clamped[2]);
    const nextHex = rgbToHex(r, g, b);
    setDraftHex(nextHex);
    setHexField(nextHex.toUpperCase());
  };

  useEffect(() => {
    if (!open || tab !== "spectrum") return;
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);
    const hueGrad = ctx.createLinearGradient(0, 0, w, 0);
    hueGrad.addColorStop(0, "#ff0000");
    hueGrad.addColorStop(1 / 6, "#ffff00");
    hueGrad.addColorStop(2 / 6, "#00ff00");
    hueGrad.addColorStop(3 / 6, "#00ffff");
    hueGrad.addColorStop(4 / 6, "#0000ff");
    hueGrad.addColorStop(5 / 6, "#ff00ff");
    hueGrad.addColorStop(1, "#ff0000");
    ctx.fillStyle = hueGrad;
    ctx.fillRect(0, 0, w, h);

    const satGrad = ctx.createLinearGradient(0, 0, 0, h);
    satGrad.addColorStop(0, "#ffffff");
    satGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = satGrad;
    ctx.fillRect(0, 0, w, h);

    if (hsv[2] < 0.999) {
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.max(0, Math.min(1, 1 - hsv[2]))})`;
      ctx.fillRect(0, 0, w, h);
    }
  }, [hsv, open, tab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel, open]);

  if (!open) return null;

  const updateSpectrumFromPointer = (clientX: number, clientY: number) => {
    const el = spectrumCanvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const hFrac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const sFrac = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    syncFromHsv(hFrac * 359.9, sFrac, hsv[2] < 0.05 ? 1 : hsv[2]);
  };

  const updateBrightnessFromPointer = (clientX: number) => {
    const el = brightnessBarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vFrac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    syncFromHsv(hsv[0], hsv[1], vFrac);
  };

  const fullBrightRgb = hsvToRgb(hsv[0], hsv[1], 1);
  const fullBrightCss = `rgb(${fullBrightRgb[0]}, ${fullBrightRgb[1]}, ${fullBrightRgb[2]})`;
  const bottomSwatches =
    presetColors && presetColors.length > 0 ? presetColors.slice(0, 5) : recentColors.slice(0, 5);

  const handleConfirm = () => {
    const nextRecent = recordRecentInkColor(draftHex);
    setRecentColors(nextRecent);
    onApply(draftHex);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[55] bg-black/25 sm:bg-transparent"
        aria-hidden="true"
        onPointerDown={(e) => {
          e.stopPropagation();
          handleConfirm();
        }}
        onClick={(e) => {
          e.stopPropagation();
          handleConfirm();
        }}
      />
      <div
        role="dialog"
        aria-label="Color Picker"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="surface-pop smooth-scroll-pane fixed z-[60] max-h-[calc(100dvh-64px)] w-[308px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl border p-3.5 shadow-2xl"
        style={{
          top: `${coords.top}px`,
          left: `${coords.left}px`,
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-primary)",
        }}
      >
      {/* Swatches / Spectrum Segmented Control */}
      <div
        className="mb-3 grid grid-cols-2 rounded-full border p-0.5"
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <button
          type="button"
          onClick={() => setTab("swatches")}
          aria-pressed={tab === "swatches"}
          className="min-h-[34px] rounded-full text-[13px] font-semibold transition-colors"
          style={{
            backgroundColor: tab === "swatches" ? "var(--surface-selected)" : "transparent",
            color: tab === "swatches" ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          Swatches
        </button>
        <button
          type="button"
          onClick={() => setTab("spectrum")}
          aria-pressed={tab === "spectrum"}
          className="min-h-[34px] rounded-full text-[13px] font-semibold transition-colors"
          style={{
            backgroundColor: tab === "spectrum" ? "var(--surface-selected)" : "transparent",
            color: tab === "spectrum" ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          Spectrum
        </button>
      </div>

      {/* Main Color Surface */}
      {tab === "swatches" ? (
        <div
          className="mb-3 grid grid-cols-12 gap-0 overflow-hidden rounded-xl border"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {swatchMatrix.map((hex, i) => {
            const active = draftHex.toLowerCase() === hex.toLowerCase();
            return (
              <button
                key={`${hex}-${i}`}
                type="button"
                aria-label={`Color swatch ${hex}`}
                aria-pressed={active}
                onClick={() => syncFromHex(hex)}
                className="relative h-6 w-full focus:z-10"
                style={{
                  backgroundColor: hex,
                  boxShadow: active
                    ? "inset 0 0 0 2px #ffffff, inset 0 0 0 3.5px #111111"
                    : undefined,
                }}
              />
            );
          })}
        </div>
      ) : (
        <div className="mb-3 space-y-2.5">
          <div className="relative overflow-hidden rounded-xl border" style={{ borderColor: "var(--border-subtle)" }}>
            <canvas
              ref={spectrumCanvasRef}
              width={276}
              height={176}
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Synthetic or uncapturable pointer
                }
                spectrumDragRef.current = true;
                updateSpectrumFromPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!spectrumDragRef.current) return;
                updateSpectrumFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                spectrumDragRef.current = false;
                try {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // Ignore release errors
                }
              }}
              onPointerCancel={() => {
                spectrumDragRef.current = false;
              }}
              className="block h-[176px] w-full cursor-crosshair touch-none"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
              style={{
                left: `${(hsv[0] / 360) * 100}%`,
                top: `${hsv[1] * 100}%`,
                backgroundColor: draftHex,
                boxShadow: "0 0 0 1.5px rgba(0,0,0,0.55)",
              }}
            />
          </div>

          <div className="flex items-center gap-2.5">
            <div
              ref={brightnessBarRef}
              role="slider"
              aria-label="Color brightness"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(hsv[2] * 100)}
              tabIndex={0}
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Synthetic or uncapturable pointer
                }
                brightnessDragRef.current = true;
                updateBrightnessFromPointer(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!brightnessDragRef.current) return;
                updateBrightnessFromPointer(e.clientX);
              }}
              onPointerUp={(e) => {
                brightnessDragRef.current = false;
                try {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // Ignore release errors
                }
              }}
              onPointerCancel={() => {
                brightnessDragRef.current = false;
              }}
              className="relative h-5 flex-1 cursor-pointer touch-none rounded-full border"
              style={{
                borderColor: "var(--border-subtle)",
                background: `linear-gradient(to right, #000000, ${fullBrightCss})`,
              }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
                style={{
                  left: `${hsv[2] * 100}%`,
                  boxShadow: "0 0 0 1.5px rgba(0,0,0,0.4)",
                }}
              />
            </div>
            <span
              className="w-10 shrink-0 text-right text-[12px] font-semibold tabular-nums"
              style={{ color: "var(--text-secondary)" }}
            >
              {Math.round(hsv[2] * 100)}%
            </span>
          </div>
        </div>
      )}

      {/* Before / After Swatch + Hex / Red / Green / Blue */}
      <div className="mb-3 flex items-center gap-2">
        <div
          className="flex h-10 w-14 shrink-0 overflow-hidden rounded-lg border"
          style={{ borderColor: "var(--border-subtle)" }}
          title={`Previous ${initialHex.toUpperCase()} -> New ${draftHex.toUpperCase()}`}
        >
          <span className="h-full w-1/2" style={{ backgroundColor: initialHex }} />
          <span className="h-full w-1/2 border-l border-black/15" style={{ backgroundColor: draftHex }} />
        </div>

        <div className="grid min-w-0 flex-1 grid-cols-4 gap-1 text-center">
          <div className="min-w-0">
            <span className="block text-[10px] font-medium text-[var(--text-secondary)]">
              Hex
            </span>
            <input
              type="text"
              aria-label="Hex color code"
              value={hexField}
              onChange={(e) => {
                const raw = e.target.value;
                setHexField(raw);
                const clean = raw.startsWith("#") ? raw : `#${raw}`;
                if (/^#[0-9a-f]{6}$/i.test(clean)) {
                  syncFromHex(clean.toLowerCase() as `#${string}`);
                }
              }}
              className="mt-0.5 w-full rounded border bg-transparent px-1 py-0.5 text-center font-mono text-[11px] font-semibold uppercase"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </div>
          {(
            [
              { label: "Red", val: rVal, idx: 0 },
              { label: "Green", val: gVal, idx: 1 },
              { label: "Blue", val: bVal, idx: 2 },
            ] as const
          ).map((ch) => (
            <div key={ch.label} className="min-w-0">
              <span className="block text-[10px] font-medium text-[var(--text-secondary)]">
                {ch.label}
              </span>
              <input
                type="number"
                min={0}
                max={255}
                aria-label={`${ch.label} channel`}
                value={ch.val}
                onChange={(e) => {
                  const n = clampByte(Number(e.target.value) || 0);
                  const nextRgb: [number, number, number] = [rVal, gVal, bVal];
                  nextRgb[ch.idx] = n;
                  syncFromRgb(nextRgb[0], nextRgb[1], nextRgb[2]);
                }}
                className="mt-0.5 w-full rounded border bg-transparent px-1 py-0.5 text-center text-[11px] font-semibold tabular-nums"
                style={{ borderColor: "var(--border-subtle)" }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Hairline Divider */}
      <div
        className="mb-3 border-t border-dashed"
        style={{ borderColor: "var(--border-subtle)" }}
      />

      {/* 5 Recent Colors + Eyedropper Button */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {bottomSwatches.map((rc, idx) => {
            const active = draftHex.toLowerCase() === rc.toLowerCase();
            return (
              <button
                key={`${rc}-${idx}`}
                type="button"
                aria-label={`Recent color ${rc}`}
                onClick={() => syncFromHex(rc)}
                className="h-9 w-9 rounded-full border-2 transition-transform"
                style={{
                  backgroundColor: rc,
                  borderColor: active ? "var(--accent)" : "rgba(0,0,0,0.28)",
                  boxShadow: active ? "0 0 0 2px var(--accent)" : undefined,
                }}
              />
            );
          })}
        </div>

        <button
          type="button"
          aria-label="Pick color from canvas"
          title="Pick color from page"
          onClick={onStartEyedropper}
          className="ui-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border hover:bg-[var(--surface-hover)]"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m13 5 6 6" />
            <path d="m15 3 6 6-2 2-6-6Z" />
            <path d="M12 8 4.6 15.4a2 2 0 0 0-.5.9l-.7 3.2 3.2-.7a2 2 0 0 0 .9-.5L15 11" />
          </svg>
        </button>
      </div>

      {/* Footer Cancel | Done */}
      <div
        className="flex items-center border-t pt-2"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[40px] flex-1 rounded-lg text-[13px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
        >
          Cancel
        </button>
        <span
          aria-hidden="true"
          className="mx-1 h-4 w-px shrink-0"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />
        <button
          type="button"
          onClick={handleConfirm}
          className="min-h-[40px] flex-1 rounded-lg text-[13px] font-semibold hover:bg-[var(--surface-hover)]"
          style={{ color: "var(--accent)" }}
        >
          Done
        </button>
      </div>
    </div>
    </>
  );
}
