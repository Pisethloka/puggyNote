"use client";

import { memo, useEffect, useRef, useState } from "react";
import type { ThemeId } from "@/types/notes";
import type { AmbientSoundId } from "@/lib/useFocusTimer";

type PugPhase = "init" | "run-right" | "rest-right" | "run-left" | "rest-left";
type StrideIndex = 0 | 1 | 2 | 3;
type MeadowMood = "day" | "sunset" | "twilight" | "night";
type MeadowWeather = "clear" | "rain" | "warm";
type PugMoodState = "idle" | "studying" | "napping" | "cheering";

const PUG_WIDTH_PX = 44;
const TRACK_PADDING_X = 6;
const RUN_DURATION_MS = 1650;
const REST_DURATION_MS = 30000;
const WELCOME_MESSAGE = "Welcome back!";
const WELCOME_BUBBLE_MS = 7500;
const ENCOURAGE_BUBBLE_MS = 6500;
const ENCOURAGING_MESSAGES = [
  "You got this!",
  "Keep going!",
  "One step at a time.",
  "Proud of you!",
  "Small wins count!",
  "Stay curious!",
  "Doing great!",
  "Take a breath.",
  "Keep it up!",
  "You are doing well!",
  "Nice focus today!",
  "Little by little!",
  "Believe in yourself!",
  "Almost there!",
] as const;

const PET_MESSAGES = [
  "Pets! Thank you!",
  "Happy tail wags!",
  "Best study buddy!",
  "Cozy vibes!",
] as const;

const RAIN_DROPS = [
  { left: "10%", delay: "0s", duration: "0.95s" },
  { left: "21%", delay: "-0.32s", duration: "1.05s" },
  { left: "33%", delay: "-0.65s", duration: "0.9s" },
  { left: "44%", delay: "-0.18s", duration: "1.1s" },
  { left: "56%", delay: "-0.51s", duration: "0.92s" },
  { left: "68%", delay: "-0.83s", duration: "1.02s" },
  { left: "79%", delay: "-0.26s", duration: "0.96s" },
  { left: "90%", delay: "-0.71s", duration: "1.08s" },
] as const;

interface PixelRect {
  x: number;
  y: number;
  w?: number;
  h?: number;
  fill: string;
}

const OUTLINE = "#241416";
const FAWN = "#e8cf9d";
const FAWN_HI = "#f3dfb4";
const SADDLE = "#9c8868";
const SHADE = "#8a5452";
const DARK = "#3d3534";
const NOSE = "#6b6062";
const EYE = "#ffffff";
const TONGUE = "#e67e90";
const TONGUE_SHADE = "#c45a6e";
const DUST_LIGHT = "#d6ec9a";
const DUST_MID = "#7cc06c";
const MEADOW_GRASS_DARK = "#2d5f49";
const MEADOW_GRASS_MID = "#5a9c5f";
const MEADOW_GRASS_BRIGHT = "#a5df6e";
const MEADOW_FLOWER_WHITE = "#fbf8ea";
const MEADOW_FLOWER_GOLD = "#f4be5e";
const MEADOW_FLOWER_PINK = "#eb7e8d";
const MEADOW_FLOWER_BLUE = "#7eb8e6";
const MEADOW_FLOWER_LILAC = "#c99ae6";
const BANDANA_MAIN = "#b04a5a";
const BANDANA_SHADOW = "#7d313d";
const GLASSES_RIM = "#4d3c3a";
const GLASSES_LENS = "#cfe7ff";

function themeToMood(theme?: ThemeId): MeadowMood {
  switch (theme) {
    case "sepia":
      return "sunset";
    case "slate":
      return "twilight";
    case "dark":
      return "night";
    default:
      return "day";
  }
}

const STRIDE_WRAPPERS: Record<StrideIndex, string> = {
  0: "rotate(-2.5deg) scaleX(1.04) scaleY(0.97)",
  1: "rotate(2.5deg) scaleX(0.98) scaleY(1.03)",
  2: "rotate(1deg) scaleX(0.95) scaleY(1.02)",
  3: "rotate(-1deg) scaleX(1.05) scaleY(0.94)",
};

