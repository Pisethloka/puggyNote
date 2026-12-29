"use client";

import { memo } from "react";
import type {
  CompanionAnimalId,
  CompanionBackgroundId,
  CompanionHatId,
} from "@/lib/companion";

export type MeadowMood = "day" | "sunset" | "twilight" | "night";
export type MeadowWeather = "clear" | "rain" | "warm";
export type PugMoodState = "idle" | "studying" | "napping" | "cheering";
export type StrideIndex = 0 | 1 | 2 | 3;

interface PixelRect {
  x: number;
  y: number;
  w?: number;
  h?: number;
  fill: string;
}

const OUTLINE = "#241416";
const EYE_BLACK = "#160e12";
const EYE_GLINT = "#ffffff";
const TONGUE = "#e67e90";
const TONGUE_SHADE = "#c45a6e";
const CHEEK_BLUSH = "#f2a2b0";
const DUST_LIGHT = "#d6ec9a";
const DUST_MID = "#7cc06c";
const BANDANA_MAIN = "#b04a5a";
const BANDANA_SHADOW = "#7d313d";
const GLASSES_RIM = "#4d3c3a";
const GLASSES_LENS = "#cfe7ff";

interface AnimalPalette {
  body: string;
  bodyHi: string;
  saddle: string;
  shade: string;
  muzzle: string;
  nose: string;
  earInner: string;
  belly: string;
  eyeRing?: string;
}

const ANIMAL_PALETTES: Record<CompanionAnimalId, AnimalPalette> = {
  pug: {
    body: "#e8cf9d",
    bodyHi: "#f3dfb4",
    saddle: "#9c8868",
    shade: "#8a5452",
    muzzle: "#3d3534",
    nose: "#261e20",
    earInner: "#3d3534",
    belly: "#f3dfb4",
    eyeRing: "#f3dfb4",
  },
  cat: {
    body: "#fbf6ea",
    bodyHi: "#ffffff",
    saddle: "#e0924d",
    shade: "#574a4d",
    muzzle: "#f7e8e2",
    nose: "#e88496",
    earInner: "#f2aeb9",
    belly: "#ffffff",
  },
  corgi: {
    body: "#e5a055",
    bodyHi: "#f4bd76",
    saddle: "#c47c39",
    shade: "#a8622a",
    muzzle: "#faf3e6",
    nose: "#2a1e20",
    earInner: "#f2c8b8",
    belly: "#faf3e6",
  },
  bunny: {
    body: "#f2ebe4",
    bodyHi: "#ffffff",
    saddle: "#d7ccc8",
    shade: "#bfb0a8",
    muzzle: "#ffffff",
    nose: "#ee8fa1",
    earInner: "#f4b0bd",
    belly: "#ffffff",
  },
  "red-panda": {
    body: "#c9623b",
    bodyHi: "#e28455",
    saddle: "#8c3d27",
    shade: "#4a2e2c",
    muzzle: "#faf0df",
    nose: "#231718",
    earInner: "#faf0df",
    belly: "#422727",
    eyeRing: "#faf0df",
  },
};

const PIXEL_RAIN_DROPS = [
  { left: "6%", delay: "0s", duration: "0.85s" },
  { left: "13%", delay: "-0.34s", duration: "0.95s" },
  { left: "21%", delay: "-0.62s", duration: "0.8s" },
  { left: "29%", delay: "-0.16s", duration: "0.92s" },
  { left: "37%", delay: "-0.51s", duration: "0.88s" },
  { left: "45%", delay: "-0.73s", duration: "0.96s" },
  { left: "53%", delay: "-0.22s", duration: "0.82s" },
  { left: "61%", delay: "-0.48s", duration: "0.9s" },
  { left: "69%", delay: "-0.09s", duration: "0.94s" },
  { left: "77%", delay: "-0.66s", duration: "0.84s" },
  { left: "85%", delay: "-0.31s", duration: "0.98s" },
  { left: "93%", delay: "-0.55s", duration: "0.86s" },
] as const;

const SAKURA_PETALS = [
  { left: "8%", delay: "0s", dur: "4.6s" },
  { left: "22%", delay: "-1.4s", dur: "5.2s" },
  { left: "38%", delay: "-2.7s", dur: "4.3s" },
  { left: "54%", delay: "-0.9s", dur: "5.5s" },
  { left: "71%", delay: "-3.1s", dur: "4.8s" },
  { left: "86%", delay: "-1.9s", dur: "5.0s" },
  { left: "15%", delay: "-3.8s", dur: "4.9s" },
  { left: "63%", delay: "-2.2s", dur: "4.4s" },
] as const;

const SNOW_FLAKES = [
  { left: "5%", delay: "0s", dur: "4.4s", size: 3 },
  { left: "14%", delay: "-1.2s", dur: "5.2s", size: 2 },
  { left: "24%", delay: "-2.8s", dur: "4.1s", size: 3 },
  { left: "35%", delay: "-0.7s", dur: "5.0s", size: 2 },
  { left: "47%", delay: "-3.3s", dur: "4.6s", size: 3 },
  { left: "58%", delay: "-1.9s", dur: "5.4s", size: 2 },
  { left: "69%", delay: "-2.4s", dur: "4.2s", size: 3 },
  { left: "80%", delay: "-0.5s", dur: "4.9s", size: 2 },
  { left: "91%", delay: "-3.0s", dur: "4.5s", size: 3 },
] as const;

