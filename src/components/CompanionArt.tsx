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
const EYE = "#ffffff";
const TONGUE = "#e67e90";
const TONGUE_SHADE = "#c45a6e";
const DUST_LIGHT = "#d6ec9a";
const DUST_MID = "#7cc06c";
const BANDANA_MAIN = "#b04a5a";
const BANDANA_SHADOW = "#7d313d";
const GLASSES_RIM = "#4d3c3a";
const GLASSES_LENS = "#cfe7ff";

const MEADOW_GRASS_DARK = "#2d5f49";
const MEADOW_GRASS_MID = "#5a9c5f";
const MEADOW_GRASS_BRIGHT = "#a5df6e";
const MEADOW_GRASS_TIP = "#d3f08c";
const MEADOW_FLOWER_WHITE = "#fbf8ea";
const MEADOW_FLOWER_GOLD = "#f4be5e";
const MEADOW_FLOWER_PINK = "#eb7e8d";
const MEADOW_FLOWER_BLUE = "#7eb8e6";
const MEADOW_FLOWER_LILAC = "#c99ae6";

interface AnimalPalette {
  body: string;
  bodyHi: string;
  saddle: string;
  shade: string;
  muzzle: string;
  nose: string;
  earInner: string;
  belly: string;
}

const ANIMAL_PALETTES: Record<CompanionAnimalId, AnimalPalette> = {
  pug: {
    body: "#e8cf9d",
    bodyHi: "#f3dfb4",
    saddle: "#9c8868",
    shade: "#8a5452",
    muzzle: "#3d3534",
    nose: "#6b6062",
    earInner: "#3d3534",
    belly: "#f3dfb4",
  },
  cat: {
    body: "#fbf6ea",
    bodyHi: "#ffffff",
    saddle: "#e0924d",
    shade: "#574a4d",
    muzzle: "#f7e3db",
    nose: "#df7f90",
    earInner: "#eba3ae",
    belly: "#ffffff",
  },
  corgi: {
    body: "#e5a055",
    bodyHi: "#f4bd76",
    saddle: "#c47c39",
    shade: "#a8622a",
    muzzle: "#faf3e6",
    nose: "#36282a",
    earInner: "#f2c8b8",
    belly: "#faf3e6",
  },
  bunny: {
    body: "#f2ebe4",
    bodyHi: "#ffffff",
    saddle: "#d7ccc8",
    shade: "#bfb0a8",
    muzzle: "#ffffff",
    nose: "#eb94a3",
    earInner: "#f0b4c0",
    belly: "#ffffff",
  },
  "red-panda": {
    body: "#c9623b",
    bodyHi: "#e28455",
    saddle: "#8c3d27",
    shade: "#4a2e2c",
    muzzle: "#faf0df",
    nose: "#2c1e1f",
    earInner: "#faf0df",
    belly: "#422727",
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
          {/* Golden tassel */}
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
          {/* Star trim */}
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
        <rect x="3" y="5" width="10" height="2" fill="var(--border-control)" />
        <rect x="5" y="3" width="6" height="1" fill="var(--border-subtle)" />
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

function AnimalTail({
  animal,
  x,
  y,
}: {
  animal: CompanionAnimalId;
  x: number;
  y: number;
}) {
  const p = ANIMAL_PALETTES[animal];
  if (animal === "cat") {
    return (
      <g transform={`translate(${x}, ${y})`}>
        <rect x="2" y="7" width="2" height="5" fill={OUTLINE} />
        <rect x="1" y="6" width="2" height="2" fill={OUTLINE} />
        <rect x="2" y="7" width="1" height="4" fill={p.saddle} />
        <rect x="2" y="10" width="1" height="1" fill={p.shade} />
        <rect x="1" y="7" width="1" height="1" fill={p.bodyHi} />
      </g>
    );
  }
  if (animal === "red-panda") {
    return (
      <g transform={`translate(${x}, ${y})`}>
        <rect x="0" y="9" width="5" height="4" fill={OUTLINE} />
        <rect x="1" y="10" width="4" height="2" fill={p.body} />
        <rect x="1" y="10" width="1" height="2" fill={p.muzzle} />
        <rect x="3" y="10" width="1" height="2" fill={p.saddle} />
        <rect x="0" y="10" width="1" height="2" fill={p.shade} />
      </g>
    );
  }
  if (animal === "bunny") {
    return (
      <g transform={`translate(${x}, ${y})`}>
        <rect x="2" y="11" width="3" height="3" fill={OUTLINE} />
        <rect x="2" y="12" width="2" height="1" fill="#ffffff" />
      </g>
    );
  }
  if (animal === "corgi") {
    return (
      <g transform={`translate(${x}, ${y})`}>
        <rect x="3" y="10" width="2" height="2" fill={OUTLINE} />
        <rect x="3" y="11" width="1" height="1" fill={p.bodyHi} />
      </g>
    );
  }
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="2" y="10" width="3" height="3" fill={OUTLINE} />
      <rect x="2" y="11" width="2" height="1" fill={p.body} />
      <rect x="3" y="10" width="1" height="1" fill={p.bodyHi} />
    </g>
  );
}

function AnimalEars({
  animal,
  offsetY,
}: {
  animal: CompanionAnimalId;
  offsetY: number;
}) {
  const p = ANIMAL_PALETTES[animal];
  if (animal === "bunny") {
    return (
      <g transform={`translate(0, ${offsetY})`}>
        <rect x="9" y="-1" width="3" height="5" fill={OUTLINE} />
        <rect x="10" y="0" width="1" height="4" fill={p.bodyHi} />
        <rect x="10" y="1" width="1" height="2" fill={p.earInner} />
        <rect x="13" y="-1" width="3" height="5" fill={OUTLINE} />
        <rect x="14" y="0" width="1" height="4" fill={p.body} />
        <rect x="14" y="1" width="1" height="2" fill={p.earInner} />
      </g>
    );
  }
  if (animal === "cat") {
    return (
      <g transform={`translate(0, ${offsetY})`}>
        <rect x="10" y="2" width="2" height="3" fill={OUTLINE} />
        <rect x="11" y="3" width="1" height="1" fill={p.saddle} />
        <rect x="14" y="2" width="2" height="3" fill={OUTLINE} />
        <rect x="15" y="3" width="1" height="1" fill={p.shade} />
      </g>
    );
  }
  if (animal === "corgi") {
    return (
      <g transform={`translate(0, ${offsetY})`}>
        <rect x="9" y="1" width="3" height="4" fill={OUTLINE} />
        <rect x="10" y="2" width="1" height="2" fill={p.earInner} />
        <rect x="14" y="1" width="3" height="4" fill={OUTLINE} />
        <rect x="15" y="2" width="1" height="2" fill={p.earInner} />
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
  return (
    <g transform={`translate(0, ${offsetY})`}>
      <rect x="10" y="5" width="2" height="2" fill={p.muzzle} />
    </g>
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
    (isRunning
      ? stride !== 2
      : hovered || cheering || [1, 2, 3, 5, 6, 13, 14, 15, 17, 18].includes(tick24));
  const tailWag =
    !reducedMotion &&
    !napping &&
    (hovered || cheering
      ? idleTick % 2 === 0
      : [0, 2, 4, 12, 14, 16, 20, 22].includes(tick24));
  const blink = !isRunning && !reducedMotion && !hovered && !napping && [9, 19, 21].includes(tick24);
  const earPerk = !isRunning && !reducedMotion && !napping && [7, 8, 16].includes(tick24);

  const upperOffsetY = isRunning ? (stride === 1 ? -2 : stride === 2 ? -1 : 0) : breathUp ? -1 : 0;
  const tailOffsetX = isRunning ? 0 : tailWag ? -1 : 0;
  const tailOffsetY = isRunning ? (stride === 1 ? -1 : stride === 3 ? 1 : 0) : tailWag ? -1 : 0;
  const earOffsetY = isRunning ? (stride === 1 ? -1 : stride === 3 ? 1 : 0) : earPerk ? -1 : 0;
  const hatOffsetY = animal === "bunny" ? -1 : 0;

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
      viewBox="0 -6 22 23"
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
        <g transform={`translate(1, ${upperOffsetY})`}>
          <AnimalTail animal={animal} x={0} y={tailOffsetY} />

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
          <rect x="14" y="6" width="4" height="3" fill={p.muzzle} />
          <rect x="16" y="7" width="2" height="2" fill={p.nose} />

          <AnimalEars animal={animal} offsetY={earOffsetY} />
          <rect x="14" y="6" width="1" height="1" fill={EYE} />

          {studying && (
            <>
              <rect x="11" y="9" width="5" height="2" fill={BANDANA_MAIN} />
              <rect x="10" y="10" width="2" height="1" fill={BANDANA_SHADOW} />
              <rect x="13" y="5" width="3" height="1" fill={GLASSES_RIM} />
              <rect x="13" y="6" width="1" height="1" fill={GLASSES_RIM} />
              <rect x="15" y="6" width="1" height="1" fill={GLASSES_LENS} fillOpacity="0.8" />
              <rect x="13" y="7" width="3" height="1" fill={GLASSES_RIM} />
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
          <AnimalTail animal={animal} x={tailOffsetX} y={tailOffsetY} />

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

          {/* Front legs */}
          <rect x="11" y="13" width="5" height="3" fill={OUTLINE} />
          <rect x="12" y="12" width="1" height="4" fill={p.body} />
          <rect x="13" y="13" width="1" height="3" fill={p.shade} />
          <rect x="14" y="12" width="1" height="4" fill={p.belly} />
          <rect x="12" y="16" width="4" height="1" fill={OUTLINE} />

          {/* Breathing chest & head */}
          <g transform={`translate(0, ${upperOffsetY})`}>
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

            {/* Calico spot / panda mask accents */}
            {animal === "cat" && <rect x="11" y="4" width="2" height="2" fill={p.saddle} />}
            {animal === "red-panda" && (
              <>
                <rect x="11" y="6" width="2" height="2" fill={p.muzzle} />
                <rect x="14" y="4" width="1" height="1" fill={p.muzzle} />
              </>
            )}

            {/* Muzzle & nose */}
            <rect x="14" y="6" width="4" height="3" fill={p.muzzle} />
            <rect x="16" y="7" width="2" height="2" fill={p.nose} />

            <AnimalEars animal={animal} offsetY={earOffsetY} />

            {napping ? (
              <rect x="14" y="6" width="2" height="1" fill={OUTLINE} />
            ) : (
              <rect x="14" y="6" width="1" height="1" fill={blink ? OUTLINE : EYE} />
            )}

            {studying && (
              <>
                <rect x="11" y="9" width="5" height="2" fill={BANDANA_MAIN} />
                <rect x="10" y="10" width="2" height="1" fill={BANDANA_SHADOW} />
                <rect x="12" y="11" width="2" height="1" fill={BANDANA_MAIN} />
                <rect x="13" y="5" width="3" height="1" fill={GLASSES_RIM} />
                <rect x="13" y="6" width="1" height="1" fill={GLASSES_RIM} />
                <rect x="15" y="6" width="1" height="1" fill={GLASSES_LENS} fillOpacity="0.8" />
                <rect x="13" y="7" width="3" height="1" fill={GLASSES_RIM} />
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
        {/* Stepped pixel sun rays */}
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
        {/* Crisp stepped pixel sun disc */}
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
      {/* Crisp pixel storm cloud strips across top */}
      <svg
        width="240"
        height="26"
        viewBox="0 0 120 13"
        preserveAspectRatio="xMidYMin slice"
        shapeRendering="crispEdges"
        className="absolute inset-x-0 top-0 h-[26px] w-full opacity-90"
      >
        <rect x="6" y="2" width="22" height="5" fill="#3a4c61" />
        <rect x="10" y="0" width="14" height="3" fill="#4f647d" />
        <rect x="8" y="6" width="18" height="2" fill="#2c3a4b" />

        <rect x="44" y="3" width="28" height="5" fill="#354659" />
        <rect x="49" y="1" width="17" height="3" fill="#4b6078" />
        <rect x="46" y="7" width="23" height="2" fill="#263342" />

        <rect x="86" y="2" width="26" height="5" fill="#3a4c61" />
        <rect x="92" y="0" width="14" height="3" fill="#526982" />
        <rect x="88" y="6" width="22" height="2" fill="#2c3a4b" />
      </svg>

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
          {/* Blocky pixel splash droplets hitting the ground */}
          <span
            className="pug-pixel-splash absolute bottom-[4px] left-[14%] h-[2px] w-[6px]"
            style={{ backgroundColor: "#dcf0ff", animationDelay: "0s" }}
          />
          <span
            className="pug-pixel-splash absolute bottom-[6px] left-[38%] h-[2px] w-[6px]"
            style={{ backgroundColor: "#dcf0ff", animationDelay: "-0.42s" }}
          />
          <span
            className="pug-pixel-splash absolute bottom-[5px] left-[62%] h-[2px] w-[6px]"
            style={{ backgroundColor: "#dcf0ff", animationDelay: "-0.19s" }}
          />
          <span
            className="pug-pixel-splash absolute bottom-[4px] left-[84%] h-[2px] w-[6px]"
            style={{ backgroundColor: "#dcf0ff", animationDelay: "-0.65s" }}
          />
        </>
      )}
    </div>
  );
}

function LivelyPixelGrassLayer({
  tone = "meadow",
  reducedMotion,
  bloomCount,
}: {
  tone?: "meadow" | "sakura" | "night" | "snow" | "sand";
  reducedMotion: boolean;
  bloomCount: number;
}) {
  const dark =
    tone === "sakura"
      ? "#3f7052"
      : tone === "night"
        ? "#18332c"
        : tone === "snow"
          ? "#8fa8ba"
          : tone === "sand"
            ? "#5b8e60"
            : MEADOW_GRASS_DARK;
  const mid =
    tone === "sakura"
      ? "#6da86f"
      : tone === "night"
        ? "#2a5443"
        : tone === "snow"
          ? "#c7dae8"
          : tone === "sand"
            ? "#85b874"
            : MEADOW_GRASS_MID;
  const bright =
    tone === "sakura"
      ? "#b5e08e"
      : tone === "night"
        ? "#40785a"
        : tone === "snow"
          ? "#eef6fc"
          : tone === "sand"
            ? "#b4d98c"
            : MEADOW_GRASS_BRIGHT;
  const tip =
    tone === "snow"
      ? "#ffffff"
      : tone === "night"
        ? "#63a378"
        : MEADOW_GRASS_TIP;

  const swayA = reducedMotion ? undefined : "pug-grass-wave-a";
  const swayB = reducedMotion ? undefined : "pug-grass-wave-b";
  const swayC = reducedMotion ? undefined : "pug-grass-wave-c";

  const tufts = [3, 12, 22, 32, 42, 52, 62, 72, 82, 92, 102, 112];

  return (
    <svg
      width="240"
      height="32"
      viewBox="0 0 120 16"
      preserveAspectRatio="xMidYMax slice"
      shapeRendering="crispEdges"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] h-[30px] w-full"
    >
      {/* Back denser midground pixel turf strip */}
      <rect x="0" y="14" width="120" height="2" fill={dark} />
      {tufts.map((tx, idx) => {
        const cls = idx % 3 === 0 ? swayA : idx % 3 === 1 ? swayB : swayC;
        return (
          <g
            key={`mg-${tx}`}
            className={cls}
            style={{ transformOrigin: `${tx + 2}px 16px` }}
          >
            <rect x={tx} y="11" width="1" height="5" fill={dark} />
            <rect x={tx + 2} y="9" width="1" height="7" fill={mid} />
            <rect x={tx + 4} y="10" width="1" height="6" fill={bright} />
            {idx % 2 === 0 && <rect x={tx + 2} y="8" width="1" height="1" fill={tip} />}
            <rect x={tx + 6} y="11" width="1" height="5" fill={mid} />
            <rect x={tx + 7} y="12" width="1" height="4" fill={dark} />
          </g>
        );
      })}

      {/* Foreground lively flower & tall blade accents */}
      <g className={swayB} style={{ transformOrigin: "14px 16px" }}>
        <rect x="13" y="10" width="1" height="6" fill={mid} />
        <rect x="12" y="9" width="1" height="1" fill={tone === "sakura" ? "#ffc2d1" : MEADOW_FLOWER_WHITE} />
        <rect x="14" y="9" width="1" height="1" fill={tone === "sakura" ? "#ffc2d1" : MEADOW_FLOWER_WHITE} />
        <rect x="13" y="8" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
      </g>
      <g className={swayC} style={{ transformOrigin: "40px 16px" }}>
        <rect x="39" y="9" width="1" height="7" fill={bright} />
        <rect x="38" y="8" width="3" height="1" fill={tone === "snow" ? MEADOW_FLOWER_BLUE : MEADOW_FLOWER_PINK} />
        <rect x="39" y="7" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
      </g>
      <g className={swayA} style={{ transformOrigin: "68px 16px" }}>
        <rect x="67" y="10" width="1" height="6" fill={mid} />
        <rect x="66" y="9" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
        <rect x="68" y="9" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
        <rect x="67" y="8" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
      </g>
      <g className={swayB} style={{ transformOrigin: "96px 16px" }}>
        <rect x="95" y="9" width="1" height="7" fill={bright} />
        <rect x="94" y="8" width="1" height="1" fill={tone === "sakura" ? "#ffb3c6" : MEADOW_FLOWER_LILAC} />
        <rect x="96" y="8" width="1" height="1" fill={tone === "sakura" ? "#ffb3c6" : MEADOW_FLOWER_WHITE} />
        <rect x="95" y="7" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
      </g>

      {/* Session-earned blooms */}
      {bloomCount >= 1 && (
        <g className={swayA} style={{ transformOrigin: "26px 16px" }}>
          <rect x="26" y="11" width="1" height="5" fill={mid} />
          <rect x="25" y="10" width="1" height="1" fill={MEADOW_FLOWER_PINK} />
          <rect x="27" y="10" width="1" height="1" fill={MEADOW_FLOWER_PINK} />
          <rect x="26" y="9" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
        </g>
      )}
      {bloomCount >= 2 && (
        <g className={swayC} style={{ transformOrigin: "56px 16px" }}>
          <rect x="56" y="10" width="1" height="6" fill={bright} />
          <rect x="55" y="9" width="3" height="1" fill={MEADOW_FLOWER_GOLD} />
          <rect x="56" y="8" width="1" height="1" fill="#fff5b8" />
        </g>
      )}
      {bloomCount >= 3 && (
        <g>
          <rect x="76" y="12" width="2" height="4" fill="#e9dfc7" />
          <rect x="75" y="10" width="4" height="2" fill="#b84a5a" />
          <rect x="76" y="10" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
        </g>
      )}
      {bloomCount >= 4 && (
        <g className={swayB} style={{ transformOrigin: "106px 16px" }}>
          <rect x="106" y="11" width="1" height="5" fill={mid} />
          <rect x="105" y="9" width="3" height="2" fill={MEADOW_FLOWER_BLUE} />
          <rect x="106" y="9" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
        </g>
      )}
      {bloomCount >= 5 && (
        <g className={swayA} style={{ transformOrigin: "48px 16px" }}>
          <rect x="48" y="10" width="1" height="6" fill={bright} />
          <rect x="47" y="9" width="3" height="1" fill={MEADOW_FLOWER_LILAC} />
          <rect x="48" y="8" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
        </g>
      )}
      {bloomCount >= 6 && (
        <g>
          <rect x="88" y="10" width="1" height="6" fill={OUTLINE} />
          <rect x="87" y="8" width="3" height="3" fill={OUTLINE} />
          <rect x="88" y="9" width="1" height="1" fill="#ffe785" />
        </g>
      )}
    </svg>
  );
}

export const CompanionSceneBackdrop = memo(function CompanionSceneBackdrop({
  background = "meadow",
  meadowMood,
  meadowWeather,
  isNightSky,
  reducedMotion,
  suspended,
  isRunning,
  phase,
  bloomCount,
}: {
  background?: CompanionBackgroundId;
  meadowMood: MeadowMood;
  meadowWeather: MeadowWeather;
  isNightSky: boolean;
  reducedMotion: boolean;
  suspended: boolean;
  isRunning: boolean;
  phase: "init" | "run-right" | "rest-right" | "run-left" | "rest-left";
  bloomCount: number;
}) {
  const showSun =
    meadowWeather === "warm" ||
    (!isNightSky &&
      meadowWeather === "clear" &&
      background !== "night-camp" &&
      background !== "desk");
  const showSunFinal = showSun && !(background === "night-camp" || background === "desk");
  const effectiveNight = isNightSky || background === "night-camp";

  return (
    <div
      aria-hidden="true"
      className={`pug-meadow-sky-${meadowMood} pug-meadow-weather-${meadowWeather} pointer-events-none absolute inset-0 z-0 overflow-hidden select-none`}
      style={suspended ? { animationPlayState: "paused" } : undefined}
    >
      {/* Background Scene Art */}
      {background === "meadow" && (
        <div
          className="h-full w-full"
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
            src="/pug-meadow.jpg"
            alt=""
            width={512}
            height={286}
            className="pug-meadow-breeze h-full w-full object-cover object-bottom"
            style={{
              imageRendering: "pixelated",
              animationPlayState: suspended ? "paused" : "running",
            }}
          />
        </div>
      )}

      {background === "sakura" && (
        <svg
          viewBox="0 0 160 64"
          preserveAspectRatio="xMidYMid slice"
          shapeRendering="crispEdges"
          className="h-full w-full"
        >
          <rect x="0" y="0" width="160" height="22" fill={effectiveNight ? "#242640" : "#ffdbe8"} />
          <rect x="0" y="22" width="160" height="22" fill={effectiveNight ? "#353354" : "#ffedf3"} />
          <rect x="0" y="44" width="160" height="20" fill={effectiveNight ? "#24473a" : "#7cb875"} />
          <rect x="0" y="54" width="160" height="10" fill={effectiveNight ? "#1a332a" : "#5a9c5f"} />
          {/* Stone path */}
          <rect x="0" y="57" width="160" height="5" fill={effectiveNight ? "#4f4b57" : "#dfd3c3"} />
          <rect x="18" y="58" width="10" height="2" fill={effectiveNight ? "#696370" : "#efe6d8"} />
          <rect x="54" y="59" width="12" height="2" fill={effectiveNight ? "#696370" : "#efe6d8"} />
          <rect x="96" y="58" width="14" height="2" fill={effectiveNight ? "#696370" : "#efe6d8"} />
          {/* Left Sakura Tree */}
          <rect x="20" y="26" width="6" height="28" fill="#5e3d35" />
          <rect x="10" y="10" width="26" height="18" fill="#f294b1" />
          <rect x="14" y="6" width="18" height="10" fill="#ffb8ce" />
          <rect x="18" y="8" width="10" height="6" fill="#ffd9e5" />
          {/* Right Sakura Tree */}
          <rect x="122" y="24" width="7" height="30" fill="#5e3d35" />
          <rect x="108" y="6" width="34" height="20" fill="#f294b1" />
          <rect x="114" y="2" width="22" height="12" fill="#ffb8ce" />
          <rect x="120" y="5" width="12" height="7" fill="#ffd9e5" />
        </svg>
      )}

      {background === "desk" && (
        <svg
          viewBox="0 0 160 64"
          preserveAspectRatio="xMidYMid slice"
          shapeRendering="crispEdges"
          className="h-full w-full"
        >
          {/* Cozy wood-paneled room */}
          <rect x="0" y="0" width="160" height="46" fill={effectiveNight ? "#2a2328" : "#efe2d0"} />
          <rect x="0" y="46" width="160" height="18" fill={effectiveNight ? "#3d2d28" : "#a8764c"} />
          <rect x="0" y="46" width="160" height="2" fill={effectiveNight ? "#594139" : "#c79465"} />
          {/* Window */}
          <rect x="66" y="6" width="32" height="26" fill={OUTLINE} />
          <rect x="68" y="8" width="28" height="22" fill={effectiveNight ? "#1c2842" : "#a6d5f7"} />
          <rect x="81" y="8" width="2" height="22" fill="#593f34" />
          <rect x="68" y="18" width="28" height="2" fill="#593f34" />
          {/* Bookshelf left */}
          <rect x="12" y="6" width="34" height="40" fill="#5c3e30" />
          <rect x="15" y="10" width="28" height="10" fill="#3a271f" />
          <rect x="17" y="12" width="4" height="8" fill="#c45c6e" />
          <rect x="22" y="11" width="3" height="9" fill="#5a9c5f" />
          <rect x="26" y="13" width="5" height="7" fill="#f4be5e" />
          <rect x="33" y="11" width="4" height="9" fill="#6387b8" />
          <rect x="15" y="24" width="28" height="10" fill="#3a271f" />
          <rect x="18" y="26" width="5" height="8" fill="#7c63a8" />
          <rect x="25" y="25" width="4" height="9" fill="#e0924d" />
          <rect x="31" y="27" width="6" height="7" fill="#d97f90" />
          {/* Desk lamp right */}
          <rect x="126" y="42" width="12" height="4" fill="#3b3235" />
          <rect x="131" y="24" width="2" height="18" fill="#5e5154" />
          <rect x="122" y="18" width="14" height="7" fill="#c48e47" />
          <rect x="124" y="23" width="10" height="2" fill="#ffe785" />
          {/* Potted pixel plant */}
          <rect x="108" y="38" width="8" height="8" fill="#b86b4b" />
          <rect x="107" y="37" width="10" height="2" fill="#cf7f5b" />
          <rect x="110" y="31" width="4" height="6" fill="#5a9c5f" />
          <rect x="108" y="29" width="3" height="4" fill="#8fd66e" />
          <rect x="113" y="28" width="3" height="4" fill="#8fd66e" />
        </svg>
      )}

      {background === "night-camp" && (
        <svg
          viewBox="0 0 160 64"
          preserveAspectRatio="xMidYMax slice"
          shapeRendering="crispEdges"
          className="h-full w-full"
        >
          <rect x="0" y="0" width="160" height="20" fill="#101829" />
          <rect x="0" y="20" width="160" height="22" fill="#1b2a42" />
          <rect x="0" y="42" width="160" height="22" fill="#17302a" />
          {/* Pine tree silhouettes */}
          <rect x="14" y="28" width="14" height="14" fill="#0f211e" />
          <rect x="17" y="20" width="8" height="10" fill="#0f211e" />
          <rect x="19" y="14" width="4" height="6" fill="#0f211e" />
          <rect x="124" y="26" width="18" height="16" fill="#0f211e" />
          <rect x="128" y="16" width="10" height="12" fill="#0f211e" />
          <rect x="131" y="10" width="4" height="6" fill="#0f211e" />
          {/* Tent */}
          <rect x="40" y="36" width="22" height="14" fill="#7d3947" />
          <rect x="44" y="30" width="14" height="6" fill="#9c4a5a" />
          <rect x="48" y="38" width="6" height="12" fill="#2b1b22" />
          {/* Pixel campfire */}
          <rect x="86" y="50" width="14" height="3" fill="#5c3e30" />
          <rect x="89" y="48" width="8" height="3" fill="#3a271f" />
          <g className={reducedMotion ? undefined : "pug-pixel-flame"} style={{ transformOrigin: "93px 49px" }}>
            <rect x="90" y="42" width="6" height="7" fill="#eb7331" />
            <rect x="91" y="39" width="4" height="5" fill="#f7b731" />
            <rect x="92" y="43" width="2" height="4" fill="#fff2a6" />
          </g>
        </svg>
      )}

      {background === "snow-cabin" && (
        <svg
          viewBox="0 0 160 64"
          preserveAspectRatio="xMidYMax slice"
          shapeRendering="crispEdges"
          className="h-full w-full"
        >
          <rect x="0" y="0" width="160" height="24" fill={effectiveNight ? "#1a2538" : "#9ec2de"} />
          <rect x="0" y="24" width="160" height="20" fill={effectiveNight ? "#2b3a54" : "#cfe4f2"} />
          <rect x="0" y="44" width="160" height="20" fill={effectiveNight ? "#a3b8cc" : "#eef6fc"} />
          <rect x="0" y="54" width="160" height="10" fill={effectiveNight ? "#8399b0" : "#d8e9f5"} />
          {/* Cabin */}
          <rect x="94" y="28" width="34" height="20" fill="#734b38" />
          <rect x="90" y="24" width="42" height="5" fill="#e6f2fa" />
          <rect x="96" y="18" width="30" height="7" fill="#ffffff" />
          <rect x="102" y="34" width="8" height="8" fill="#ffe085" />
          <rect x="105" y="34" width="2" height="8" fill="#734b38" />
          <rect x="116" y="35" width="7" height="13" fill="#4f3225" />
          {/* Snow pines */}
          <rect x="20" y="22" width="14" height="22" fill="#325954" />
          <rect x="22" y="16" width="10" height="8" fill="#eef6fc" />
          <rect x="44" y="28" width="12" height="16" fill="#274743" />
          <rect x="46" y="23" width="8" height="6" fill="#eef6fc" />
        </svg>
      )}

      {background === "boardwalk" && (
        <svg
          viewBox="0 0 160 64"
          preserveAspectRatio="xMidYMid slice"
          shapeRendering="crispEdges"
          className="h-full w-full"
        >
          <rect x="0" y="0" width="160" height="22" fill={effectiveNight ? "#1a2845" : "#87c9f2"} />
          <rect x="0" y="22" width="160" height="14" fill={effectiveNight ? "#2a3e63" : "#cdebfb"} />
          {/* Animated ocean band */}
          <rect x="0" y="36" width="160" height="14" fill={effectiveNight ? "#1e4b6b" : "#3a8fbf"} />
          <g className={reducedMotion ? undefined : "pug-pixel-wave-shift"}>
            <rect x="4" y="38" width="14" height="2" fill="#8fd6f2" />
            <rect x="38" y="42" width="18" height="2" fill="#8fd6f2" />
            <rect x="78" y="39" width="16" height="2" fill="#8fd6f2" />
            <rect x="118" y="43" width="20" height="2" fill="#8fd6f2" />
          </g>
          {/* Sandy beach + wooden boardwalk */}
          <rect x="0" y="49" width="160" height="15" fill={effectiveNight ? "#7d6b52" : "#edd29d"} />
          <rect x="0" y="54" width="160" height="10" fill={effectiveNight ? "#594333" : "#9c6d49"} />
          <rect x="10" y="46" width="3" height="10" fill="#6e4b30" />
          <rect x="50" y="46" width="3" height="10" fill="#6e4b30" />
          <rect x="90" y="46" width="3" height="10" fill="#6e4b30" />
          <rect x="130" y="46" width="3" height="10" fill="#6e4b30" />
          <rect x="0" y="47" width="160" height="2" fill="#b8845c" />
        </svg>
      )}

      {/* Pixel sun (crisp stepped pixels + rays, zero blurry radial gradient) */}
      {showSunFinal && (
        <PixelSunOverlay reducedMotion={reducedMotion} warmWeather={meadowWeather === "warm"} />
      )}

      {/* Subtle theme veil */}
      <div className="pug-meadow-atmosphere" />

      {/* Night / twilight pixel moon & twinkling stars */}
      {effectiveNight && background !== "desk" && (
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

      {/* Super-lively multi-layer pixel grass */}
      {background !== "desk" && (
        <LivelyPixelGrassLayer
          tone={
            background === "sakura"
              ? "sakura"
              : background === "night-camp"
                ? "night"
                : background === "snow-cabin"
                  ? "snow"
                  : background === "boardwalk"
                    ? "sand"
                    : "meadow"
          }
          reducedMotion={reducedMotion}
          bloomCount={bloomCount}
        />
      )}

      {/* Sakura falling pixel petals */}
      {background === "sakura" && !reducedMotion && (
        <div className="pointer-events-none absolute inset-0 z-[5]">
          {SAKURA_PETALS.map((pt, idx) => (
            <span
              key={idx}
              className="pug-pixel-petal-fall absolute top-0 h-[3px] w-[4px]"
              style={{
                left: pt.left,
                backgroundColor: idx % 2 === 0 ? "#ffb8ce" : "#ffd9e5",
                animationDelay: pt.delay,
                animationDuration: pt.dur,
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
              }}
            />
          ))}
        </div>
      )}

      {/* Pixel pollen motes (day/sunset) or glowing fireflies (night) */}
      {background !== "snow-cabin" && (
        <>
          <span
            className={`${effectiveNight ? "pug-firefly-drift" : "pug-mote-float"} absolute bottom-[26px] left-[16%] h-[2px] w-[2px]`}
            style={{
              backgroundColor: effectiveNight ? "#d8ff7a" : "#fff7b2",
              animationDelay: "0s",
            }}
          />
          <span
            className={`${effectiveNight ? "pug-firefly-drift" : "pug-mote-float"} absolute bottom-[34px] left-[42%] h-[3px] w-[3px]`}
            style={{
              backgroundColor: effectiveNight ? "#f6f08a" : "#ffe99e",
              animationDelay: "-2.1s",
            }}
          />
          <span
            className={`${effectiveNight ? "pug-firefly-drift" : "pug-mote-float"} absolute bottom-[24px] left-[70%] h-[2px] w-[2px]`}
            style={{
              backgroundColor: effectiveNight ? "#d8ff7a" : "#fff7b2",
              animationDelay: "-4.4s",
            }}
          />
        </>
      )}

      {/* Crisp pixel butterfly in clear daytime meadow/sakura */}
      {(background === "meadow" || background === "sakura") &&
        !effectiveNight &&
        meadowWeather !== "rain" && (
          <div className="pug-butterfly-flight absolute top-[18px] left-0 z-[5]">
            <svg
              width="12"
              height="10"
              viewBox="0 0 6 5"
              shapeRendering="crispEdges"
              className="pug-wing-flap block"
            >
              <rect x="0" y="0" width="2" height="2" fill="#fbf8ea" />
              <rect x="4" y="0" width="2" height="2" fill="#fbf8ea" />
              <rect x="1" y="1" width="1" height="2" fill="#f4be5e" />
              <rect x="4" y="1" width="1" height="2" fill="#f4be5e" />
              <rect x="2" y="1" width="2" height="3" fill="#2d4c3e" />
            </svg>
          </div>
        )}

      {/* Crisp pixelated rain clouds + blocky drops + ground splashes */}
      {meadowWeather === "rain" && <PixelRainOverlay reducedMotion={reducedMotion} />}
    </div>
  );
});