function SitPugSprite({
  idleTick,
  hovered,
  reducedMotion,
  mood,
  width = 44,
  height = 34,
}: {
  idleTick: number;
  hovered: boolean;
  reducedMotion: boolean;
  mood: PugMoodState;
  width?: number;
  height?: number;
}) {
  const tick24 = idleTick % 24;
  const napping = mood === "napping";
  const studying = mood === "studying";
  const cheering = mood === "cheering";
  const breathUp =
    !reducedMotion &&
    (napping
      ? idleTick % 6 === 2 || idleTick % 6 === 3
      : hovered || cheering
        ? idleTick % 2 === 1
        : idleTick % 4 === 1 || idleTick % 4 === 2);
  const pant =
    !reducedMotion &&
    !napping &&
    (hovered ||
      cheering ||
      [1, 2, 3, 5, 6, 13, 14, 15, 17, 18].includes(tick24));
  const tailWag =
    !reducedMotion &&
    !napping &&
    (hovered || cheering
      ? idleTick % 2 === 0
      : [0, 2, 4, 12, 14, 16, 20, 22].includes(tick24));
  const blink = !reducedMotion && !hovered && !napping && [9, 19, 21].includes(tick24);
  const earPerk = !reducedMotion && !napping && [7, 8, 16].includes(tick24);

  const upperOffsetY = breathUp ? -1 : 0;
  const tailOffsetX = tailWag ? -1 : 0;
  const tailOffsetY = tailWag ? -1 : 0;
  const earOffsetY = earPerk ? -1 : 0;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 22 17"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block select-none transition-[width,height] duration-250 ease-out"
    >
      {/* Curly tail perched snugly behind lower seated rump */}
      <g transform={`translate(${tailOffsetX}, ${tailOffsetY})`}>
        <rect x="2" y="10" width="3" height="3" fill={OUTLINE} />
        <rect x="2" y="11" width="2" height="1" fill={FAWN} />
        <rect x="3" y="10" width="1" height="1" fill={FAWN_HI} />
      </g>

      {/* Sloped chunky seated back & haunches (grounded at y=16) */}
      <rect x="8" y="8" width="3" height="1" fill={OUTLINE} />
      <rect x="6" y="9" width="5" height="1" fill={OUTLINE} />
      <rect x="5" y="10" width="11" height="1" fill={OUTLINE} />
      <rect x="4" y="11" width="12" height="4" fill={OUTLINE} />
      <rect x="5" y="15" width="11" height="1" fill={OUTLINE} />

      {/* Haunch fawn fill, saddle patch & seated thigh curve */}
      <rect x="7" y="10" width="4" height="1" fill={FAWN_HI} />
      <rect x="5" y="11" width="10" height="3" fill={FAWN} />
      <rect x="7" y="11" width="3" height="2" fill={SADDLE} />
      <rect x="5" y="12" width="3" height="3" fill={SHADE} />
      <rect x="13" y="11" width="2" height="3" fill={FAWN_HI} />

      {/* Tucked hind paw resting flat on the line (separated cleanly from front paws) */}
      <rect x="8" y="14" width="3" height="2" fill={FAWN_HI} />
      <rect x="7" y="16" width="4" height="1" fill={OUTLINE} />

      {/* Planted stout front legs */}
      <rect x="11" y="13" width="5" height="3" fill={OUTLINE} />
      <rect x="12" y="12" width="1" height="4" fill={FAWN} />
      <rect x="13" y="13" width="1" height="3" fill={SHADE} />
      <rect x="14" y="12" width="1" height="4" fill={FAWN_HI} />
      <rect x="12" y="16" width="4" height="1" fill={OUTLINE} />

      {/* Breathing chunky chest & head nestled right into shoulders */}
      <g transform={`translate(0, ${upperOffsetY})`}>
        {/* Broad neck/chest bridge overlapping torso so fawn coat flows seamlessly */}
        <rect x="10" y="9" width="6" height="4" fill={OUTLINE} />
        <rect x="11" y="8" width="4" height="5" fill={FAWN} />
        <rect x="13" y="9" width="2" height="4" fill={FAWN_HI} />
        <rect x="11" y="9" width="2" height="1" fill={SHADE} />

        {/* Head outline */}
        <rect x="11" y="3" width="5" height="1" fill={OUTLINE} />
        <rect x="9" y="4" width="8" height="1" fill={OUTLINE} />
        <rect x="9" y="5" width="9" height="4" fill={OUTLINE} />
        <rect x="10" y="9" width="1" height="1" fill={OUTLINE} />
        <rect x="15" y="9" width="3" height="1" fill={OUTLINE} />
        <rect x="18" y="6" width="1" height="3" fill={OUTLINE} />

        {/* Head fawn fill */}
        <rect x="11" y="4" width="5" height="5" fill={FAWN} />
        <rect x="12" y="4" width="3" height="2" fill={FAWN_HI} />
        <rect x="16" y="5" width="1" height="1" fill={FAWN} />

        {/* Dark pug muzzle mask & nose */}
        <rect x="14" y="6" width="4" height="3" fill={DARK} />
        <rect x="16" y="7" width="2" height="2" fill={NOSE} />

        {/* Floppy ear with subtle idle perk */}
        <g transform={`translate(0, ${earOffsetY})`}>
          <rect x="10" y="5" width="2" height="2" fill={DARK} />
        </g>

        {/* Expressive eye / blink / cozy nap eyelid */}
        {napping ? (
          <rect x="14" y="6" width="2" height="1" fill={OUTLINE} />
        ) : (
          <rect x="14" y="6" width="1" height="1" fill={blink ? OUTLINE : EYE} />
        )}

        {/* Burgundy study bandana & reading glasses during Focus sessions */}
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

        {/* Happy panting tongue */}
        {pant && (
          <>
            <rect x="15" y="10" width="2" height="1" fill={OUTLINE} />
            <rect x="15" y="9" width="2" height="1" fill={TONGUE_SHADE} />
            <rect x="16" y="9" width="1" height="2" fill={TONGUE} />
          </>
        )}
      </g>
    </svg>
  );
}