function PixelHatOverlay({
  hat,
  offsetX = 0,
  offsetY = 0,
}: {
  hat: CompanionHatId;
  offsetX?: number;
  offsetY?: number;
}) {
  if (hat === "none") return null;

  return (
    <g transform={`translate(${offsetX}, ${offsetY})`}>
      {hat === "sprout" && (
        <>
          <rect x="13" y="1" width="1" height="2" fill="#4f8e4d" />
          <rect x="11" y="0" width="2" height="1" fill={OUTLINE} />
          <rect x="11" y="-1" width="2" height="1" fill="#8fd66e" />
          <rect x="12" y="0" width="1" height="1" fill="#63b058" />
          <rect x="14" y="0" width="2" height="1" fill="#8fd66e" />
          <rect x="14" y="-1" width="1" height="1" fill="#c9f298" />
        </>
      )}

      {hat === "beanie" && (
        <>
          <rect x="12" y="-1" width="3" height="2" fill={OUTLINE} />
          <rect x="13" y="-1" width="1" height="1" fill="#f7efe4" />
          <rect x="11" y="0" width="5" height="2" fill={OUTLINE} />
          <rect x="10" y="1" width="7" height="3" fill={OUTLINE} />
          <rect x="11" y="1" width="5" height="1" fill="#c45c6e" />
          <rect x="10" y="2" width="7" height="1" fill="#9c3f50" />
          <rect x="10" y="3" width="7" height="1" fill="#f2d5da" />
          <rect x="12" y="3" width="1" height="1" fill="#d9a5b0" />
          <rect x="15" y="3" width="1" height="1" fill="#d9a5b0" />
        </>
      )}

      {hat === "headphones" && (
        <>
          <rect x="10" y="2" width="7" height="1" fill={OUTLINE} />
          <rect x="11" y="2" width="5" height="1" fill="#5e525c" />
          <rect x="9" y="3" width="1" height="3" fill={OUTLINE} />
          <rect x="10" y="4" width="2" height="3" fill={OUTLINE} />
          <rect x="10" y="5" width="1" height="1" fill="#d97288" />
          <rect x="16" y="3" width="1" height="3" fill={OUTLINE} />
        </>
      )}

      {hat === "grad-cap" && (
        <>
          <rect x="8" y="1" width="11" height="2" fill={OUTLINE} />
          <rect x="9" y="1" width="9" height="1" fill="#3a3340" />
          <rect x="11" y="0" width="5" height="1" fill={OUTLINE} />
          <rect x="12" y="0" width="3" height="1" fill="#4f4657" />
          <rect x="11" y="2" width="5" height="2" fill="#2e2833" />
          <rect x="16" y="2" width="1" height="3" fill="#f4be5e" />
          <rect x="16" y="5" width="2" height="1" fill="#d9942d" />
          <rect x="13" y="1" width="1" height="1" fill="#f4be5e" />
        </>
      )}

      {hat === "wizard" && (
        <>
          <rect x="8" y="2" width="11" height="2" fill={OUTLINE} />
          <rect x="9" y="2" width="9" height="1" fill="#493b78" />
          <rect x="10" y="0" width="6" height="2" fill={OUTLINE} />
          <rect x="11" y="0" width="4" height="2" fill="#5d4c96" />
          <rect x="11" y="-2" width="4" height="2" fill={OUTLINE} />
          <rect x="12" y="-2" width="2" height="2" fill="#705cb0" />
          <rect x="13" y="-4" width="2" height="2" fill={OUTLINE} />
          <rect x="13" y="-3" width="1" height="1" fill="#8873cc" />
          <rect x="11" y="1" width="4" height="1" fill="#f4be5e" />
          <rect x="13" y="-1" width="1" height="1" fill="#ffe985" />
        </>
      )}

      {hat === "crown" && (
        <>
          <rect x="10" y="1" width="7" height="3" fill={OUTLINE} />
          <rect x="10" y="0" width="1" height="1" fill={OUTLINE} />
          <rect x="13" y="-1" width="1" height="2" fill={OUTLINE} />
          <rect x="16" y="0" width="1" height="1" fill={OUTLINE} />
          <rect x="11" y="1" width="5" height="2" fill="#f4be5e" />
          <rect x="13" y="0" width="1" height="2" fill="#ffe785" />
          <rect x="11" y="2" width="1" height="1" fill="#eb7e8d" />
          <rect x="13" y="2" width="1" height="1" fill="#7eb8e6" />
          <rect x="15" y="2" width="1" height="1" fill="#eb7e8d" />
        </>
      )}
    </g>
  );
}

export function PixelHatPreview({ hat, size = 40 }: { hat: CompanionHatId; size?: number }) {
  if (hat === "none") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 12"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="block"
      >
        <rect x="3" y="5" width="10" height="2" fill="#8d837a" />
        <rect x="5" y="3" width="6" height="1" fill="#b8aea5" />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="7 -5 13 12"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block"
    >
      <PixelHatOverlay hat={hat} />
    </svg>
  );
}

/**
 * Connected tails for all 5 pets: every tail overlaps the body outline solidly
 * (x=4..5 when seated, x=3..4 when running) so there is never a gap in any frame.
 */
function AnimalTail({
  animal,
  pose,
  swish,
  offsetY,
}: {
  animal: CompanionAnimalId;
  pose: "sit" | "run";
  swish: number;
  offsetY: number;
}) {
  const p = ANIMAL_PALETTES[animal];
  const baseX = pose === "run" ? 3 : 4;
  const baseY = pose === "run" ? 10 : 12;

  if (animal === "cat") {
    // Graceful S-wave calico tail solidly rooted into the haunch at (baseX, baseY)
    const tipShift = pose === "run" ? -1 : swish; // -1, 0, +1
    return (
      <g transform={`translate(0, ${offsetY})`}>
        {/* Solid connection bridge overlapping torso outline */}
        <rect x={baseX - 1} y={baseY - 1} width="3" height="2" fill={OUTLINE} />
        <rect x={baseX - 1} y={baseY - 1} width="2" height="1" fill={p.saddle} />
        {pose === "run" ? (
          <>
            <rect x={baseX - 3} y={baseY - 2} width="3" height="2" fill={OUTLINE} />
            <rect x={baseX - 2} y={baseY - 2} width="2" height="1" fill={p.bodyHi} />
            <rect x={baseX - 3} y={baseY - 2} width="1" height="1" fill={p.shade} />
          </>
        ) : (
          <>
            <rect x={baseX - 2} y={baseY - 3} width="2" height="3" fill={OUTLINE} />
            <rect x={baseX - 2} y={baseY - 3} width="1" height="2" fill={p.saddle} />
            <rect x={baseX - 2 + tipShift} y={baseY - 5} width="2" height="3" fill={OUTLINE} />
            <rect x={baseX - 2 + tipShift} y={baseY - 4} width="1" height="1" fill={p.bodyHi} />
            <rect x={baseX - 2 + tipShift} y={baseY - 5} width="1" height="1" fill={p.shade} />
          </>
        )}
      </g>
    );
  }

  if (animal === "red-panda") {
    const waveY = swish === 0 ? 0 : -1;
    return (
      <g transform={`translate(0, ${offsetY + waveY})`}>
        <rect x={baseX - 4} y={baseY - 2} width="6" height="4" fill={OUTLINE} />
        <rect x={baseX - 3} y={baseY - 1} width="5" height="2" fill={p.body} />
        <rect x={baseX - 3} y={baseY - 1} width="1" height="2" fill={p.muzzle} />
        <rect x={baseX - 1} y={baseY - 1} width="1" height="2" fill={p.saddle} />
        <rect x={baseX - 4} y={baseY - 1} width="1" height="2" fill={p.shade} />
      </g>
    );
  }

  if (animal === "bunny") {
    return (
      <g transform={`translate(${swish === 1 ? -1 : 0}, ${offsetY})`}>
        <rect x={baseX - 2} y={baseY - 1} width="4" height="3" fill={OUTLINE} />
        <rect x={baseX - 1} y={baseY} width="2" height="1" fill="#ffffff" />
      </g>
    );
  }

  if (animal === "corgi") {
    return (
      <g transform={`translate(0, ${offsetY + (swish !== 0 ? -1 : 0)})`}>
        <rect x={baseX - 1} y={baseY - 2} width="3" height="2" fill={OUTLINE} />
        <rect x={baseX - 1} y={baseY - 1} width="1" height="1" fill={p.bodyHi} />
      </g>
    );
  }

  // Pug curly tail solidly attached to rump
  return (
    <g transform={`translate(${swish === 1 ? -1 : 0}, ${offsetY})`}>
      <rect x={baseX - 2} y={baseY - 2} width="4" height="3" fill={OUTLINE} />
      <rect x={baseX - 1} y={baseY - 1} width="2" height="1" fill={p.body} />
      <rect x={baseX - 1} y={baseY - 2} width="1" height="1" fill={p.bodyHi} />
    </g>
  );
}

