"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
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
}: {
  idleTick: number;
  hovered: boolean;
  reducedMotion: boolean;
  mood: PugMoodState;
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
      width="44"
      height="34"
      viewBox="0 0 22 17"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block select-none"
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
}: {
  stride: StrideIndex;
  studying: boolean;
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
      width="44"
      height="34"
      viewBox="0 0 22 17"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block select-none"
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
}: {
  message: string;
  side: "left" | "right";
}) {
  return (
    <div
      key={`${side}:${message}`}
      className={`pug-pixel-bubble pug-bubble-pop pointer-events-none absolute bottom-[48px] z-20 flex max-w-[228px] items-center gap-1.5 px-2.5 py-1.5 ${
        side === "left" ? "left-1.5" : "right-1.5"
      }`}
      style={{
        transformOrigin:
          side === "left" ? "18px bottom" : "calc(100% - 18px) bottom",
      }}
      role="status"
      aria-live="polite"
    >
      <svg
        width="10"
        height="9"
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
      <span className="truncate font-mono text-[11px] font-semibold leading-tight tracking-[-0.01em]">
        {message}
      </span>
      <svg
        width="10"
        height="6"
        viewBox="0 0 10 6"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className={`absolute -bottom-[6px] block ${
          side === "left" ? "left-[18px]" : "right-[18px]"
        }`}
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
  isRunning,
  phase,
}: {
  meadowMood: MeadowMood;
  meadowWeather: MeadowWeather;
  isNightSky: boolean;
  reducedMotion: boolean;
  isRunning: boolean;
  phase: PugPhase;
}) {
  return (
    <div
      aria-hidden="true"
      className={`pug-meadow-sky-${meadowMood} pug-meadow-weather-${meadowWeather} pointer-events-none absolute inset-0 z-0 overflow-hidden select-none`}
      style={{ contain: "layout paint style", backgroundColor: "#2f5d48" }}
    >
      {/* Layer 3 - Background: slowest parallax distant meadow hills, trees & sky */}
      <div
        className="absolute"
        style={{
          top: -2,
          right: -14,
          bottom: -2,
          left: -14,
          transform: `translate3d(${
            reducedMotion || phase === "init"
              ? 0
              : phase === "run-right" || phase === "rest-right"
                ? -4
                : 4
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
          style={{ imageRendering: "pixelated" }}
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

const MeadowMiddleGroundProps = memo(function MeadowMiddleGroundProps({
  isNightSky,
  reducedMotion,
  isRunning,
  phase,
  bloomCount,
  onInteract,
}: {
  isNightSky: boolean;
  reducedMotion: boolean;
  isRunning: boolean;
  phase: PugPhase;
  bloomCount: number;
  onInteract: (ev: { message: string; cheer?: boolean }) => void;
}) {
  const [lanternLit, setLanternLit] = useState<boolean | null>(null);
  const [bursts, setBursts] = useState<Record<string, number>>({});
  const [animating, setAnimating] = useState<Record<string, boolean>>({});
  const timersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const shiftX =
    reducedMotion || phase === "init"
      ? 0
      : phase === "run-right" || phase === "rest-right"
        ? -7
        : 7;
  const lit = lanternLit ?? isNightSky;

  const trigger = (
    id: string,
    message: string,
    cheer: boolean,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    if (!reducedMotion) {
      setBursts((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
      setAnimating((prev) => ({ ...prev, [id]: true }));
      if (timersRef.current[id]) window.clearTimeout(timersRef.current[id]);
      timersRef.current[id] = window.setTimeout(() => {
        setAnimating((prev) => ({ ...prev, [id]: false }));
      }, 900);
    }
    onInteract({ message, cheer });
  };

  return (
    <div
      className="pointer-events-none absolute inset-0 z-[9] overflow-hidden select-none"
      role="group"
      aria-label="Interactive meadow objects"
    >
      <div
        className="pointer-events-none absolute"
        style={{
          top: 0,
          right: -14,
          bottom: 0,
          left: -14,
          transform: `translate3d(${shiftX}px, 0, 0)`,
          transition: isRunning
            ? `transform ${RUN_DURATION_MS}ms cubic-bezier(0.32, 0.04, 0.24, 1)`
            : "transform 700ms ease-out",
        }}
      >
        {/* Session-blooming meadow milestones tucked behind foreground grass */}
        {bloomCount > 0 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-[6px]">
            {[
              { left: "24%", color: MEADOW_FLOWER_PINK, core: MEADOW_FLOWER_GOLD },
              { left: "44%", color: MEADOW_FLOWER_GOLD, core: MEADOW_FLOWER_WHITE },
              { left: "66%", color: MEADOW_FLOWER_BLUE, core: MEADOW_FLOWER_WHITE },
              { left: "82%", color: MEADOW_FLOWER_LILAC, core: MEADOW_FLOWER_WHITE },
            ]
              .slice(0, Math.min(4, bloomCount))
              .map((b, i) => (
                <svg
                  key={i}
                  width="12"
                  height="12"
                  viewBox="0 0 6 6"
                  shapeRendering="crispEdges"
                  className="pug-blade-sway-b absolute bottom-0"
                  style={{ transformOrigin: "center bottom", animationDelay: `${-i * 0.7}s` }}
                >
                  <rect x="2" y="3" width="2" height="3" fill={MEADOW_GRASS_MID} />
                  <rect x="1" y="1" width="4" height="2" fill={b.color} />
                  <rect x="2" y="0" width="2" height="1" fill={b.color} />
                  <rect x="2" y="1" width="2" height="1" fill={b.core} />
                </svg>
              ))}
          </div>
        )}

        {/* Interactive Wildflower & Clover Cluster */}
        <button
          type="button"
          aria-label="Click wildflowers and clover"
          title="Click wildflowers"
          onClick={(e) => trigger("flowers", "Smells like spring!", false, e)}
          className="pointer-events-auto absolute bottom-0 flex min-h-[36px] min-w-[36px] -translate-x-1/2 cursor-pointer items-end justify-center pb-[5px] transition-transform duration-150 hover:scale-105 focus-visible:outline-2 active:scale-95"
          style={{ left: "34%" }}
        >
          <span
            key={animating.flowers ? bursts.flowers : "idle"}
            className={`relative inline-flex items-end ${animating.flowers ? "pug-prop-wiggle" : ""}`}
            style={{ transformOrigin: "center bottom" }}
          >
            <svg width="24" height="20" viewBox="0 0 12 10" shapeRendering="crispEdges" aria-hidden="true">
              <rect x="2" y="6" width="1" height="4" fill={MEADOW_GRASS_DARK} />
              <rect x="1" y="4" width="3" height="2" fill={MEADOW_FLOWER_WHITE} />
              <rect x="2" y="5" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
              <rect x="6" y="5" width="1" height="5" fill={MEADOW_GRASS_MID} />
              <rect x="5" y="3" width="3" height="2" fill={MEADOW_FLOWER_PINK} />
              <rect x="6" y="4" width="1" height="1" fill="#fff6cf" />
              <rect x="10" y="6" width="1" height="4" fill={MEADOW_GRASS_DARK} />
              <rect x="9" y="4" width="3" height="2" fill={MEADOW_FLOWER_GOLD} />
            </svg>
            {(bursts.flowers ?? 0) > 0 && !reducedMotion && (
              <span key={bursts.flowers} aria-hidden="true" className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2">
                <span className="pug-prop-burst absolute -left-2 h-[3px] w-[3px]" style={{ backgroundColor: "#fff8d6" }} />
                <span className="pug-prop-burst absolute left-1 h-[3px] w-[3px]" style={{ backgroundColor: MEADOW_FLOWER_PINK, animationDelay: "70ms" }} />
              </span>
            )}
          </span>
        </button>

        {/* Interactive Mossy Red Mushroom */}
        <button
          type="button"
          aria-label="Click red mushroom"
          title="Click mushroom"
          onClick={(e) => trigger("mushroom", "Boing! Soft cap!", true, e)}
          className="pointer-events-auto absolute bottom-0 flex min-h-[36px] min-w-[36px] -translate-x-1/2 cursor-pointer items-end justify-center pb-[5px] transition-transform duration-150 hover:scale-105 focus-visible:outline-2 active:scale-95"
          style={{ left: "54%" }}
        >
          <span
            key={animating.mushroom ? bursts.mushroom : "idle"}
            className={`relative inline-flex items-end ${animating.mushroom ? "pug-prop-bounce" : ""}`}
            style={{ transformOrigin: "center bottom" }}
          >
            <svg width="24" height="20" viewBox="0 0 12 10" shapeRendering="crispEdges" aria-hidden="true">
              <rect x="2" y="7" width="3" height="3" fill="#6f7a7c" />
              <rect x="2" y="7" width="2" height="1" fill={MEADOW_GRASS_BRIGHT} />
              <rect x="6" y="5" width="3" height="5" fill="#f0e2c6" />
              <rect x="4" y="2" width="7" height="3" fill="#d14b4b" />
              <rect x="5" y="1" width="5" height="1" fill="#e0665e" />
              <rect x="5" y="3" width="1" height="1" fill="#fff7e6" />
              <rect x="8" y="2" width="1" height="1" fill="#fff7e6" />
              <rect x="4" y="5" width="7" height="1" fill="#8f2c2c" />
            </svg>
            {(bursts.mushroom ?? 0) > 0 && !reducedMotion && (
              <span key={bursts.mushroom} aria-hidden="true" className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2">
                <span className="pug-prop-burst absolute -left-2 h-[3px] w-[3px]" style={{ backgroundColor: "#fff3c4" }} />
                <span className="pug-prop-burst absolute left-1 h-[3px] w-[3px]" style={{ backgroundColor: "#f26b6b", animationDelay: "70ms" }} />
              </span>
            )}
          </span>
        </button>

        {/* Interactive Cozy Meadow Lantern */}
        <button
          type="button"
          aria-label="Toggle cozy meadow lantern"
          aria-pressed={lit}
          title="Toggle lantern"
          onClick={(e) => {
            const next = !lit;
            setLanternLit(next);
            trigger(
              "lantern",
              next ? "Warm lantern glow!" : "Saving lantern light!",
              false,
              e
            );
          }}
          className="pointer-events-auto absolute bottom-0 flex min-h-[36px] min-w-[36px] -translate-x-1/2 cursor-pointer items-end justify-center pb-[4px] transition-transform duration-150 hover:scale-105 focus-visible:outline-2 active:scale-95"
          style={{ left: "73%" }}
        >
          <span
            key={animating.lantern ? bursts.lantern : "idle"}
            className={`relative inline-flex items-end ${animating.lantern ? "pug-prop-wiggle" : ""}`}
            style={{ transformOrigin: "center bottom" }}
          >
            <svg width="20" height="28" viewBox="0 0 10 14" shapeRendering="crispEdges" aria-hidden="true" className="overflow-visible">
              {lit && <circle cx="6.5" cy="5.5" r="6.5" fill="rgba(255,214,102,0.34)" />}
              <rect x="2" y="12" width="4" height="2" fill="#5a3b2a" />
              <rect x="3" y="2" width="2" height="10" fill="#7c523a" />
              <rect x="5" y="2" width="3" height="1" fill="#7c523a" />
              <rect x="4" y="4" width="5" height="1" fill="#3a3f47" />
              <rect x="5" y="5" width="3" height="3" fill={lit ? "#ffe37a" : "#7c8996"} />
              {lit && <rect x="6" y="6" width="1" height="1" fill="#fffdf0" />}
              <rect x="4" y="8" width="5" height="1" fill="#3a3f47" />
            </svg>
            {(bursts.lantern ?? 0) > 0 && !reducedMotion && (
              <span key={bursts.lantern} aria-hidden="true" className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2">
                <span className="pug-prop-burst absolute -left-1 h-[3px] w-[3px]" style={{ backgroundColor: "#ffe28a" }} />
                <span className="pug-prop-burst absolute left-2 h-[3px] w-[3px]" style={{ backgroundColor: "#fff7d1", animationDelay: "70ms" }} />
              </span>
            )}
          </span>
        </button>
      </div>
    </div>
  );
});

const MeadowForegroundLayer = memo(function MeadowForegroundLayer({
  isNightSky,
  meadowWeather,
  reducedMotion,
  isRunning,
  phase,
}: {
  isNightSky: boolean;
  meadowWeather: MeadowWeather;
  reducedMotion: boolean;
  isRunning: boolean;
  phase: PugPhase;
}) {
  const shiftX =
    reducedMotion || phase === "init"
      ? 0
      : phase === "run-right" || phase === "rest-right"
        ? -12
        : 12;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[15] overflow-hidden select-none"
    >
      <div
        className="pointer-events-none absolute"
        style={{
          top: -2,
          right: -20,
          bottom: -2,
          left: -20,
          transform: `translate3d(${shiftX}px, 0, 0)`,
          transition: isRunning
            ? `transform ${RUN_DURATION_MS}ms cubic-bezier(0.32, 0.04, 0.24, 1)`
            : "transform 700ms ease-out",
          filter: isNightSky
            ? "brightness(0.76) saturate(0.86)"
            : meadowWeather === "rain"
              ? "brightness(0.84) saturate(0.85)"
              : undefined,
        }}
      >
        {/* Tall grass tufts, wildflowers, mossy pebbles & leaves framing in front of the pug */}
        <svg
          width="100%"
          height="22"
          viewBox="0 0 140 12"
          preserveAspectRatio="none"
          shapeRendering="crispEdges"
          className="absolute inset-x-0 bottom-0"
        >
          <g className="pug-blade-sway-a" style={{ transformOrigin: "8px 12px" }}>
            <rect x="2" y="5" width="1" height="7" fill={MEADOW_GRASS_DARK} />
            <rect x="4" y="2" width="1" height="10" fill={MEADOW_GRASS_MID} />
            <rect x="6" y="4" width="1" height="8" fill={MEADOW_GRASS_BRIGHT} />
            <rect x="9" y="7" width="1" height="5" fill={MEADOW_GRASS_DARK} />
            <rect x="11" y="6" width="2" height="2" fill={MEADOW_FLOWER_WHITE} />
            <rect x="12" y="7" width="1" height="1" fill={MEADOW_FLOWER_GOLD} />
          </g>
          <g className="pug-blade-sway-b" style={{ transformOrigin: "36px 12px" }}>
            <rect x="33" y="8" width="1" height="4" fill={MEADOW_GRASS_MID} />
            <rect x="35" y="6" width="1" height="6" fill={MEADOW_GRASS_BRIGHT} />
            <rect x="40" y="9" width="1" height="3" fill={MEADOW_GRASS_DARK} />
          </g>
          <g className="pug-blade-sway-a" style={{ transformOrigin: "72px 12px" }}>
            <rect x="69" y="9" width="1" height="3" fill={MEADOW_GRASS_DARK} />
            <rect x="71" y="7" width="1" height="5" fill={MEADOW_GRASS_MID} />
            <rect x="74" y="8" width="1" height="4" fill={MEADOW_GRASS_BRIGHT} />
          </g>
          <g className="pug-blade-sway-b" style={{ transformOrigin: "108px 12px" }}>
            <rect x="104" y="7" width="1" height="5" fill={MEADOW_GRASS_MID} />
            <rect x="106" y="5" width="1" height="7" fill={MEADOW_GRASS_BRIGHT} />
            <rect x="110" y="8" width="2" height="1" fill={MEADOW_FLOWER_PINK} />
          </g>
          <g className="pug-blade-sway-a" style={{ transformOrigin: "130px 12px" }}>
            <rect x="126" y="4" width="1" height="8" fill={MEADOW_GRASS_DARK} />
            <rect x="128" y="2" width="1" height="10" fill={MEADOW_GRASS_BRIGHT} />
            <rect x="131" y="5" width="1" height="7" fill={MEADOW_GRASS_MID} />
            <rect x="134" y="3" width="1" height="9" fill={MEADOW_GRASS_DARK} />
            <rect x="136" y="7" width="2" height="2" fill={MEADOW_FLOWER_GOLD} />
          </g>
          {/* Foreground mossy stones & scattered leaves */}
          <rect x="15" y="9" width="5" height="3" fill="#5c686b" />
          <rect x="16" y="8" width="3" height="1" fill="#829294" />
          <rect x="52" y="10" width="3" height="2" fill="#5c686b" />
          <rect x="92" y="10" width="4" height="2" fill="#687678" />
          <rect x="119" y="9" width="5" height="3" fill="#5c686b" />
          <rect x="120" y="8" width="3" height="1" fill="#859699" />
          <rect x="26" y="10" width="2" height="1" fill={MEADOW_FLOWER_WHITE} />
          <rect x="82" y="10" width="2" height="1" fill={MEADOW_FLOWER_GOLD} />
          <rect x="115" y="10" width="2" height="1" fill={MEADOW_FLOWER_PINK} />
        </svg>
      </div>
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
}: {
  externalCheer?: { id: number; message: string } | null;
  theme?: ThemeId;
  focusPhase?: "focus" | "break";
  focusRunning?: boolean;
  completedSessions?: number;
  ambientSound?: AmbientSoundId;
} = {}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [maxX, setMaxX] = useState(160);
  const [phase, setPhase] = useState<PugPhase>("init");
  const [stride, setStride] = useState<StrideIndex>(0);
  const [idleTick, setIdleTick] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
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
    const syncVisibility = () => {
      const hiddenByCss =
        trackRef.current !== null &&
        trackRef.current.offsetParent === null &&
        trackRef.current.clientWidth === 0;
      setPageHidden(document.hidden || hiddenByCss);
    };
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    window.addEventListener("resize", syncVisibility);
    return () => {
      mq.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", syncVisibility);
      window.removeEventListener("resize", syncVisibility);
    };
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setMaxX(Math.max(TRACK_PADDING_X, w - PUG_WIDTH_PX - TRACK_PADDING_X));
        setPageHidden(document.hidden);
      } else {
        setPageHidden(true);
      }
    };
    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isRunning = !reducedMotion && (phase === "run-right" || phase === "run-left");

  // 4-frame fast gallop cycle while running (paused when hidden)
  useEffect(() => {
    if (!isRunning || pageHidden) return;
    const id = window.setInterval(() => {
      setStride((s) => ((s + 1) % 4) as StrideIndex);
    }, 85);
    return () => window.clearInterval(id);
  }, [isRunning, pageHidden]);

  // Expressive idle loop (paused when hidden/minimized)
  useEffect(() => {
    if (reducedMotion || isRunning || pageHidden) return;
    const intervalMs = hovered ? 220 : 750;
    const id = window.setInterval(() => {
      setIdleTick((t) => t + 1);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [hovered, isRunning, pageHidden, reducedMotion]);

  // Trigger initial sprint after mount so CSS transition animates smoothly from left edge
  useEffect(() => {
    if (reducedMotion || phase !== "init") return;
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
  }, [phase, reducedMotion]);

  // Fast run (1.65s) -> sit idle (30s) -> run back (1.65s) -> sit idle (30s) -> repeat
  useEffect(() => {
    if (reducedMotion || phase === "init" || pageHidden) return;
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
  }, [isRunning, pageHidden, phase, reducedMotion]);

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

  const handlePropInteract = useCallback(
    (ev: { message: string; cheer?: boolean }) => {
      if (!cheerActiveRef.current) {
        setBubbleMessage(ev.message);
        setBubbleAutoVisible(true);
        if (petBubbleTimerRef.current !== null) {
          window.clearTimeout(petBubbleTimerRef.current);
        }
        petBubbleTimerRef.current = window.setTimeout(() => {
          if (!cheerActiveRef.current) {
            setBubbleAutoVisible(false);
          }
        }, 3600);
      }

      if (ev.cheer && !reducedMotion && !isRunning) {
        setPetted(true);
        if (petTimerRef.current !== null) window.clearTimeout(petTimerRef.current);
        petTimerRef.current = window.setTimeout(() => {
          setPetted(false);
        }, 1100);
      }
    },
    [isRunning, reducedMotion]
  );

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
      className="relative h-[82px] w-full shrink-0 overflow-visible border-t"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-chrome)",
      }}
    >
      {/* Layer 3 - Background: slowest parallax distant hills, trees & sky */}
      <MeadowBackdrop
        meadowMood={meadowMood}
        meadowWeather={meadowWeather}
        isNightSky={isNightSky}
        reducedMotion={reducedMotion}
        isRunning={isRunning}
        phase={phase}
      />

      {/* Layer 2a - Middle ground: interactive cozy meadow props & milestone blooms */}
      <MeadowMiddleGroundProps
        isNightSky={isNightSky}
        reducedMotion={reducedMotion}
        isRunning={isRunning}
        phase={phase}
        bloomCount={bloomCount}
        onInteract={handlePropInteract}
      />

      {showBubble && bubbleMessage && (
        <PixelSpeechBubble message={bubbleMessage} side={bubbleSide} />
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
        aria-label="Cute pixel pug companion (click to pet, double-click to sprint)"
        title={isRunning ? "Sprinting across" : "Click to pet (double-click to sprint)"}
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
            width: isRunning && stride === 1 ? "24px" : "34px",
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
              <RunPugSprite stride={stride} studying={pugMood === "studying"} />
            ) : (
              <SitPugSprite
                idleTick={idleTick}
                hovered={hovered}
                reducedMotion={reducedMotion}
                mood={pugMood}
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
            <svg width="10" height="9" viewBox="0 0 7 6" shapeRendering="crispEdges">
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

      {/* Layer 1 - Foreground: fastest parallax tall grass, wildflowers & pebbles */}
      <MeadowForegroundLayer
        isNightSky={isNightSky}
        meadowWeather={meadowWeather}
        reducedMotion={reducedMotion}
        isRunning={isRunning}
        phase={phase}
      />
    </div>
  );
}