function RunPugSprite({
  stride,
  studying,
  width = 44,
  height = 34,
}: {
  stride: StrideIndex;
  studying: boolean;
  width?: number;
  height?: number;
}) {
  const hopY = stride === 1 ? -2 : stride === 2 ? -1 : 0;
  const earX = stride === 0 || stride === 1 ? -1 : 0;
  const earY = stride === 1 ? -1 : stride === 3 ? 1 : 0;
  const tailY = stride === 1 ? -1 : stride === 3 ? 1 : 0;
  const tongueOut = stride !== 2;

  const legRects: PixelRect[] =
    stride === 0
      ? [
          // Frame 0: Full extended gallop reach
          { x: 2, y: 12, w: 3, h: 2, fill: OUTLINE },
          { x: 2, y: 12, w: 2, h: 1, fill: SHADE },
          { x: 4, y: 13, w: 2, h: 3, fill: OUTLINE },
          { x: 5, y: 12, w: 1, h: 2, fill: FAWN },
          { x: 13, y: 12, w: 2, h: 3, fill: OUTLINE },
          { x: 13, y: 12, w: 1, h: 2, fill: FAWN_HI },
          { x: 16, y: 12, w: 3, h: 2, fill: OUTLINE },
          { x: 16, y: 12, w: 2, h: 1, fill: SHADE },
        ]
      : stride === 1
        ? [
            // Frame 1: Airborne bound with all paws off ground
            { x: 4, y: 12, w: 2, h: 2, fill: OUTLINE },
            { x: 4, y: 12, w: 1, h: 1, fill: SHADE },
            { x: 6, y: 13, w: 2, h: 2, fill: OUTLINE },
            { x: 13, y: 13, w: 2, h: 2, fill: OUTLINE },
            { x: 15, y: 12, w: 2, h: 2, fill: OUTLINE },
            { x: 15, y: 12, w: 1, h: 1, fill: FAWN },
          ]
        : stride === 2
          ? [
              // Frame 2: Coiled gather under belly
              { x: 7, y: 12, w: 2, h: 3, fill: OUTLINE },
              { x: 7, y: 12, w: 1, h: 2, fill: SHADE },
              { x: 9, y: 13, w: 2, h: 3, fill: OUTLINE },
              { x: 9, y: 12, w: 1, h: 2, fill: FAWN },
              { x: 11, y: 13, w: 2, h: 3, fill: OUTLINE },
              { x: 12, y: 12, w: 1, h: 2, fill: FAWN_HI },
              { x: 13, y: 12, w: 2, h: 2, fill: OUTLINE },
            ]
          : [
              // Frame 3: Landing and hind power push
              { x: 3, y: 13, w: 2, h: 3, fill: OUTLINE },
              { x: 4, y: 12, w: 1, h: 2, fill: SHADE },
              { x: 6, y: 12, w: 2, h: 3, fill: OUTLINE },
              { x: 6, y: 12, w: 1, h: 2, fill: FAWN },
              { x: 14, y: 13, w: 2, h: 3, fill: OUTLINE },
              { x: 14, y: 12, w: 1, h: 2, fill: FAWN_HI },
              { x: 16, y: 12, w: 2, h: 3, fill: OUTLINE },
              { x: 16, y: 12, w: 1, h: 1, fill: SHADE },
            ];

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 22 17"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block select-none transition-[width,height] duration-250 ease-out"
    >
      {/* Crisp trailing pixel dust puffs synced to ground contact frames */}
      {stride === 0 && (
        <>
          <rect x="0" y="15" width="2" height="1" fill={DUST_LIGHT} fillOpacity="0.55" />
          <rect x="2" y="14" width="1" height="1" fill={DUST_MID} fillOpacity="0.4" />
        </>
      )}
      {stride === 1 && (
        <>
          <rect x="0" y="14" width="1" height="1" fill={DUST_MID} fillOpacity="0.35" />
          <rect x="2" y="15" width="1" height="1" fill={DUST_LIGHT} fillOpacity="0.3" />
        </>
      )}
      {stride === 2 && (
        <rect x="1" y="15" width="1" height="1" fill={DUST_MID} fillOpacity="0.25" />
      )}
      {stride === 3 && (
        <>
          <rect x="0" y="15" width="2" height="2" fill={DUST_LIGHT} fillOpacity="0.55" />
          <rect x="1" y="14" width="1" height="1" fill={DUST_MID} fillOpacity="0.4" />
        </>
      )}

      <g transform={`translate(1, ${hopY})`}>
        {/* Curly bouncing tail */}
        <g transform={`translate(0, ${tailY})`}>
          <rect x="4" y="6" width="3" height="2" fill={OUTLINE} />
          <rect x="5" y="7" width="2" height="1" fill={FAWN_HI} />
        </g>

        {/* Body & Head Silhouette Outline */}
        <rect x="11" y="2" width="5" height="1" fill={OUTLINE} />
        <rect x="9" y="3" width="8" height="1" fill={OUTLINE} />
        <rect x="9" y="4" width="9" height="1" fill={OUTLINE} />
        <rect x="4" y="7" width="5" height="1" fill={OUTLINE} />
        <rect x="3" y="8" width="15" height="1" fill={OUTLINE} />
        <rect x="2" y="9" width="16" height="2" fill={OUTLINE} />
        <rect x="3" y="11" width="14" height="2" fill={OUTLINE} />
        <rect x="4" y="13" width="11" height="1" fill={OUTLINE} />

        {/* Fawn Body Fill */}
        <rect x="11" y="3" width="5" height="2" fill={FAWN_HI} />
        <rect x="10" y="4" width="7" height="5" fill={FAWN} />
        <rect x="4" y="8" width="10" height="4" fill={FAWN} />
        <rect x="6" y="8" width="3" height="2" fill={SADDLE} />
        <rect x="4" y="11" width="3" height="2" fill={SHADE} />
        <rect x="11" y="7" width="3" height="4" fill={SHADE} />
        <rect x="12" y="10" width="2" height="2" fill={FAWN_HI} />

        {/* Animated Floppy Ear */}
        <g transform={`translate(${earX}, ${earY})`}>
          <rect x="10" y="4" width="2" height="2" fill={DARK} />
        </g>

        {/* Face Mask & Nose */}
        <rect x="14" y="5" width="4" height="3" fill={DARK} />
        <rect x="16" y="6" width="2" height="2" fill={NOSE} />

        {/* Eye Pixel */}
        <rect x="14" y="5" width="1" height="1" fill={EYE} />

        {studying && (
          <>
            <rect x="11" y="8" width="4" height="2" fill={BANDANA_MAIN} />
            <rect x="9" y="9" width="2" height="1" fill={BANDANA_SHADOW} />
            <rect x="13" y="4" width="3" height="1" fill={GLASSES_RIM} />
            <rect x="13" y="5" width="1" height="1" fill={GLASSES_RIM} />
            <rect x="15" y="5" width="1" height="1" fill={GLASSES_LENS} fillOpacity="0.8" />
            <rect x="13" y="6" width="3" height="1" fill={GLASSES_RIM} />
          </>
        )}

        {/* Tongue streaming during sprint */}
        {tongueOut && (
          <>
            <rect x="15" y="9" width="2" height="1" fill={TONGUE_SHADE} />
            <rect x="16" y="9" width="1" height="2" fill={TONGUE} />
          </>
        )}

        {/* Dynamic Legs */}
        {legRects.map((r, idx) => (
          <rect
            key={idx}
            x={r.x}
            y={r.y}
            width={r.w ?? 1}
            height={r.h ?? 1}
            fill={r.fill}
          />
        ))}
      </g>
    </svg>
  );
}