function AnimalEars({
  animal,
  offsetY,
  earMode,
}: {
  animal: CompanionAnimalId;
  offsetY: number;
  earMode: number;
}) {
  const p = ANIMAL_PALETTES[animal];

  if (animal === "bunny") {
    const flopRight = earMode === 1;
    return (
      <g transform={`translate(0, ${offsetY})`}>
        {/* Back tall ear */}
        <rect x="9" y="-2" width="3" height="6" fill={OUTLINE} />
        <rect x="10" y="-1" width="1" height="5" fill={p.bodyHi} />
        <rect x="10" y="0" width="1" height="3" fill={p.earInner} />
        {/* Front ear with playful flop idle frame */}
        {flopRight ? (
          <>
            <rect x="13" y="1" width="4" height="3" fill={OUTLINE} />
            <rect x="14" y="2" width="2" height="1" fill={p.earInner} />
          </>
        ) : (
          <>
            <rect x="13" y="-2" width="3" height="6" fill={OUTLINE} />
            <rect x="14" y="-1" width="1" height="5" fill={p.body} />
            <rect x="14" y="0" width="1" height="3" fill={p.earInner} />
          </>
        )}
      </g>
    );
  }

  if (animal === "cat") {
    return (
      <g transform={`translate(0, ${offsetY})`}>
        <rect x="10" y="1" width="3" height="3" fill={OUTLINE} />
        <rect x="11" y="2" width="1" height="2" fill={p.saddle} />
        <rect x="11" y="3" width="1" height="1" fill={p.earInner} />
        <rect x="14" y="1" width="3" height="3" fill={OUTLINE} />
        <rect x="15" y="2" width="1" height="2" fill={p.shade} />
        <rect x="15" y="3" width="1" height="1" fill={p.earInner} />
      </g>
    );
  }

  if (animal === "corgi") {
    // Alternating left / right ear bounce idle
    const leftBounce = earMode === 1 ? -1 : 0;
    const rightBounce = earMode === 2 ? -1 : 0;
    return (
      <g transform={`translate(0, ${offsetY})`}>
        <g transform={`translate(0, ${leftBounce})`}>
          <rect x="9" y="1" width="3" height="4" fill={OUTLINE} />
          <rect x="10" y="2" width="1" height="2" fill={p.earInner} />
        </g>
        <g transform={`translate(0, ${rightBounce})`}>
          <rect x="14" y="1" width="3" height="4" fill={OUTLINE} />
          <rect x="15" y="2" width="1" height="2" fill={p.earInner} />
        </g>
      </g>
    );
  }

  if (animal === "red-panda") {
    return (
      <g transform={`translate(0, ${offsetY})`}>
        <rect x="9" y="2" width="3" height="3" fill={OUTLINE} />
        <rect x="10" y="3" width="1" height="1" fill={p.earInner} />
        <rect x="14" y="2" width="3" height="3" fill={OUTLINE} />
        <rect x="15" y="3" width="1" height="1" fill={p.earInner} />
      </g>
    );
  }

  // Pug floppy ear
  return (
    <g transform={`translate(0, ${offsetY})`}>
      <rect x="10" y="5" width="2" height="2" fill={p.earInner} />
    </g>
  );
}

/**
 * Cute glossy dark-black pixel eye (2x2 with 1px white sparkle glint)
 * clearly legible against every pet's face!
 */
function CutePetEye({
  x,
  y,
  blink,
  napping,
  ringColor,
}: {
  x: number;
  y: number;
  blink: boolean;
  napping: boolean;
  ringColor?: string;
}) {
  if (napping || blink) {
    return <rect x={x} y={y + 1} width="2" height="1" fill={EYE_BLACK} />;
  }
  return (
    <>
      {ringColor && <rect x={x - 1} y={y} width="3" height="2" fill={ringColor} />}
      <rect x={x} y={y} width="2" height="2" fill={EYE_BLACK} />
      <rect x={x} y={y} width="1" height="1" fill={EYE_GLINT} />
    </>
  );
}

export function CompanionSprite({
  animal = "pug",
  hat = "none",
  pose = "sit",
  idleTick = 0,
  stride = 0,
  hovered = false,
  reducedMotion = false,
  mood = "idle",
  width = 44,
  height = 46,
}: {
  animal?: CompanionAnimalId;
  hat?: CompanionHatId;
  pose?: "sit" | "run";
  idleTick?: number;
  stride?: StrideIndex;
  hovered?: boolean;
  reducedMotion?: boolean;
  mood?: PugMoodState;
  width?: number;
  height?: number;
}) {
  const p = ANIMAL_PALETTES[animal];
  const tick24 = idleTick % 24;
  const napping = mood === "napping";
  const studying = mood === "studying";
  const cheering = mood === "cheering";
  const isRunning = pose === "run";

  // Distinct per-animal idle behaviors
  const catGrooming =
    !isRunning && !reducedMotion && !napping && animal === "cat" && [10, 11, 12, 13].includes(tick24);
  const redPandaStanding =
    !isRunning && !reducedMotion && !napping && animal === "red-panda" && [14, 15, 16, 17].includes(tick24);
  const bunnyNoseTwitch =
    !isRunning && !reducedMotion && !napping && animal === "bunny" && idleTick % 3 === 1;
  const earMode = isRunning
    ? 0
    : animal === "bunny"
      ? [8, 9, 10].includes(tick24)
        ? 1
        : 0
      : animal === "corgi"
        ? tick24 % 6 === 1
          ? 1
          : tick24 % 6 === 4
            ? 2
            : 0
        : 0;

  const tailSwish = reducedMotion || napping
    ? 0
    : animal === "cat"
      ? [0, 1, 0, -1][Math.floor(tick24 / 2) % 4]
      : animal === "corgi"
        ? idleTick % 2 === 0
          ? 1
          : 0
        : hovered || cheering
          ? idleTick % 2 === 0
            ? 1
            : 0
          : [0, 2, 4, 12, 14, 16, 20, 22].includes(tick24)
            ? 1
            : 0;

  const breathUp =
    !isRunning &&
    !reducedMotion &&
    (napping
      ? idleTick % 6 === 2 || idleTick % 6 === 3
      : hovered || cheering
        ? idleTick % 2 === 1
        : idleTick % 4 === 1 || idleTick % 4 === 2);

  const pant =
    !reducedMotion &&
    !napping &&
    (animal === "pug" || animal === "corgi") &&
    (isRunning
      ? stride !== 2
      : hovered || cheering || [1, 2, 3, 5, 6, 13, 14, 15, 17, 18].includes(tick24));

  const blink =
    !isRunning &&
    !reducedMotion &&
    !hovered &&
    !napping &&
    (catGrooming || [9, 19, 21].includes(tick24));

  const earPerk =
    !isRunning && !reducedMotion && !napping && animal === "pug" && [7, 8, 16].includes(tick24);

  // Unique Bunny high-arc hop when running!
  const hopY = isRunning
    ? animal === "bunny"
      ? stride === 1
        ? -4
        : stride === 2
          ? -3
          : 0
      : stride === 1
        ? -2
        : stride === 2
          ? -1
          : 0
    : redPandaStanding
      ? -2
      : breathUp
        ? -1
        : 0;

  const tailOffsetY = isRunning ? (stride === 1 ? -1 : stride === 3 ? 1 : 0) : 0;
  const earOffsetY = isRunning ? (stride === 1 ? -1 : stride === 3 ? 1 : 0) : earPerk ? -1 : 0;
  const hatOffsetY = animal === "bunny" ? -2 : animal === "cat" || animal === "corgi" ? -1 : 0;

  const legRects: PixelRect[] = isRunning
    ? stride === 0
      ? [
          { x: 2, y: 12, w: 3, h: 2, fill: OUTLINE },
          { x: 2, y: 12, w: 2, h: 1, fill: p.shade },
          { x: 4, y: 13, w: 2, h: 3, fill: OUTLINE },
          { x: 5, y: 12, w: 1, h: 2, fill: p.body },
          { x: 13, y: 12, w: 2, h: 3, fill: OUTLINE },
          { x: 13, y: 12, w: 1, h: 2, fill: p.bodyHi },
          { x: 16, y: 12, w: 3, h: 2, fill: OUTLINE },
          { x: 16, y: 12, w: 2, h: 1, fill: p.shade },
        ]
      : stride === 1
        ? [
            { x: 4, y: 12, w: 2, h: 2, fill: OUTLINE },
            { x: 4, y: 12, w: 1, h: 1, fill: p.shade },
            { x: 6, y: 13, w: 2, h: 2, fill: OUTLINE },
            { x: 13, y: 13, w: 2, h: 2, fill: OUTLINE },
            { x: 15, y: 12, w: 2, h: 2, fill: OUTLINE },
            { x: 15, y: 12, w: 1, h: 1, fill: p.body },
          ]
        : stride === 2
          ? [
              { x: 7, y: 12, w: 2, h: 3, fill: OUTLINE },
              { x: 7, y: 12, w: 1, h: 2, fill: p.shade },
              { x: 9, y: 13, w: 2, h: 3, fill: OUTLINE },
              { x: 9, y: 12, w: 1, h: 2, fill: p.body },
              { x: 11, y: 13, w: 2, h: 3, fill: OUTLINE },
              { x: 12, y: 12, w: 1, h: 2, fill: p.bodyHi },
              { x: 13, y: 12, w: 2, h: 2, fill: OUTLINE },
            ]
          : [
              { x: 3, y: 13, w: 2, h: 3, fill: OUTLINE },
              { x: 4, y: 12, w: 1, h: 2, fill: p.shade },
              { x: 6, y: 12, w: 2, h: 3, fill: OUTLINE },
              { x: 6, y: 12, w: 1, h: 2, fill: p.body },
              { x: 14, y: 13, w: 2, h: 3, fill: OUTLINE },
              { x: 14, y: 12, w: 1, h: 2, fill: p.bodyHi },
              { x: 16, y: 12, w: 2, h: 3, fill: OUTLINE },
              { x: 16, y: 12, w: 1, h: 1, fill: p.shade },
            ]
    : [];

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 -7 22 24"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block select-none transition-[width,height] duration-250 ease-out"
    >
      {/* Trailing dust puffs while running */}
      {isRunning && stride === 0 && (
        <>
          <rect x="0" y="15" width="2" height="1" fill={DUST_LIGHT} fillOpacity="0.6" />
          <rect x="2" y="14" width="1" height="1" fill={DUST_MID} fillOpacity="0.45" />
        </>
      )}
      {isRunning && stride === 1 && (
        <>
          <rect x="0" y="14" width="1" height="1" fill={DUST_MID} fillOpacity="0.38" />
          <rect x="2" y="15" width="1" height="1" fill={DUST_LIGHT} fillOpacity="0.32" />
        </>
      )}
      {isRunning && stride === 3 && (
        <>
          <rect x="0" y="15" width="2" height="2" fill={DUST_LIGHT} fillOpacity="0.6" />
          <rect x="1" y="14" width="1" height="1" fill={DUST_MID} fillOpacity="0.45" />
        </>
      )}

      {isRunning ? (
        <g transform={`translate(1, ${hopY})`}>
          <AnimalTail animal={animal} pose="run" swish={tailSwish} offsetY={tailOffsetY} />

          {/* Running torso */}
          <rect x="3" y="8" width="12" height="5" fill={OUTLINE} />
          <rect x="4" y="9" width="10" height="3" fill={p.body} />
          <rect x="6" y="9" width="4" height="2" fill={p.saddle} />
          <rect x="4" y="11" width="9" height="1" fill={p.belly} />
          <rect x="11" y="9" width="3" height="2" fill={p.bodyHi} />

          {legRects.map((r, i) => (
            <rect key={i} x={r.x} y={r.y} width={r.w ?? 1} height={r.h ?? 1} fill={r.fill} />
          ))}

          {/* Running head */}
          <rect x="11" y="3" width="5" height="1" fill={OUTLINE} />
          <rect x="9" y="4" width="8" height="1" fill={OUTLINE} />
          <rect x="9" y="5" width="9" height="4" fill={OUTLINE} />
          <rect x="15" y="9" width="3" height="1" fill={OUTLINE} />
          <rect x="18" y="6" width="1" height="3" fill={OUTLINE} />
          <rect x="11" y="4" width="5" height="5" fill={p.body} />
          <rect x="12" y="4" width="3" height="2" fill={p.bodyHi} />
          <rect x="16" y="5" width="1" height="1" fill={p.body} />
          <rect x="14" y="7" width="4" height="2" fill={p.muzzle} />
          <rect x="17" y="7" width="1" height="1" fill={p.nose} />

          <AnimalEars animal={animal} offsetY={earOffsetY} earMode={earMode} />

          {/* Expressive glossy black eye */}
          <CutePetEye x={13} y={5} blink={false} napping={false} ringColor={p.eyeRing} />

          {studying && (
            <>
              <rect x="11" y="9" width="5" height="2" fill={BANDANA_MAIN} />
              <rect x="10" y="10" width="2" height="1" fill={BANDANA_SHADOW} />
              <rect x="12" y="5" width="3" height="1" fill={GLASSES_RIM} />
              <rect x="15" y="6" width="1" height="1" fill={GLASSES_LENS} fillOpacity="0.8" />
            </>
          )}

          {pant && (
            <>
              <rect x="15" y="9" width="2" height="1" fill={TONGUE_SHADE} />
              <rect x="16" y="9" width="1" height="2" fill={TONGUE} />
            </>
          )}

          <PixelHatOverlay hat={hat} offsetY={hatOffsetY} />
        </g>
      ) : (
        <>
          <AnimalTail animal={animal} pose="sit" swish={tailSwish} offsetY={0} />

          {/* Seated back & haunches grounded at y=16 */}
          <rect x="8" y="8" width="3" height="1" fill={OUTLINE} />
          <rect x="6" y="9" width="5" height="1" fill={OUTLINE} />
          <rect x="5" y="10" width="11" height="1" fill={OUTLINE} />
          <rect x="4" y="11" width="12" height="4" fill={OUTLINE} />
          <rect x="5" y="15" width="11" height="1" fill={OUTLINE} />

          <rect x="7" y="10" width="4" height="1" fill={p.bodyHi} />
          <rect x="5" y="11" width="10" height="3" fill={p.body} />
          <rect x="7" y="11" width="3" height="2" fill={p.saddle} />
          <rect x="5" y="12" width="3" height="3" fill={p.shade} />
          <rect x="13" y="11" width="2" height="3" fill={p.belly} />

          {/* Tucked hind paw */}
          <rect x="8" y="14" width="3" height="2" fill={p.bodyHi} />
          <rect x="7" y="16" width="4" height="1" fill={OUTLINE} />

          {/* Front legs (cat lifts paw during grooming; red panda raises paws when standing!) */}
          {catGrooming ? (
            <>
              <rect x="11" y="13" width="4" height="3" fill={OUTLINE} />
              <rect x="12" y="12" width="1" height="4" fill={p.body} />
              <rect x="13" y="13" width="1" height="3" fill={p.shade} />
              <rect x="12" y="16" width="3" height="1" fill={OUTLINE} />
              {/* Raised grooming paw touching cheek */}
              <rect x="15" y="8" width="2" height="3" fill={OUTLINE} />
              <rect x="15" y="9" width="1" height="2" fill={p.bodyHi} />
            </>
          ) : redPandaStanding ? (
            <>
              <rect x="11" y="13" width="4" height="3" fill={OUTLINE} />
              <rect x="12" y="12" width="2" height="4" fill={p.belly} />
              <rect x="12" y="16" width="3" height="1" fill={OUTLINE} />
              {/* Cute raised red panda arms! */}
              <rect x="15" y="8" width="2" height="3" fill={OUTLINE} />
              <rect x="15" y="9" width="1" height="2" fill={p.shade} />
            </>
          ) : (
            <>
              <rect x="11" y="13" width="5" height="3" fill={OUTLINE} />
              <rect x="12" y="12" width="1" height="4" fill={p.body} />
              <rect x="13" y="13" width="1" height="3" fill={p.shade} />
              <rect x="14" y="12" width="1" height="4" fill={p.belly} />
              <rect x="12" y="16" width="4" height="1" fill={OUTLINE} />
            </>
          )}

          {/* Breathing / standing chest & head */}
          <g transform={`translate(0, ${hopY})`}>
            <rect x="10" y="9" width="6" height="4" fill={OUTLINE} />
            <rect x="11" y="8" width="4" height="5" fill={p.body} />
            <rect x="13" y="9" width="2" height="4" fill={p.belly} />
            <rect x="11" y="9" width="2" height="1" fill={p.shade} />

            {/* Head outline */}
            <rect x="11" y="3" width="5" height="1" fill={OUTLINE} />
            <rect x="9" y="4" width="8" height="1" fill={OUTLINE} />
            <rect x="9" y="5" width="9" height="4" fill={OUTLINE} />
            <rect x="10" y="9" width="1" height="1" fill={OUTLINE} />
            <rect x="15" y="9" width="3" height="1" fill={OUTLINE} />
            <rect x="18" y="6" width="1" height="3" fill={OUTLINE} />

            {/* Head fill */}
            <rect x="11" y="4" width="5" height="5" fill={p.body} />
            <rect x="12" y="4" width="3" height="2" fill={p.bodyHi} />
            <rect x="16" y="5" width="1" height="1" fill={p.body} />

            {/* Species coat markings */}
            {animal === "cat" && <rect x="11" y="4" width="2" height="2" fill={p.saddle} />}
            {animal === "red-panda" && (
              <>
                <rect x="11" y="6" width="2" height="2" fill={p.muzzle} />
                <rect x="14" y="4" width="1" height="1" fill={p.muzzle} />
              </>
            )}

            {/* Muzzle & nose (kept low so the black eye sits cleanly on light fur!) */}
            <rect x="14" y="7" width="4" height="2" fill={p.muzzle} />
            <rect
              x="17"
              y={bunnyNoseTwitch ? 6 : 7}
              width="1"
              height="1"
              fill={p.nose}
            />

            {/* Rosy cute cheeks on cat, corgi, bunny */}
            {(animal === "cat" || animal === "corgi" || animal === "bunny") && (
              <rect x="12" y="7" width="1" height="1" fill={CHEEK_BLUSH} />
            )}

            <AnimalEars animal={animal} offsetY={earOffsetY} earMode={earMode} />

            {/* Glossy black cute eye clearly visible on ALL 5 animals */}
            <CutePetEye
              x={13}
              y={5}
              blink={blink}
              napping={napping}
              ringColor={p.eyeRing}
            />

            {studying && (
              <>
                <rect x="11" y="9" width="5" height="2" fill={BANDANA_MAIN} />
                <rect x="10" y="10" width="2" height="1" fill={BANDANA_SHADOW} />
                <rect x="12" y="11" width="2" height="1" fill={BANDANA_MAIN} />
                <rect x="12" y="5" width="4" height="1" fill={GLASSES_RIM} />
                <rect x="15" y="6" width="1" height="1" fill={GLASSES_LENS} fillOpacity="0.8" />
                <rect x="12" y="7" width="4" height="1" fill={GLASSES_RIM} />
              </>
            )}

            {pant && (
              <>
                <rect x="15" y="10" width="2" height="1" fill={OUTLINE} />
                <rect x="15" y="9" width="2" height="1" fill={TONGUE_SHADE} />
                <rect x="16" y="9" width="1" height="2" fill={TONGUE} />
              </>
            )}

            <PixelHatOverlay hat={hat} offsetY={hatOffsetY} />
          </g>
        </>
      )}
    </svg>
  );
}