function PixelSpeechBubble({
  message,
  side,
  pugWidthPx = 44,
  pugHeightPx = 34,
  trackHeight = 92,
  large = false,
}: {
  message: string;
  side: "left" | "right";
  pugWidthPx?: number;
  pugHeightPx?: number;
  trackHeight?: number;
  large?: boolean;
}) {
  const bottomPx = Math.min(
    Math.max(pugHeightPx + 8, 40),
    Math.max(40, trackHeight - (large ? 40 : 32))
  );
  const tailOffsetPx = Math.max(12, Math.round(pugWidthPx * 0.42));
  return (
    <div
      key={`${side}:${message}`}
      className={`pug-pixel-bubble pug-bubble-pop pointer-events-none absolute z-20 flex max-w-[260px] items-center gap-1.5 transition-[bottom] duration-250 ease-out ${
        large ? "px-3 py-1.5" : "px-2.5 py-1.5"
      }`}
      style={{
        bottom: `${bottomPx}px`,
        ...(side === "left"
          ? { left: `${TRACK_PADDING_X + 2}px`, transformOrigin: `${tailOffsetPx}px bottom` }
          : { right: `${TRACK_PADDING_X + 2}px`, transformOrigin: `calc(100% - ${tailOffsetPx}px) bottom` }),
      }}
      role="status"
      aria-live="polite"
    >
      <svg
        width={large ? "11" : "10"}
        height={large ? "10" : "9"}
        viewBox="0 0 7 6"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="1" y="0" width="2" height="1" fill={OUTLINE} />
        <rect x="4" y="0" width="2" height="1" fill={OUTLINE} />
        <rect x="0" y="1" width="1" height="2" fill={OUTLINE} />
        <rect x="3" y="1" width="1" height="1" fill={OUTLINE} />
        <rect x="6" y="1" width="1" height="2" fill={OUTLINE} />
        <rect x="1" y="3" width="1" height="1" fill={OUTLINE} />
        <rect x="5" y="3" width="1" height="1" fill={OUTLINE} />
        <rect x="2" y="4" width="1" height="1" fill={OUTLINE} />
        <rect x="4" y="4" width="1" height="1" fill={OUTLINE} />
        <rect x="3" y="5" width="1" height="1" fill={OUTLINE} />
        <rect x="1" y="1" width="2" height="2" fill={TONGUE} />
        <rect x="4" y="1" width="2" height="2" fill={TONGUE} />
        <rect x="2" y="2" width="3" height="2" fill={TONGUE} />
        <rect x="3" y="4" width="1" height="1" fill={TONGUE} />
      </svg>
      <span
        className={`font-mono font-semibold leading-tight tracking-[-0.01em] whitespace-nowrap ${
          large ? "text-[12px]" : "text-[11px]"
        }`}
      >
        {message}
      </span>
      <svg
        width="10"
        height="6"
        viewBox="0 0 10 6"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="absolute -bottom-[6px] block"
        style={side === "left" ? { left: `${tailOffsetPx}px` } : { right: `${tailOffsetPx}px` }}
      >
        {/* Stepped 2px pixel bubble pointer bridging bottom edge */}
        <rect x="2" y="0" width="6" height="2" fill="#f7f1e5" />
        <rect x="0" y="0" width="2" height="2" fill={OUTLINE} />
        <rect x="8" y="0" width="2" height="2" fill={OUTLINE} />
        <rect x="2" y="2" width="2" height="2" fill={OUTLINE} />
        <rect x="4" y="2" width="2" height="2" fill="#f7f1e5" />
        <rect x="6" y="2" width="2" height="2" fill={OUTLINE} />
        <rect x="4" y="4" width="2" height="2" fill={OUTLINE} />
      </svg>
    </div>
  );
}