/**
 * Fluffy sculpted pixel clouds modeled on Picture 6 (fixed pixel scale, never stretched).
 */
function PixelCloud({
  size = "md",
  night,
  className,
}: {
  size?: "sm" | "md" | "lg";
  night: boolean;
  className?: string;
}) {
  const cTop = night ? "#4f6285" : "#ffffff";
  const cMid = night ? "#3b4c6b" : "#dceeff";
  const cShade = night ? "#283652" : "#b5d6f5";
  const cBase = night ? "#1f2b42" : "#97c1eb";
  const scale = size === "lg" ? 1.25 : size === "sm" ? 0.85 : 1;

  if (size === "sm") {
    return (
      <svg
        width={Math.round(36 * scale)}
        height={Math.round(14 * scale)}
        viewBox="0 0 18 7"
        shapeRendering="crispEdges"
        className={className}
      >
        <rect x="6" y="0" width="5" height="1" fill={cTop} />
        <rect x="4" y="1" width="9" height="2" fill={cTop} />
        <rect x="2" y="2" width="13" height="2" fill={cMid} />
        <rect x="3" y="2" width="9" height="1" fill={cTop} />
        <rect x="1" y="4" width="16" height="1" fill={cShade} />
        <rect x="0" y="5" width="18" height="1" fill={cBase} />
        <rect x="2" y="6" width="14" height="1" fill={cBase} opacity="0.6" />
      </svg>
    );
  }

  return (
    <svg
      width={Math.round(56 * scale)}
      height={Math.round(22 * scale)}
      viewBox="0 0 28 11"
      shapeRendering="crispEdges"
      className={className}
    >
      <rect x="11" y="0" width="6" height="1" fill={cTop} />
      <rect x="9" y="1" width="10" height="2" fill={cTop} />
      <rect x="5" y="3" width="17" height="2" fill={cTop} />
      <rect x="14" y="2" width="6" height="2" fill={cTop} />
      <rect x="3" y="4" width="21" height="2" fill={cMid} />
      <rect x="6" y="4" width="12" height="1" fill={cTop} />
      <rect x="2" y="6" width="24" height="2" fill={cShade} />
      <rect x="4" y="6" width="9" height="1" fill={cMid} />
      <rect x="16" y="6" width="7" height="1" fill={cMid} />
      <rect x="1" y="8" width="26" height="1" fill={cBase} />
      <rect x="3" y="9" width="22" height="1" fill={cBase} opacity="0.85" />
    </svg>
  );
}

function PixelCloudsOverlay({
  reducedMotion,
  night,
}: {
  reducedMotion: boolean;
  night: boolean;
}) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-[44px] overflow-hidden">
      <div
        className={`absolute top-[4px] left-[7%] ${reducedMotion ? "" : "pug-cloud-drift-slow"}`}
      >
        <PixelCloud size="sm" night={night} />
      </div>
      <div
        className={`absolute top-[7px] left-[38%] ${reducedMotion ? "" : "pug-cloud-drift-mid"}`}
      >
        <PixelCloud size="md" night={night} />
      </div>
      <div
        className={`absolute top-[3px] right-[9%] ${reducedMotion ? "" : "pug-cloud-drift-slow"}`}
      >
        <PixelCloud size="sm" night={night} />
      </div>
    </div>
  );
}

function PixelSunOverlay({
  reducedMotion,
  warmWeather,
}: {
  reducedMotion: boolean;
  warmWeather: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-[6px] right-[10px] z-[3]"
    >
      <svg
        width={warmWeather ? "46" : "36"}
        height={warmWeather ? "46" : "36"}
        viewBox="0 0 18 18"
        shapeRendering="crispEdges"
        className="block"
      >
        <g className={reducedMotion ? undefined : "pug-pixel-sun-pulse"} style={{ transformOrigin: "9px 9px" }}>
          <rect x="8" y="0" width="2" height="2" fill="#ffe785" />
          <rect x="8" y="16" width="2" height="2" fill="#ffe785" />
          <rect x="0" y="8" width="2" height="2" fill="#ffe785" />
          <rect x="16" y="8" width="2" height="2" fill="#ffe785" />
          <rect x="2" y="2" width="2" height="2" fill="#ffd15c" />
          <rect x="14" y="2" width="2" height="2" fill="#ffd15c" />
          <rect x="2" y="14" width="2" height="2" fill="#ffd15c" />
          <rect x="14" y="14" width="2" height="2" fill="#ffd15c" />
        </g>
        <rect x="6" y="4" width="6" height="10" fill="#f7b731" />
        <rect x="4" y="6" width="10" height="6" fill="#f7b731" />
        <rect x="5" y="5" width="8" height="8" fill="#ffd859" />
        <rect x="6" y="6" width="5" height="5" fill="#fff2a6" />
        <rect x="6" y="6" width="2" height="2" fill="#ffffff" />
      </svg>
    </div>
  );
}

function PixelRainOverlay({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[6] overflow-hidden">
      <div className="absolute top-[2px] left-[4%] opacity-90">
        <PixelCloud size="md" night />
      </div>
      <div className="absolute top-[1px] left-[39%] opacity-95">
        <PixelCloud size="lg" night />
      </div>
      <div className="absolute top-[3px] right-[5%] opacity-90">
        <PixelCloud size="md" night />
      </div>

      {!reducedMotion && (
        <>
          {PIXEL_RAIN_DROPS.map((drop, idx) => (
            <span
              key={idx}
              className="pug-pixel-rain-drop absolute top-0 h-[7px] w-[2px]"
              style={{
                left: drop.left,
                backgroundColor: "#a8d6ff",
                boxShadow: "0 -2px 0 rgba(168, 214, 255, 0.4)",
                animationDelay: drop.delay,
                animationDuration: drop.duration,
              }}
            />
          ))}
          <span className="pug-pixel-splash absolute bottom-[4px] left-[14%] h-[2px] w-[6px]" style={{ backgroundColor: "#dcf0ff", animationDelay: "0s" }} />
          <span className="pug-pixel-splash absolute bottom-[6px] left-[38%] h-[2px] w-[6px]" style={{ backgroundColor: "#dcf0ff", animationDelay: "-0.42s" }} />
          <span className="pug-pixel-splash absolute bottom-[5px] left-[62%] h-[2px] w-[6px]" style={{ backgroundColor: "#dcf0ff", animationDelay: "-0.19s" }} />
          <span className="pug-pixel-splash absolute bottom-[4px] left-[84%] h-[2px] w-[6px]" style={{ backgroundColor: "#dcf0ff", animationDelay: "-0.65s" }} />
        </>
      )}
    </div>
  );
}

const SCENE_IMAGE_MAP: Partial<Record<CompanionBackgroundId, string>> = {
  meadow: "/pug-meadow.jpg",
  sakura: "/scenes/sakura.webp",
  desk: "/scenes/desk.webp",
  "night-camp": "/scenes/night-camp.webp",
  "snow-cabin": "/scenes/snow-cabin.webp",
  boardwalk: "/scenes/boardwalk.webp",
};

const OCEAN_GLINTS = [
  { left: "14%", bottom: "60%", width: 6, delay: "0s" },
  { left: "34%", bottom: "55%", width: 8, delay: "-1.1s" },
  { left: "58%", bottom: "63%", width: 7, delay: "-2.0s" },
  { left: "72%", bottom: "52%", width: 9, delay: "-0.6s" },
  { left: "86%", bottom: "57%", width: 6, delay: "-1.6s" },
] as const;