const MeadowBackdrop = memo(function MeadowBackdrop({
  meadowMood,
  meadowWeather,
  isNightSky,
  reducedMotion,
  suspended,
  isRunning,
  phase,
  bloomCount,
}: {
  meadowMood: MeadowMood;
  meadowWeather: MeadowWeather;
  isNightSky: boolean;
  reducedMotion: boolean;
  suspended: boolean;
  isRunning: boolean;
  phase: PugPhase;
  bloomCount: number;
}) {
  return (
    <div
      aria-hidden="true"
      className={`pug-meadow-sky-${meadowMood} pug-meadow-weather-${meadowWeather} pointer-events-none absolute inset-0 z-0 overflow-hidden select-none`}
      style={suspended ? { animationPlayState: "paused" } : undefined}
    >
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
            ? `transform ${RUN_DURATION_MS}ms cubic-bezier(0.32, 0.04, 0.24, 1)`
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

      {/* Shifting dappled sunlight (day & sunset) or moonlit canopy glow */}
      <div className="pug-meadow-sunbeam" />

      {/* Subtle theme vignette so dark & warm palettes blend naturally */}
      <div className="pug-meadow-atmosphere" />

      {/* Night & twilight pixel moon + twinkling stars */}
      {isNightSky && (
        <svg
          width="240"
          height="42"
          viewBox="0 0 120 21"
          shapeRendering="crispEdges"
          className="absolute inset-x-0 top-0 h-[42px] w-full"
        >
          {/* Pixel crescent moon */}
          <rect x="97" y="4" width="3" height="1" fill="#f7efc8" />
          <rect x="96" y="5" width="2" height="3" fill="#f7efc8" />
          <rect x="98" y="8" width="2" height="1" fill="#f7efc8" />
          <rect x="100" y="6" width="1" height="2" fill="#e9dca2" />
          {/* Twinkling stars */}
          <rect
            x="14"
            y="5"
            width="1"
            height="1"
            fill="#f8f2d4"
            className="pug-star-twinkle"
          />
          <rect
            x="31"
            y="8"
            width="1"
            height="1"
            fill="#dce8ff"
            className="pug-star-twinkle"
            style={{ animationDelay: "-1.1s" }}
          />
          <rect
            x="54"
            y="4"
            width="1"
            height="1"
            fill="#f8f2d4"
            className="pug-star-twinkle"
            style={{ animationDelay: "-2.3s" }}
          />
          <rect
            x="76"
            y="7"
            width="1"
            height="1"
            fill="#dce8ff"
            className="pug-star-twinkle"
            style={{ animationDelay: "-0.7s" }}
          />
          <rect
            x="111"
            y="6"
            width="1"
            height="1"
            fill="#f8f2d4"
            className="pug-star-twinkle"
            style={{ animationDelay: "-1.8s" }}
          />
        </svg>
      )}

      {/* Animated swaying pixel foreground grass blades & tiny meadow flowers */}
      <svg
        width="240"
        height="24"
        viewBox="0 0 120 12"
        preserveAspectRatio="xMidYMax slice"
        shapeRendering="crispEdges"
        className="absolute inset-x-0 bottom-0 h-[24px] w-full"
      >
        <g className="pug-blade-sway-a" style={{ transformOrigin: "10px 12px" }}>
          <rect x="6" y="9" width="1" height="3" fill={MEADOW_GRASS_DARK} />
          <rect x="7" y="10" width="1" height="2" fill={MEADOW_GRASS_MID} />
          <rect x="9" y="8" width="1" height="4" fill={MEADOW_GRASS_BRIGHT} />
          <rect x="13" y="9" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
          <rect x="14" y="8" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
          <rect x="14" y="10" width="1" height="2" fill={MEADOW_GRASS_MID} />
        </g>
        <g className="pug-blade-sway-b" style={{ transformOrigin: "34px 12px" }}>
          <rect x="29" y="9" width="1" height="3" fill={MEADOW_GRASS_MID} />
          <rect x="31" y="7" width="1" height="5" fill={MEADOW_GRASS_BRIGHT} />
          <rect x="33" y="10" width="1" height="2" fill={MEADOW_GRASS_DARK} />
          <rect x="38" y="8" width="1" height="1" fill={MEADOW_FLOWER_PINK} />
          <rect x="38" y="9" width="1" height="3" fill={MEADOW_GRASS_MID} />
        </g>
        <g className="pug-blade-sway-a" style={{ transformOrigin: "62px 12px" }}>
          <rect x="55" y="10" width="1" height="2" fill={MEADOW_GRASS_DARK} />
          <rect x="57" y="8" width="1" height="4" fill={MEADOW_GRASS_MID} />
          <rect x="59" y="9" width="1" height="3" fill={MEADOW_GRASS_BRIGHT} />
          <rect x="64" y="9" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
          <rect x="64" y="10" width="1" height="2" fill={MEADOW_GRASS_DARK} />
        </g>
        <g className="pug-blade-sway-b" style={{ transformOrigin: "88px 12px" }}>
          <rect x="82" y="9" width="1" height="3" fill={MEADOW_GRASS_DARK} />
          <rect x="84" y="8" width="1" height="4" fill={MEADOW_GRASS_MID} />
          <rect x="86" y="10" width="1" height="2" fill={MEADOW_GRASS_BRIGHT} />
          <rect x="91" y="8" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
          <rect x="91" y="9" width="1" height="3" fill={MEADOW_GRASS_DARK} />
        </g>
        <g className="pug-blade-sway-a" style={{ transformOrigin: "108px 12px" }}>
          <rect x="103" y="9" width="1" height="3" fill={MEADOW_GRASS_MID} />
          <rect x="105" y="7" width="1" height="5" fill={MEADOW_GRASS_BRIGHT} />
          <rect x="108" y="8" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
          <rect x="109" y="9" width="1" height="1" fill={MEADOW_FLOWER_PINK} />
          <rect x="109" y="10" width="1" height="2" fill={MEADOW_GRASS_DARK} />
          <rect x="113" y="9" width="1" height="3" fill={MEADOW_GRASS_DARK} />
        </g>

        {/* Session-blooming meadow milestones (1 flower/lantern per completed focus session today, up to 6) */}
        {bloomCount >= 1 && (
          <g className="pug-blade-sway-b" style={{ transformOrigin: "21px 12px" }}>
            <rect x="21" y="9" width="1" height="3" fill={MEADOW_GRASS_MID} />
            <rect x="20" y="8" width="1" height="1" fill={MEADOW_FLOWER_PINK} />
            <rect x="22" y="8" width="1" height="1" fill={MEADOW_FLOWER_PINK} />
            <rect x="21" y="7" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
            <rect x="21" y="8" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
          </g>
        )}
        {bloomCount >= 2 && (
          <g className="pug-blade-sway-a" style={{ transformOrigin: "47px 12px" }}>
            <rect x="47" y="9" width="1" height="3" fill={MEADOW_GRASS_BRIGHT} />
            <rect x="46" y="8" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
            <rect x="48" y="8" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
            <rect x="47" y="7" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
          </g>
        )}
        {bloomCount >= 3 && (
          <g>
            <rect x="73" y="9" width="2" height="3" fill="#e9dfc7" />
            <rect x="72" y="7" width="4" height="2" fill="#b84a5a" />
            <rect x="73" y="7" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
            <rect x="75" y="8" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
          </g>
        )}
        {bloomCount >= 4 && (
          <g className="pug-blade-sway-b" style={{ transformOrigin: "97px 12px" }}>
            <rect x="97" y="9" width="1" height="3" fill={MEADOW_GRASS_MID} />
            <rect x="96" y="7" width="1" height="2" fill={MEADOW_FLOWER_BLUE} />
            <rect x="98" y="8" width="1" height="1" fill={MEADOW_FLOWER_BLUE} />
            <rect x="97" y="7" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
          </g>
        )}
        {bloomCount >= 5 && (
          <g className="pug-blade-sway-a" style={{ transformOrigin: "36px 12px" }}>
            <rect x="36" y="9" width="1" height="3" fill={MEADOW_GRASS_BRIGHT} />
            <rect x="35" y="8" width="3" height="1" fill={MEADOW_FLOWER_LILAC} />
            <rect x="36" y="7" width="1" height="1" fill={MEADOW_FLOWER_WHITE} />
          </g>
        )}
        {bloomCount >= 6 && (
          <g>
            <rect x="88" y="7" width="1" height="5" fill={OUTLINE} />
            <rect x="87" y="5" width="3" height="3" fill={OUTLINE} />
            <rect x="88" y="6" width="1" height="1" fill="#ffe785" />
          </g>
        )}
      </svg>

      {/* Floating pixel pollen motes (day/sunset) or drifting glowing fireflies (twilight/night) */}
      <span
        className={`${isNightSky ? "pug-firefly-drift" : "pug-mote-float"} absolute bottom-[26px] left-[16%] h-[2px] w-[2px]`}
        style={{
          backgroundColor: isNightSky ? "#d8ff7a" : "#fff7b2",
          boxShadow: isNightSky ? "0 0 6px #c8ff59" : undefined,
          animationDelay: "0s",
        }}
      />
      <span
        className={`${isNightSky ? "pug-firefly-drift" : "pug-mote-float"} absolute bottom-[34px] left-[38%] h-[3px] w-[3px]`}
        style={{
          backgroundColor: isNightSky ? "#f6f08a" : "#e8ff9e",
          boxShadow: isNightSky ? "0 0 7px #f6f08a" : undefined,
          animationDelay: "-2.1s",
        }}
      />
      <span
        className={`${isNightSky ? "pug-firefly-drift" : "pug-mote-float"} absolute bottom-[24px] left-[66%] h-[2px] w-[2px]`}
        style={{
          backgroundColor: isNightSky ? "#d8ff7a" : "#fff7b2",
          boxShadow: isNightSky ? "0 0 6px #c8ff59" : undefined,
          animationDelay: "-4.4s",
        }}
      />
      <span
        className={`${isNightSky ? "pug-firefly-drift" : "pug-mote-float"} absolute bottom-[38px] left-[82%] h-[2px] w-[2px]`}
        style={{
          backgroundColor: isNightSky ? "#b8f7ff" : "#ffdbe2",
          boxShadow: isNightSky ? "0 0 6px #9deeff" : undefined,
          animationDelay: "-1.3s",
        }}
      />

      {/* Crisp 2-frame pixel butterfly fluttering during daytime / sunset when clear */}
      {!isNightSky && meadowWeather !== "rain" && (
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

      {/* Rain ambience weather tie-in: falling pixel raindrops + turf ripples */}
      {meadowWeather === "rain" && !reducedMotion && (
        <div className="pointer-events-none absolute inset-0 z-[6]">
          {RAIN_DROPS.map((drop, idx) => (
            <span
              key={idx}
              className="pug-rain-drop absolute top-0 h-[5px] w-[1px]"
              style={{
                left: drop.left,
                backgroundColor: "#b8dcff",
                opacity: 0.72,
                animationDelay: drop.delay,
                animationDuration: drop.duration,
              }}
            />
          ))}
          <span
            className="pug-rain-ripple absolute bottom-[5px] left-[22%] h-[1px] w-[7px]"
            style={{ backgroundColor: "#d6eeff", animationDelay: "0s" }}
          />
          <span
            className="pug-rain-ripple absolute bottom-[8px] left-[54%] h-[1px] w-[7px]"
            style={{ backgroundColor: "#d6eeff", animationDelay: "-0.55s" }}
          />
          <span
            className="pug-rain-ripple absolute bottom-[4px] left-[81%] h-[1px] w-[7px]"
            style={{ backgroundColor: "#d6eeff", animationDelay: "-0.28s" }}
          />
        </div>
      )}

      {/* Warm ambience tie-in: cozy golden desk lamp pool glow in corner */}
      {meadowWeather === "warm" && (
        <div className="pug-meadow-warm-glow pointer-events-none absolute inset-0 z-[4]" />
      )}
    </div>
  );
});

export function SidebarPugRunner({
  externalCheer,
  theme = "light",
  focusPhase = "focus",
  focusRunning = false,
  completedSessions = 0,
  ambientSound = "off",
  variant = "sidebar",
  paused = false,
}: {
  externalCheer?: { id: number; message: string } | null;
  theme?: ThemeId;
  focusPhase?: "focus" | "break";
  focusRunning?: boolean;
  completedSessions?: number;
  ambientSound?: AmbientSoundId;
  variant?: "sidebar" | "banner";
  paused?: boolean;
} = {}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [trackSize, setTrackSize] = useState<{ w: number; h: number }>({
    w: 220,
    h: variant === "banner" ? 108 : 82,
  });
  const [phase, setPhase] = useState<PugPhase>("init");
  const [stride, setStride] = useState<StrideIndex>(0);
  const [idleTick, setIdleTick] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const [isOnScreen, setIsOnScreen] = useState(true);
  const hasGreetedRef = useRef(false);
  const lastEncouragementRef = useRef<string | null>(null);
  const lastCheerIdRef = useRef<number>(0);
  const cheerActiveRef = useRef(false);
  const petTimerRef = useRef<number | null>(null);
  const petBubbleTimerRef = useRef<number | null>(null);
  const [bubbleMessage, setBubbleMessage] = useState<string | null>(null);
  const [bubbleAutoVisible, setBubbleAutoVisible] = useState(false);
  const [cheerBurst, setCheerBurst] = useState(false);
  const [petted, setPetted] = useState(false);

  useEffect(() => {
    return () => {
      if (petTimerRef.current !== null) window.clearTimeout(petTimerRef.current);
      if (petBubbleTimerRef.current !== null) window.clearTimeout(petBubbleTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    const syncVisibility = () => setPageHidden(document.hidden);
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      mq.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const updateSize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 || h > 0) {
        setTrackSize((prev) =>
          prev.w === (w || prev.w) && prev.h === (h || prev.h)
            ? prev
            : { w: w || prev.w, h: h || prev.h }
        );
      }
    };
    updateSize();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsOnScreen(entry.isIntersecting);
      },
      { threshold: 0.01 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const isSuspended = Boolean(paused) || pageHidden || !isOnScreen;
  const isRunning = !reducedMotion && (phase === "run-right" || phase === "run-left");

  // 4-frame fast gallop cycle while running (paused when hidden/off-screen)
  useEffect(() => {
    if (!isRunning || isSuspended) return;
    const id = window.setInterval(() => {
      setStride((s) => ((s + 1) % 4) as StrideIndex);
    }, 85);
    return () => window.clearInterval(id);
  }, [isRunning, isSuspended]);

  // Expressive idle loop (paused when hidden/minimized/off-screen)
  useEffect(() => {
    if (reducedMotion || isRunning || isSuspended) return;
    const intervalMs = hovered ? 180 : 480;
    const id = window.setInterval(() => {
      setIdleTick((t) => t + 1);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [hovered, isRunning, isSuspended, reducedMotion]);

  // Trigger initial sprint after mount so CSS transition animates smoothly from left edge
  useEffect(() => {
    if (reducedMotion || phase !== "init" || isSuspended) return;
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setPhase("run-right");
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [isSuspended, phase, reducedMotion]);

  // Fast run (1.65s) -> sit idle (30s) -> run back (1.65s) -> sit idle (30s) -> repeat
  useEffect(() => {
    if (reducedMotion || phase === "init" || isSuspended) return;
    const delay = isRunning ? RUN_DURATION_MS : REST_DURATION_MS;
    const timer = window.setTimeout(() => {
      setPhase((prev) => {
        switch (prev) {
          case "init":
          case "run-right":
            return "rest-right";
          case "rest-right":
            return "run-left";
          case "run-left":
            return "rest-left";
          case "rest-left":
            return "run-right";
        }
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [isRunning, isSuspended, phase, reducedMotion]);

  // Manage 2D speech bubble visibility & random non-repeating encouragement messages
  useEffect(() => {
    if (isRunning) {
      if (cheerActiveRef.current) return;
      const hideTimer = window.setTimeout(() => {
        setBubbleAutoVisible(false);
      }, 0);
      return () => window.clearTimeout(hideTimer);
    }

    if (cheerActiveRef.current) return;
    const isAtEdge = reducedMotion || phase === "rest-right" || phase === "rest-left";
    if (!isAtEdge) return;

    let nextMessage: string;
    let displayMs: number;
    if (!hasGreetedRef.current) {
      hasGreetedRef.current = true;
      nextMessage = WELCOME_MESSAGE;
      displayMs = WELCOME_BUBBLE_MS;
    } else {
      const pool = ENCOURAGING_MESSAGES.filter(
        (m) => m !== lastEncouragementRef.current
      );
      nextMessage = pool[Math.floor(Math.random() * pool.length)] ?? ENCOURAGING_MESSAGES[0];
      lastEncouragementRef.current = nextMessage;
      displayMs = ENCOURAGE_BUBBLE_MS;
    }

    const showTimer = window.setTimeout(() => {
      setBubbleMessage(nextMessage);
      setBubbleAutoVisible(true);
    }, 0);
    const hideTimer = window.setTimeout(() => {
      if (!cheerActiveRef.current) {
        setBubbleAutoVisible(false);
      }
    }, displayMs);

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
  }, [isRunning, phase, reducedMotion]);

  // Show Pomodoro / Focus Timer completion cheer bubble immediately
  useEffect(() => {
    if (!externalCheer || externalCheer.id === lastCheerIdRef.current) return;
    lastCheerIdRef.current = externalCheer.id;
    cheerActiveRef.current = true;

    const pauseTimer = window.setTimeout(() => {
      setPhase((prev) => {
        if (prev === "run-right") return "rest-right";
        if (prev === "run-left") return "rest-left";
        return prev;
      });
      setCheerBurst(true);
      setBubbleMessage(externalCheer.message);
      setBubbleAutoVisible(true);
    }, 0);

    const burstTimer = window.setTimeout(() => {
      setCheerBurst(false);
    }, 2400);

    const hideTimer = window.setTimeout(() => {
      cheerActiveRef.current = false;
      setBubbleAutoVisible(false);
    }, 9000);

    return () => {
      window.clearTimeout(pauseTimer);
      window.clearTimeout(burstTimer);
      window.clearTimeout(hideTimer);
    };
  }, [externalCheer]);

  const maxScaleByHeight = Math.max(1.4, (trackSize.h - 44) / 34);
  const maxScaleByWidth = Math.max(1.4, trackSize.w / 140);
  const pugScale =
    variant === "banner"
      ? Math.max(1.4, Math.min(3.8, maxScaleByHeight, maxScaleByWidth))
      : 1;
  const pugWidthPx = Math.round(PUG_WIDTH_PX * pugScale);
  const pugHeightPx = Math.round(34 * pugScale);
  const heartScale = Math.min(1.6, Math.max(1, pugScale * 0.55));
  const maxX = Math.max(TRACK_PADDING_X, trackSize.w - pugWidthPx - TRACK_PADDING_X);

  const posX =
    reducedMotion || phase === "init" || phase === "run-left" || phase === "rest-left"
      ? TRACK_PADDING_X
      : maxX;

  // Sit facing inward toward the track; run facing direction of travel
  const facingLeft =
    !reducedMotion && (phase === "run-left" || phase === "rest-right");

  const pose = isRunning ? "run" : "sit";
  const frameTag = isRunning ? `run-${stride}` : `sit-${idleTick % 24}`;
  const dynamicWrapperTransform = isRunning ? STRIDE_WRAPPERS[stride] : undefined;
  const showSitSettle = !isRunning && phase !== "init" && !reducedMotion;
  const showBubble = !isRunning && Boolean(bubbleMessage) && (bubbleAutoVisible || hovered);
  const bubbleSide: "left" | "right" = !reducedMotion && phase === "rest-right" ? "right" : "left";
  const meadowMood = themeToMood(theme);
  const meadowWeather: MeadowWeather =
    focusRunning && focusPhase === "focus" && ambientSound === "rain"
      ? "rain"
      : focusRunning && focusPhase === "focus" && ambientSound === "hum"
        ? "warm"
        : "clear";
  const isNightSky = meadowMood === "night" || meadowMood === "twilight";
  const bloomCount = Math.min(6, Math.max(0, completedSessions));
  const pugMood: PugMoodState =
    cheerBurst || petted
      ? "cheering"
      : focusRunning && focusPhase === "focus"
        ? "studying"
        : focusPhase === "break" && !isRunning
          ? "napping"
          : "idle";

  return (
    <div
      ref={trackRef}
      data-pug-phase={reducedMotion ? "reduced-motion" : phase}
      data-pug-pose={pose}
      data-pug-frame={frameTag}
      data-pug-mood={pugMood}
      data-pug-petted={petted ? "true" : "false"}
      data-meadow-mood={meadowMood}
      data-meadow-weather={meadowWeather}
      data-meadow-blooms={bloomCount}
      data-pug-bubble-visible={showBubble ? "true" : "false"}
      data-pug-message={bubbleMessage ?? ""}
      className={
        variant === "banner"
          ? "relative h-[92px] w-full shrink-0 overflow-hidden md:h-full md:min-h-[108px]"
          : "relative h-[82px] w-full shrink-0 overflow-visible border-t"
      }
      style={{
        borderColor: variant === "banner" ? undefined : "var(--border-subtle)",
        backgroundColor: "var(--bg-chrome)",
      }}
    >
      {/* Meadow backdrop (memoized so idle sprite ticks skip meadow re-renders) */}
      <MeadowBackdrop
        meadowMood={meadowMood}
        meadowWeather={meadowWeather}
        isNightSky={isNightSky}
        reducedMotion={reducedMotion}
        suspended={isSuspended}
        isRunning={isRunning}
        phase={phase}
        bloomCount={bloomCount}
      />

      {showBubble && bubbleMessage && (
        <PixelSpeechBubble
          message={bubbleMessage}
          side={bubbleSide}
          pugWidthPx={pugWidthPx}
          pugHeightPx={pugHeightPx}
          trackHeight={trackSize.h}
          large={pugScale >= 2.5}
        />
      )}
      <button
        type="button"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={() => {
          if (reducedMotion || isRunning) return;
          setPetted(true);
          if (petTimerRef.current !== null) window.clearTimeout(petTimerRef.current);
          petTimerRef.current = window.setTimeout(() => {
            setPetted(false);
          }, 1350);

          const pool = PET_MESSAGES.filter((m) => m !== bubbleMessage);
          const msg = pool[Math.floor(Math.random() * pool.length)] ?? PET_MESSAGES[0];
          setBubbleMessage(msg);
          setBubbleAutoVisible(true);
          if (petBubbleTimerRef.current !== null) {
            window.clearTimeout(petBubbleTimerRef.current);
          }
          petBubbleTimerRef.current = window.setTimeout(() => {
            if (!cheerActiveRef.current) {
              setBubbleAutoVisible(false);
            }
          }, 3600);
        }}
        onDoubleClick={() => {
          if (reducedMotion) return;
          setPetted(false);
          setPhase((prev) => {
            if (prev === "rest-right") return "run-left";
            if (prev === "rest-left") return "run-right";
            return prev;
          });
        }}
        aria-label="Cute pixel pug companion (tap to pet, double-tap to sprint)"
        title={isRunning ? "Sprinting across" : "Tap to pet (double-tap to sprint)"}
        className="absolute bottom-0 left-0 z-10 focus-visible:outline-2"
        style={{
          transform: `translateX(${posX}px)`,
          transition: isRunning
            ? `transform ${RUN_DURATION_MS}ms cubic-bezier(0.32, 0.04, 0.24, 1)`
            : "none",
        }}
      >
        {/* Ground contact shadow connecting pug to meadow turf */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[1px] left-1/2 h-[3px] -translate-x-1/2 rounded-full transition-all duration-100"
          style={{
            width: `${Math.round((isRunning && stride === 1 ? 24 : 34) * pugScale)}px`,
            backgroundColor: "rgba(20, 34, 24, 0.42)",
          }}
        />
        <span
          className={`relative block ${
            !reducedMotion && pugMood === "cheering"
              ? petted
                ? "pug-pet-hop"
                : "pug-cheer-hop"
              : ""
          }`}
          style={{
            transform: facingLeft ? "scaleX(-1)" : "scaleX(1)",
          }}
        >
          <span
            key={showSitSettle ? phase : "motion"}
            className={showSitSettle ? "pug-sit-settle block" : "block"}
            style={{
              transformOrigin: "center bottom",
              transform: dynamicWrapperTransform,
            }}
          >
            {isRunning ? (
              <RunPugSprite
                stride={stride}
                studying={pugMood === "studying"}
                width={pugWidthPx}
                height={pugHeightPx}
              />
            ) : (
              <SitPugSprite
                idleTick={idleTick}
                hovered={hovered}
                reducedMotion={reducedMotion}
                mood={pugMood}
                width={pugWidthPx}
                height={pugHeightPx}
              />
            )}
          </span>
        </span>
        {pugMood === "napping" && !reducedMotion && (
          <span
            aria-hidden="true"
            className="pug-zzz-float pointer-events-none absolute -top-2.5 right-0 font-mono text-[9.5px] font-bold text-[#f7f1e5] drop-shadow-[0_1px_0_rgba(36,20,22,0.9)] select-none"
          >
            zZz
          </span>
        )}
        {pugMood === "cheering" && !reducedMotion && (
          <span
            aria-hidden="true"
            className="pug-heart-rise pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 select-none"
          >
            <svg
              width={Math.round(10 * heartScale)}
              height={Math.round(9 * heartScale)}
              viewBox="0 0 7 6"
              shapeRendering="crispEdges"
            >
              <rect x="1" y="0" width="2" height="1" fill={OUTLINE} />
              <rect x="4" y="0" width="2" height="1" fill={OUTLINE} />
              <rect x="0" y="1" width="1" height="2" fill={OUTLINE} />
              <rect x="6" y="1" width="1" height="2" fill={OUTLINE} />
              <rect x="1" y="1" width="2" height="2" fill={TONGUE} />
              <rect x="4" y="1" width="2" height="2" fill={TONGUE} />
              <rect x="2" y="2" width="3" height="2" fill={TONGUE} />
              <rect x="3" y="4" width="1" height="1" fill={TONGUE} />
            </svg>
          </span>
        )}
      </button>
    </div>
  );
}