export const CompanionSceneBackdrop = memo(function CompanionSceneBackdrop({
  background = "meadow",
  meadowMood,
  meadowWeather,
  isNightSky,
  reducedMotion,
  suspended,
  isRunning,
  phase,
}: {
  background?: CompanionBackgroundId;
  meadowMood: MeadowMood;
  meadowWeather: MeadowWeather;
  isNightSky: boolean;
  reducedMotion: boolean;
  suspended: boolean;
  isRunning: boolean;
  phase: "init" | "run-right" | "rest-right" | "run-left" | "rest-left";
  bloomCount?: number;
}) {
  const effectiveNight = isNightSky || background === "night-camp";
  const showSun =
    meadowWeather === "warm" &&
    background !== "night-camp" &&
    background !== "desk";
  const showClouds =
    meadowWeather !== "rain" &&
    background !== "desk" &&
    background !== "night-camp";
  const sceneSrc = SCENE_IMAGE_MAP[background] ?? "/pug-meadow.jpg";
  const animState = suspended ? "paused" : "running";
  const isMeadow = background === "meadow";

  return (
    <div
      aria-hidden="true"
      className={`pug-meadow-sky-${meadowMood} pug-meadow-weather-${meadowWeather} pointer-events-none absolute inset-0 z-0 overflow-hidden select-none`}
      style={{ animationPlayState: animState }}
    >
      {/* Lush 16-bit panoramic pixel-art scene image + scene-locked overlays */}
      <div
        className="relative h-full w-full"
        style={{
          transform: `translate3d(${
            reducedMotion
              ? 0
              : phase === "run-right" || phase === "rest-right"
                ? -6
                : 6
          }px, 0, 0)`,
          transition: isRunning
            ? "transform 1650ms cubic-bezier(0.32, 0.04, 0.24, 1)"
            : "transform 700ms ease-out",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={sceneSrc}
          alt=""
          width={isMeadow ? 512 : 768}
          height={isMeadow ? 286 : 288}
          className={`h-full w-full object-cover object-bottom ${
            isMeadow
              ? "pug-meadow-breeze"
              : background === "night-camp"
                ? ""
                : "pug-scene-tintable"
          }`}
          style={{
            imageRendering: "pixelated",
            animationPlayState: animState,
          }}
        />

        {/* Scene-locked 8:3 overlay container anchored to bottom to match object-bottom */}
        {!isMeadow && !reducedMotion && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[3] aspect-[8/3] w-full">
            {/* Sakura stone lantern gentle candle glow */}
            {background === "sakura" && (
              <span
                className="pug-star-twinkle absolute h-[6px] w-[6px] -translate-x-1/2 translate-y-1/2"
                style={{
                  left: "24.4%",
                  bottom: "48.3%",
                  backgroundColor: "#fff0a6",
                  opacity: 0.72,
                  animationDuration: "2.4s",
                  animationPlayState: animState,
                }}
              />
            )}

            {/* Study desk ceramic mug rising pixel steam */}
            {background === "desk" && (
              <>
                <span
                  className="pug-steam-rise absolute h-[3px] w-[3px] -translate-x-1/2"
                  style={{
                    left: "66.8%",
                    bottom: "49%",
                    backgroundColor: "#f7f1e5",
                    animationDelay: "0s",
                    animationPlayState: animState,
                  }}
                />
                <span
                  className="pug-steam-rise absolute h-[3px] w-[3px] -translate-x-1/2"
                  style={{
                    left: "68.2%",
                    bottom: "49%",
                    backgroundColor: "#efe4d0",
                    animationDelay: "-1.1s",
                    animationPlayState: animState,
                  }}
                />
                <span
                  className="pug-mote-float absolute h-[2px] w-[2px]"
                  style={{
                    left: "78%",
                    bottom: "42%",
                    backgroundColor: "#fff5bd",
                    animationDelay: "-0.8s",
                    animationPlayState: animState,
                  }}
                />
                <span
                  className="pug-mote-float absolute h-[2px] w-[2px]"
                  style={{
                    left: "84%",
                    bottom: "49%",
                    backgroundColor: "#ffe99e",
                    animationDelay: "-2.7s",
                    animationPlayState: animState,
                  }}
                />
              </>
            )}

            {/* Night camp flickering pixel campfire flame + rising embers */}
            {background === "night-camp" && (
              <>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 9 9"
                  shapeRendering="crispEdges"
                  className="pug-pixel-flame absolute -translate-x-1/2"
                  style={{
                    left: "50%",
                    bottom: "37.5%",
                    transformOrigin: "center bottom",
                    animationPlayState: animState,
                  }}
                >
                  <rect x="2" y="6" width="5" height="2" fill="#e35d2d" />
                  <rect x="1" y="5" width="7" height="2" fill="#ff8f2e" />
                  <rect x="2" y="3" width="5" height="3" fill="#ffbe3b" />
                  <rect x="3" y="2" width="3" height="3" fill="#ffe673" />
                  <rect x="4" y="1" width="1" height="2" fill="#fff8d6" />
                  <rect x="6" y="3" width="1" height="1" fill="#ff8f2e" />
                </svg>
                <span
                  className="pug-ember-rise absolute h-[2px] w-[2px]"
                  style={{
                    left: "49.4%",
                    bottom: "46%",
                    backgroundColor: "#ffbe3b",
                    animationDelay: "0s",
                    animationPlayState: animState,
                  }}
                />
                <span
                  className="pug-ember-rise absolute h-[2px] w-[2px]"
                  style={{
                    left: "51.0%",
                    bottom: "45%",
                    backgroundColor: "#ff8f2e",
                    animationDelay: "-0.9s",
                    animationPlayState: animState,
                  }}
                />
                <span
                  className="pug-ember-rise absolute h-[2px] w-[2px]"
                  style={{
                    left: "50.1%",
                    bottom: "47%",
                    backgroundColor: "#fff09c",
                    animationDelay: "-1.7s",
                    animationPlayState: animState,
                  }}
                />
              </>
            )}

            {/* Snowy cabin rising white pixel chimney smoke */}
            {background === "snow-cabin" && (
              <>
                <span
                  className="pug-steam-rise absolute h-[4px] w-[4px] -translate-x-1/2"
                  style={{
                    left: "85.3%",
                    bottom: "83%",
                    backgroundColor: "#f7fbff",
                    animationDelay: "0s",
                    animationPlayState: animState,
                  }}
                />
                <span
                  className="pug-steam-rise absolute h-[3px] w-[4px] -translate-x-1/2"
                  style={{
                    left: "86.2%",
                    bottom: "83%",
                    backgroundColor: "#dcebf7",
                    animationDelay: "-1.2s",
                    animationPlayState: animState,
                  }}
                />
              </>
            )}

            {/* Ocean boardwalk twinkling sunlit water glints */}
            {background === "boardwalk" &&
              meadowWeather !== "rain" &&
              OCEAN_GLINTS.map((g, idx) => (
                <span
                  key={idx}
                  className="pug-star-twinkle absolute h-[2px]"
                  style={{
                    left: g.left,
                    bottom: g.bottom,
                    width: `${g.width}px`,
                    backgroundColor: "#ffffff",
                    animationDelay: g.delay,
                    animationDuration: "2.2s",
                    animationPlayState: animState,
                  }}
                />
              ))}
          </div>
        )}
      </div>

      {/* Subtle sculpted pixel clouds (meadow only; other scenes bake crisp pixel clouds) */}
      {showClouds && isMeadow && (
        <PixelCloudsOverlay reducedMotion={reducedMotion} night={effectiveNight} />
      )}

      {/* Pixel sun when Warm weather is active */}
      {showSun && (
        <PixelSunOverlay reducedMotion={reducedMotion} warmWeather={meadowWeather === "warm"} />
      )}

      {/* Subtle theme veil */}
      <div className="pug-meadow-atmosphere" />

      {/* Night pixel moon & twinkling stars for meadow night mood */}
      {effectiveNight && isMeadow && (
        <svg
          width="240"
          height="42"
          viewBox="0 0 120 21"
          shapeRendering="crispEdges"
          className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-[42px] w-full"
        >
          <rect x="97" y="4" width="3" height="1" fill="#f7efc8" />
          <rect x="96" y="5" width="2" height="3" fill="#f7efc8" />
          <rect x="98" y="8" width="2" height="1" fill="#f7efc8" />
          <rect x="100" y="6" width="1" height="2" fill="#e9dca2" />
          <rect x="14" y="5" width="1" height="1" fill="#f8f2d4" className="pug-star-twinkle" />
          <rect x="31" y="8" width="1" height="1" fill="#dce8ff" className="pug-star-twinkle" style={{ animationDelay: "-1.1s" }} />
          <rect x="54" y="4" width="1" height="1" fill="#f8f2d4" className="pug-star-twinkle" style={{ animationDelay: "-2.3s" }} />
          <rect x="76" y="7" width="1" height="1" fill="#dce8ff" className="pug-star-twinkle" style={{ animationDelay: "-0.7s" }} />
          <rect x="111" y="6" width="1" height="1" fill="#f8f2d4" className="pug-star-twinkle" style={{ animationDelay: "-1.8s" }} />
        </svg>
      )}

      {/* Sakura falling pixel petals */}
      {background === "sakura" && !reducedMotion && (
        <div className="pointer-events-none absolute inset-0 z-[5]">
          {SAKURA_PETALS.map((pt, idx) => (
            <span
              key={idx}
              className="pug-pixel-petal-fall absolute top-0"
              style={{
                left: pt.left,
                width: idx % 3 === 0 ? "4px" : "3px",
                height: idx % 2 === 0 ? "3px" : "2px",
                backgroundColor: idx % 2 === 0 ? "#ffb8ce" : "#ffd9e5",
                animationDelay: pt.delay,
                animationDuration: pt.dur,
                animationPlayState: animState,
              }}
            />
          ))}
        </div>
      )}

      {/* Falling blocky pixel snowflakes */}
      {background === "snow-cabin" && !reducedMotion && (
        <div className="pointer-events-none absolute inset-0 z-[5]">
          {SNOW_FLAKES.map((sf, idx) => (
            <span
              key={idx}
              className="pug-pixel-snow-fall absolute top-0"
              style={{
                left: sf.left,
                width: `${sf.size}px`,
                height: `${sf.size}px`,
                backgroundColor: "#ffffff",
                animationDelay: sf.delay,
                animationDuration: sf.dur,
                animationPlayState: animState,
              }}
            />
          ))}
        </div>
      )}

      {/* Pixel pollen motes or fireflies */}
      {background !== "snow-cabin" && background !== "desk" && (
        <>
          <span
            className={`${effectiveNight ? "pug-firefly-drift" : "pug-mote-float"} absolute bottom-[26px] left-[16%] h-[2px] w-[2px]`}
            style={{
              backgroundColor: effectiveNight ? "#d8ff7a" : "#fff7b2",
              animationDelay: "0s",
              animationPlayState: animState,
            }}
          />
          <span
            className={`${effectiveNight ? "pug-firefly-drift" : "pug-mote-float"} absolute bottom-[34px] left-[42%] h-[3px] w-[3px]`}
            style={{
              backgroundColor: effectiveNight ? "#f6f08a" : "#ffe99e",
              animationDelay: "-2.1s",
              animationPlayState: animState,
            }}
          />
          <span
            className={`${effectiveNight ? "pug-firefly-drift" : "pug-mote-float"} absolute bottom-[24px] left-[70%] h-[2px] w-[2px]`}
            style={{
              backgroundColor: effectiveNight ? "#d8ff7a" : "#fff7b2",
              animationDelay: "-4.4s",
              animationPlayState: animState,
            }}
          />
        </>
      )}

      {/* Pixel butterfly on clear day meadow/sakura */}
      {(isMeadow || background === "sakura") &&
        !effectiveNight &&
        meadowWeather !== "rain" && (
          <div
            className="pug-butterfly-flight absolute top-[18px] left-0 z-[5]"
            style={{ animationPlayState: animState }}
          >
            <svg
              width="12"
              height="10"
              viewBox="0 0 6 5"
              shapeRendering="crispEdges"
              className="pug-wing-flap block"
              style={{ animationPlayState: animState }}
            >
              <rect x="0" y="0" width="2" height="2" fill="#fbf8ea" />
              <rect x="4" y="0" width="2" height="2" fill="#fbf8ea" />
              <rect x="1" y="1" width="1" height="2" fill="#f4be5e" />
              <rect x="4" y="1" width="1" height="2" fill="#f4be5e" />
              <rect x="2" y="1" width="2" height="3" fill="#2d4c3e" />
            </svg>
          </div>
        )}

      {/* Pixel coastal seagull drifting across sunny boardwalk sky */}
      {background === "boardwalk" &&
        !effectiveNight &&
        meadowWeather !== "rain" &&
        !reducedMotion && (
          <div
            className="pug-gull-glide absolute top-[10px] left-0 z-[4]"
            style={{ animationPlayState: animState }}
          >
            <svg width="14" height="6" viewBox="0 0 7 3" shapeRendering="crispEdges" className="block">
              <rect x="0" y="0" width="2" height="1" fill="#ffffff" />
              <rect x="2" y="1" width="1" height="1" fill="#d9eefc" />
              <rect x="3" y="2" width="1" height="1" fill="#5e6b78" />
              <rect x="4" y="1" width="1" height="1" fill="#d9eefc" />
              <rect x="5" y="0" width="2" height="1" fill="#ffffff" />
            </svg>
          </div>
        )}

      {/* Blocky pixel rain clouds + drops + splashes */}
      {meadowWeather === "rain" && <PixelRainOverlay reducedMotion={reducedMotion} />}
    </div>
  );
});
