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
export type CompanionBehavior =
  | "idle"
  | "blink"
  | "run"
  | "cheer"
  | "nap"
  | "behavior-a"
  | "behavior-b"
  | "behavior-c";

const BANDANA_MAIN = "#b04a5a";
const BANDANA_SHADOW = "#7d313d";
const GLASSES_RIM = "#4d3c3a";
const GLASSES_LENS = "#cfe7ff";

const ANIMAL_COLS = 16;
const HAT_COLS = 6;

const HAT_FRAME_INDEX: Partial<Record<CompanionHatId, number>> = {
  sprout: 0,
  beanie: 1,
  headphones: 2,
  "grad-cap": 3,
  wizard: 4,
  crown: 5,
};

interface HeadAnchor {
  dx: number;
  dy: number;
  hideStudyGear?: boolean;
}

const HAT_BASE_CX = 29;
const HAT_BASE_Y = 20;

/**
 * Exact 48x48 logical [head_cx, head_top_y] skull-crown anchors measured from
 * the HD 192x192 chroma-keyed sprite strips and visually verified on qa_hat_align_v2.png.
 */
const HEAD_TOP_ANCHORS: Record<CompanionAnimalId, Record<number, readonly [number, number]>> = {
  pug: {
    0: [31, 16], 1: [31, 14], 2: [31, 16], 3: [32, 20], 4: [33, 16], 5: [33, 17], 6: [32, 18], 7: [30, 13],
    8: [30, 13], 9: [34, 30], 10: [34, 28], 11: [30, 12], 12: [29, 12], 13: [35, 28], 14: [35, 30], 15: [34, 25],
  },
  cat: {
    0: [31, 16], 1: [30, 14], 2: [30, 17], 3: [32, 22], 4: [32, 17], 5: [32, 20], 6: [32, 20], 7: [31, 16],
    8: [31, 15], 9: [31, 30], 10: [31, 29], 11: [30, 16], 12: [31, 14], 13: [36, 24], 14: [33, 26], 15: [32, 20],
  },
  corgi: {
    0: [31, 16], 1: [30, 16], 2: [30, 16], 3: [32, 21], 4: [32, 18], 5: [32, 20], 6: [32, 19], 7: [30, 16],
    8: [29, 15], 9: [32, 30], 10: [31, 28], 11: [34, 22], 12: [34, 22], 13: [30, 15], 14: [30, 15], 15: [30, 12],
  },
  bunny: {
    0: [30, 21], 1: [29, 20], 2: [29, 21], 3: [31, 24], 4: [32, 21], 5: [31, 22], 6: [31, 21], 7: [30, 20],
    8: [30, 19], 9: [30, 32], 10: [29, 31], 11: [25, 18], 12: [27, 18], 13: [29, 20], 14: [29, 21], 15: [32, 21],
  },
  "red-panda": {
    0: [33, 18], 1: [32, 18], 2: [33, 18], 3: [34, 20], 4: [34, 18], 5: [34, 18], 6: [34, 20], 7: [31, 17],
    8: [30, 15], 9: [31, 31], 10: [32, 30], 11: [29, 14], 12: [27, 14], 13: [26, 18], 14: [26, 18], 15: [32, 19],
  },
};

/**
 * Exact highest visible opaque pixel Y (including ears/tails) in 0..48 logical coordinates
 * so speech bubbles hug directly above each animal's real head/ears in every animation frame.
 */
const VISUAL_TOP_Y: Record<CompanionAnimalId, Record<number, number>> = {
  pug: {
    0: 14, 1: 13, 2: 14, 3: 19, 4: 14, 5: 16, 6: 16, 7: 12,
    8: 12, 9: 28, 10: 27, 11: 10, 12: 10, 13: 24, 14: 23, 15: 15,
  },
  cat: {
    0: 10, 1: 8, 2: 12, 3: 18, 4: 12, 5: 16, 6: 15, 7: 10,
    8: 9, 9: 28, 10: 26, 11: 10, 12: 9, 13: 10, 14: 15, 15: 15,
  },
  corgi: {
    0: 9, 1: 8, 2: 10, 3: 15, 4: 12, 5: 14, 6: 12, 7: 8,
    8: 8, 9: 28, 10: 26, 11: 16, 12: 16, 13: 8, 14: 8, 15: 4,
  },
  bunny: {
    0: 11, 1: 10, 2: 11, 3: 16, 4: 13, 5: 15, 6: 12, 7: 10,
    8: 8, 9: 29, 10: 28, 11: 7, 12: 8, 13: 11, 14: 12, 15: 13,
  },
  "red-panda": {
    0: 14, 1: 14, 2: 14, 3: 16, 4: 15, 5: 14, 6: 17, 7: 13,
    8: 11, 9: 28, 10: 27, 11: 9, 12: 9, 13: 14, 14: 14, 15: 16,
  },
};

const HAT_SPEECH_HEADROOM: Record<CompanionHatId, number> = {
  none: 0,
  sprout: 6,
  beanie: 5,
  headphones: 4,
  "grad-cap": 6,
  wizard: 9,
  crown: 5,
};

export interface PetSpeechAnchor {
  headCenterXRatio: number;
  headTopFromBottomRatio: number;
}

export function getPetSpeechAnchor({
  animal = "pug",
  hat = "none",
  pose = "sit",
  mood = "idle",
  stride = 0,
  idleTick = 0,
  behavior,
  behaviorFrame = 0,
  reducedMotion = false,
  hovered = false,
}: {
  animal?: CompanionAnimalId;
  hat?: CompanionHatId;
  pose?: "sit" | "run";
  mood?: PugMoodState;
  stride?: StrideIndex;
  idleTick?: number;
  behavior?: CompanionBehavior;
  behaviorFrame?: number;
  reducedMotion?: boolean;
  hovered?: boolean;
}): PetSpeechAnchor {
  const frameIndex = reducedMotion
    ? pose === "run"
      ? 3
      : mood === "napping"
        ? 9
        : 0
    : getAnimalFrameIndex({
        pose,
        mood,
        stride,
        idleTick,
        behavior: hovered && !behavior && pose !== "run" && mood === "idle" ? "cheer" : behavior,
        behaviorFrame,
      });

  const [headCx, headTopY] = HEAD_TOP_ANCHORS[animal][frameIndex] ?? [HAT_BASE_CX, HAT_BASE_Y];
  const visualTopY = VISUAL_TOP_Y[animal][frameIndex] ?? 12;
  const hatTopY = hat === "none" ? visualTopY : headTopY - HAT_SPEECH_HEADROOM[hat];
  const effectiveTopY = Math.max(2, Math.min(42, Math.min(visualTopY, hatTopY)));

  return {
    headCenterXRatio: headCx / 48,
    headTopFromBottomRatio: (48 - effectiveTopY) / 48,
  };
}

const HIDE_STUDY_GEAR_FRAMES: Record<CompanionAnimalId, readonly number[]> = {
  pug: [9, 10, 13, 14, 15],
  corgi: [9, 10],
  cat: [9, 10, 11, 12, 13, 14],
  bunny: [9, 10, 13, 14],
  "red-panda": [9, 10, 13, 14],
};

/**
 * Per-animal, per-frame head anchor offsets in 48x48 logical pixels,
 * measured relative to the canonical hat base anchor (27, 22) inside /sprites/hats.webp.
 */
function getHeadAnchor(animal: CompanionAnimalId, frameIndex: number): HeadAnchor {
  const [cx, topY] = HEAD_TOP_ANCHORS[animal][frameIndex] ?? [HAT_BASE_CX, 14];
  return {
    dx: cx - HAT_BASE_CX,
    dy: topY - HAT_BASE_Y,
    hideStudyGear: HIDE_STUDY_GEAR_FRAMES[animal].includes(frameIndex),
  };
}

export function getAnimalFrameIndex({
  pose,
  mood,
  stride,
  idleTick,
  behavior,
  behaviorFrame = 0,
}: {
  pose: "sit" | "run";
  mood: PugMoodState;
  stride: StrideIndex;
  idleTick: number;
  behavior?: CompanionBehavior;
  behaviorFrame?: number;
}): number {
  if (pose === "run" || behavior === "run") {
    return 3 + (stride % 4);
  }
  if (mood === "napping" || behavior === "nap") {
    return idleTick % 4 >= 2 ? 10 : 9;
  }
  if (mood === "cheering" || behavior === "cheer") {
    return idleTick % 2 === 1 ? 8 : 7;
  }
  if (behavior === "behavior-a") {
    return behaviorFrame % 2 === 1 ? 12 : 11;
  }
  if (behavior === "behavior-b") {
    return behaviorFrame % 2 === 1 ? 14 : 13;
  }
  if (behavior === "behavior-c") {
    return 15;
  }
  if (behavior === "blink") {
    return 2;
  }
  const tick24 = idleTick % 24;
  if (tick24 === 9 || tick24 === 20) return 2;
  return idleTick % 4 === 1 || idleTick % 4 === 2 ? 1 : 0;
}

/**
 * Renders one cell from a horizontal sprite strip (defaults to smooth supersampling
 * for 192x192 HD sprites; pass crispScaling="pixelated" for small 48x48 FX strips).
 */
function SpriteSheetCell({
  src,
  cols,
  frame,
  naturalCellW,
  naturalCellH,
  className = "",
  animClass,
  animDuration,
  animDelay,
  animPlayState,
  crispScaling = "auto",
}: {
  src: string;
  cols: number;
  frame: number;
  naturalCellW: number;
  naturalCellH: number;
  className?: string;
  animClass?: string;
  animDuration?: string;
  animDelay?: string;
  animPlayState?: "running" | "paused";
  crispScaling?: "pixelated" | "auto";
}) {
  const offsetPct = (frame * 100) / cols;
  return (
    <span className={`block h-full w-full overflow-hidden ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        width={naturalCellW * cols}
        height={naturalCellH}
        decoding="async"
        draggable={false}
        className={`block h-full select-none ${animClass ?? ""}`}
        style={{
          width: `${cols * 100}%`,
          maxWidth: "none",
          imageRendering: crispScaling,
          transform: animClass ? undefined : `translate3d(-${offsetPct}%, 0, 0)`,
          ["--fx-start" as string]: `-${offsetPct}%`,
          animationDuration: animDuration,
          animationDelay: animDelay,
          animationPlayState: animPlayState,
        }}
      />
    </span>
  );
}

/**
 * Animated ArtCraft FX slice that steps cleanly across `frameCount` contiguous cells.
 */
function FxSprite({
  src,
  cols,
  startFrame,
  frameCount,
  width,
  height,
  duration = "1s",
  delay = "0s",
  playState = "running",
  className = "",
  style,
}: {
  src: string;
  cols: number;
  startFrame: number;
  frameCount: number;
  width: number;
  height: number;
  duration?: string;
  delay?: string;
  playState?: "running" | "paused";
  className?: string;
  style?: React.CSSProperties;
}) {
  const startPct = (startFrame * 100) / cols;
  const endPct = ((startFrame + frameCount) * 100) / cols;
  const stepAnim = frameCount > 1 ? `pug-fx-step-${frameCount}` : undefined;

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none block overflow-hidden ${className}`}
      style={{ width: `${width}px`, height: `${height}px`, ...style }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        width={48 * cols}
        height={48}
        decoding="async"
        draggable={false}
        className={`block h-full select-none ${stepAnim ?? ""}`}
        style={{
          width: `${cols * 100}%`,
          maxWidth: "none",
          imageRendering: "pixelated",
          transform: stepAnim ? undefined : `translate3d(-${startPct}%, 0, 0)`,
          ["--fx-from" as string]: `-${startPct}%`,
          ["--fx-to" as string]: `-${endPct}%`,
          animationDuration: duration,
          animationDelay: delay,
          animationPlayState: playState,
        }}
      />
    </span>
  );
}

export function PixelCoinIcon({
  size = 16,
  animated = false,
  className = "",
}: {
  size?: number;
  animated?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 overflow-hidden align-middle ${className}`}
      style={{ width: `${size}px`, height: `${size}px` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/sprites/coin.webp"
        alt=""
        width={192}
        height={48}
        decoding="async"
        draggable={false}
        className={`block h-full select-none ${animated ? "pug-coin-gleam" : ""}`}
        style={{
          width: "400%",
          maxWidth: "none",
          imageRendering: "pixelated",
          transform: animated ? undefined : "translate3d(0, 0, 0)",
        }}
      />
    </span>
  );
}

export function CoinAmount({
  amount,
  size = 16,
  animated = false,
  prefix = "",
  className = "",
}: {
  amount: number;
  size?: number;
  animated?: boolean;
  prefix?: string;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1 tabular-nums ${className}`}>
      <PixelCoinIcon size={size} animated={animated} />
      <span aria-hidden="true">
        {prefix}
        {amount}
      </span>
      <span className="sr-only">
        {prefix}
        {amount} coins
      </span>
    </span>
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
        <rect x="4" y="5" width="8" height="2" fill="currentColor" opacity="0.32" />
      </svg>
    );
  }

  const hatIdx = HAT_FRAME_INDEX[hat] ?? 0;
  return (
    <span
      aria-hidden="true"
      className="relative block shrink-0 overflow-hidden"
      style={{ width: `${size}px`, height: `${size}px` }}
    >
      <SpriteSheetCell
        src="/sprites/hats-preview.webp"
        cols={HAT_COLS}
        frame={hatIdx}
        naturalCellW={192}
        naturalCellH={192}
      />
    </span>
  );
}

export const CompanionSprite = memo(function CompanionSprite({
  animal = "pug",
  hat = "none",
  pose = "sit",
  idleTick = 0,
  stride = 0,
  hovered = false,
  reducedMotion = false,
  mood = "idle",
  behavior,
  behaviorFrame = 0,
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
  behavior?: CompanionBehavior;
  behaviorFrame?: number;
  width?: number;
  height?: number;
}) {
  const frameIndex = reducedMotion
    ? pose === "run"
      ? 3
      : mood === "napping"
        ? 9
        : 0
    : getAnimalFrameIndex({
        pose,
        mood,
        stride,
        idleTick,
        behavior: hovered && !behavior && pose !== "run" && mood === "idle" ? "cheer" : behavior,
        behaviorFrame,
      });

  const anchor = getHeadAnchor(animal, frameIndex);
  const hatIdx = HAT_FRAME_INDEX[hat];
  const studying = mood === "studying" && !anchor.hideStudyGear;

  // Keep square 1:1 sprite aspect grounded cleanly at bottom of allocated box
  const spriteSide = Math.min(width, height);
  const hatLeftPct = (anchor.dx / 48) * 100;
  const hatTopPct = (anchor.dy / 48) * 100;
  const studyTopPct = (anchor.dy / 48) * 100;

  return (
    <span
      className="relative inline-flex shrink-0 items-end justify-center overflow-visible"
      style={{ width: `${width}px`, height: `${height}px` }}
    >
      <span
        className="relative block"
        style={{ width: `${spriteSide}px`, height: `${spriteSide}px` }}
      >
        <SpriteSheetCell
          src={`/sprites/animals/${animal}.webp`}
          cols={ANIMAL_COLS}
          frame={frameIndex}
          naturalCellW={192}
          naturalCellH={192}
        />

        {hatIdx !== undefined && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              transform: `translate3d(${hatLeftPct}%, ${hatTopPct}%, 0)`,
            }}
          >
            <SpriteSheetCell
              src="/sprites/hats.webp"
              cols={HAT_COLS}
              frame={hatIdx}
              naturalCellW={192}
              naturalCellH={192}
            />
          </span>
        )}

        {studying && (
          <svg
            aria-hidden="true"
            viewBox="0 0 48 48"
            shapeRendering="crispEdges"
            className="pointer-events-none absolute inset-0 h-full w-full"
            style={{
              transform: `translate3d(${hatLeftPct}%, ${studyTopPct}%, 0)`,
            }}
          >
            {/* Classic side-profile study glasses aligned over eyes */}
            <rect x="26" y="25" width="8" height="2" fill={GLASSES_RIM} />
            <rect x="32" y="27" width="2" height="2" fill={GLASSES_LENS} fillOpacity="0.85" />
            <rect x="26" y="29" width="8" height="2" fill={GLASSES_RIM} />
            {/* Cozy scholar bandana on neck */}
            <rect x="24" y="34" width="10" height="4" fill={BANDANA_MAIN} />
            <rect x="22" y="36" width="4" height="2" fill={BANDANA_SHADOW} />
            <rect x="26" y="38" width="4" height="2" fill={BANDANA_MAIN} />
          </svg>
        )}
      </span>
    </span>
  );
});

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
  { left: "6%", delay: "0s", dur: "4.8s", size: 14 },
  { left: "19%", delay: "-1.6s", dur: "5.4s", size: 12 },
  { left: "34%", delay: "-2.9s", dur: "4.5s", size: 15 },
  { left: "49%", delay: "-0.8s", dur: "5.7s", size: 11 },
  { left: "63%", delay: "-3.2s", dur: "4.9s", size: 14 },
  { left: "76%", delay: "-1.9s", dur: "5.2s", size: 12 },
  { left: "88%", delay: "-4.1s", dur: "4.7s", size: 13 },
  { left: "27%", delay: "-3.7s", dur: "5.5s", size: 11 },
] as const;

const SNOW_FLAKES = [
  { left: "5%", delay: "0s", dur: "4.6s", size: 12 },
  { left: "14%", delay: "-1.4s", dur: "5.5s", size: 9 },
  { left: "24%", delay: "-2.8s", dur: "4.2s", size: 13 },
  { left: "35%", delay: "-0.7s", dur: "5.2s", size: 9 },
  { left: "47%", delay: "-3.3s", dur: "4.8s", size: 12 },
  { left: "58%", delay: "-1.9s", dur: "5.6s", size: 10 },
  { left: "69%", delay: "-2.4s", dur: "4.4s", size: 13 },
  { left: "80%", delay: "-0.5s", dur: "5.1s", size: 9 },
  { left: "91%", delay: "-3.0s", dur: "4.7s", size: 12 },
] as const;

const MEADOW_DANDELIONS = [
  { left: "12%", top: "24%", delay: "0s", dur: "9.5s", size: 14 },
  { left: "36%", top: "14%", delay: "-3.1s", dur: "11s", size: 12 },
  { left: "64%", top: "28%", delay: "-5.7s", dur: "10s", size: 13 },
  { left: "82%", top: "18%", delay: "-7.2s", dur: "11.5s", size: 11 },
] as const;

const MEADOW_SPARKLES = [
  { left: "18%", bottom: "18%", delay: "0s", size: 12 },
  { left: "46%", bottom: "26%", delay: "-1.3s", size: 10 },
  { left: "73%", bottom: "15%", delay: "-2.5s", size: 12 },
  { left: "89%", bottom: "32%", delay: "-0.7s", size: 10 },
] as const;

const CAMP_EMBERS = [
  { left: "49.1%", bottom: "45%", delay: "0s", dur: "2.1s", size: 10 },
  { left: "50.7%", bottom: "44%", delay: "-0.6s", dur: "2.4s", size: 9 },
  { left: "49.9%", bottom: "46%", delay: "-1.2s", dur: "1.9s", size: 10 },
  { left: "51.3%", bottom: "45%", delay: "-1.8s", dur: "2.3s", size: 8 },
] as const;

const CAMP_FIREFLIES = [
  { left: "16%", bottom: "34%", delay: "0s", size: 14 },
  { left: "29%", bottom: "48%", delay: "-1.7s", size: 12 },
  { left: "72%", bottom: "42%", delay: "-3.2s", size: 14 },
  { left: "85%", bottom: "32%", delay: "-4.4s", size: 12 },
] as const;

const OCEAN_GLINTS = [
  { left: "13%", bottom: "59%", width: 20, height: 14, delay: "0s" },
  { left: "32%", bottom: "54%", width: 24, height: 16, delay: "-1.1s" },
  { left: "52%", bottom: "62%", width: 18, height: 13, delay: "-2.0s" },
  { left: "69%", bottom: "53%", width: 26, height: 16, delay: "-0.6s" },
  { left: "82%", bottom: "58%", width: 18, height: 13, delay: "-1.6s" },
] as const;

function PixelCloud({
  size = "md",
  night = false,
  className = "",
}: {
  size?: "sm" | "md" | "lg";
  night?: boolean;
  className?: string;
}) {
  const dims =
    size === "lg"
      ? { w: 54, h: 20 }
      : size === "sm"
        ? { w: 30, h: 12 }
        : { w: 42, h: 16 };
  const cTop = night ? "#6f7d99" : "#ffffff";
  const cMid = night ? "#525e78" : "#eef6fc";
  const cShade = night ? "#3f4961" : "#c7dfee";
  const cBase = night ? "#323a4f" : "#9dbbd1";

  return (
    <svg
      width={dims.w}
      height={dims.h}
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
  animState,
}: {
  reducedMotion: boolean;
  night: boolean;
  animState: "running" | "paused";
}) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-[44px] overflow-hidden">
      <div
        className={`absolute top-[4px] left-[7%] ${reducedMotion ? "" : "pug-cloud-drift-slow"}`}
        style={{ animationPlayState: animState }}
      >
        <PixelCloud size="sm" night={night} />
      </div>
      <div
        className={`absolute top-[7px] left-[38%] ${reducedMotion ? "" : "pug-cloud-drift-mid"}`}
        style={{ animationPlayState: animState }}
      >
        <PixelCloud size="md" night={night} />
      </div>
      <div
        className={`absolute top-[3px] right-[9%] ${reducedMotion ? "" : "pug-cloud-drift-slow"}`}
        style={{ animationPlayState: animState }}
      >
        <PixelCloud size="sm" night={night} />
      </div>
    </div>
  );
}

function PixelSunOverlay({
  reducedMotion,
  warmWeather,
  animState,
}: {
  reducedMotion: boolean;
  warmWeather: boolean;
  animState: "running" | "paused";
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
        <g
          className={reducedMotion ? undefined : "pug-pixel-sun-pulse"}
          style={{ transformOrigin: "9px 9px", animationPlayState: animState }}
        >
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

function PixelRainOverlay({
  reducedMotion,
  animState,
}: {
  reducedMotion: boolean;
  animState: "running" | "paused";
}) {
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
                animationPlayState: animState,
              }}
            />
          ))}
          <span className="pug-pixel-splash absolute bottom-[4px] left-[14%] h-[2px] w-[6px]" style={{ backgroundColor: "#dcf0ff", animationDelay: "0s", animationPlayState: animState }} />
          <span className="pug-pixel-splash absolute bottom-[6px] left-[38%] h-[2px] w-[6px]" style={{ backgroundColor: "#dcf0ff", animationDelay: "-0.42s", animationPlayState: animState }} />
          <span className="pug-pixel-splash absolute bottom-[5px] left-[62%] h-[2px] w-[6px]" style={{ backgroundColor: "#dcf0ff", animationDelay: "-0.19s", animationPlayState: animState }} />
          <span className="pug-pixel-splash absolute bottom-[4px] left-[84%] h-[2px] w-[6px]" style={{ backgroundColor: "#dcf0ff", animationDelay: "-0.65s", animationPlayState: animState }} />
        </>
      )}
    </div>
  );
}

const SCENE_IMAGE_MAP: Partial<Record<CompanionBackgroundId, string>> = {
  meadow: "/scenes/meadow.webp",
  sakura: "/scenes/sakura.webp",
  desk: "/scenes/desk.webp",
  "night-camp": "/scenes/night-camp.webp",
  "snow-cabin": "/scenes/snow-cabin.webp",
  boardwalk: "/scenes/boardwalk.webp",
};

const SCENE_FALLBACK_BG: Record<CompanionBackgroundId, string> = {
  meadow: "#2f5d48",
  sakura: "#3b5c49",
  desk: "#593827",
  "night-camp": "#1a2838",
  "snow-cabin": "#7ba4c4",
  boardwalk: "#7a5435",
};

export const CompanionSceneBackdrop = memo(function CompanionSceneBackdrop({
  background = "meadow",
  meadowMood,
  meadowWeather,
  isNightSky,
  reducedMotion,
  suspended,
  isRunning,
  phase,
  compact = false,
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
  compact?: boolean;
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
  const sceneSrc = SCENE_IMAGE_MAP[background] ?? "/scenes/meadow.webp";
  const animState: "running" | "paused" = suspended || reducedMotion ? "paused" : "running";
  const showParticles = !compact && !reducedMotion;
  const isMeadow = background === "meadow";

  return (
    <div
      aria-hidden="true"
      className={`pug-meadow-sky-${meadowMood} pug-meadow-weather-${meadowWeather} pointer-events-none absolute inset-0 z-0 overflow-hidden select-none`}
      style={{
        animationPlayState: animState,
        backgroundColor: SCENE_FALLBACK_BG[background] ?? "#2f5d48",
        contain: "layout paint style",
      }}
    >
      {/* Layer 3 - Background: slowest parallax panoramic scene + far-horizon depth */}
      <div
        className="absolute"
        style={{
          top: -2,
          right: -14,
          bottom: -2,
          left: -14,
          transform: `translate3d(${
            reducedMotion || compact || phase === "init"
              ? 0
              : phase === "run-right" || phase === "rest-right"
                ? -4
                : 4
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
          width={768}
          height={288}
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

        {/* Subtle far-horizon atmospheric haze band for deeper separation from the pet */}
        {!compact && background !== "desk" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-[52%]"
            style={{
              background: effectiveNight
                ? "linear-gradient(to bottom, rgba(16, 26, 46, 0.16) 0%, rgba(16, 26, 46, 0) 100%)"
                : background === "snow-cabin"
                  ? "linear-gradient(to bottom, rgba(226, 242, 255, 0.2) 0%, rgba(226, 242, 255, 0) 100%)"
                  : "linear-gradient(to bottom, rgba(255, 248, 224, 0.1) 0%, rgba(255, 248, 224, 0) 100%)",
            }}
          />
        )}

        {/* Scene-locked 8:3 overlay container anchored to bottom to match object-bottom */}
        {!isMeadow && showParticles && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[3] aspect-[8/3] w-full">
            {/* Sakura Park: flickering ArtCraft lantern candle glow */}
            {background === "sakura" && (
              <FxSprite
                src="/sprites/fx/sakura-fx.webp"
                cols={12}
                startFrame={4}
                frameCount={4}
                width={26}
                height={26}
                duration="1.4s"
                playState={animState}
                className="absolute -translate-x-1/2 translate-y-1/2 opacity-90"
                style={{ left: "24.4%", bottom: "48.3%" }}
              />
            )}

            {/* Study Desk: mug curling steam, window cloud/bird, brass lamp glow & dust motes */}
            {background === "desk" && (
              <>
                <span
                  className="pug-window-drift absolute overflow-hidden"
                  style={{ left: "31%", top: "10%", width: "30%", height: "32%" }}
                >
                  <FxSprite
                    src="/sprites/fx/desk-fx.webp"
                    cols={12}
                    startFrame={10}
                    frameCount={1}
                    width={24}
                    height={24}
                    playState={animState}
                    className="pug-window-cloud absolute top-[6%]"
                    style={{ animationPlayState: animState }}
                  />
                  <FxSprite
                    src="/sprites/fx/desk-fx.webp"
                    cols={12}
                    startFrame={11}
                    frameCount={1}
                    width={16}
                    height={16}
                    playState={animState}
                    className="pug-window-bird absolute top-[26%]"
                    style={{ animationPlayState: animState }}
                  />
                </span>

                <span
                  className="pug-warm-breath absolute rounded-full"
                  style={{
                    left: "77%",
                    bottom: "36%",
                    width: "18%",
                    height: "36%",
                    background: "radial-gradient(circle, rgba(255,228,132,0.24) 0%, rgba(255,228,132,0) 70%)",
                    animationPlayState: animState,
                  }}
                />

                <FxSprite
                  src="/sprites/fx/desk-fx.webp"
                  cols={12}
                  startFrame={0}
                  frameCount={6}
                  width={28}
                  height={28}
                  duration="2.2s"
                  playState={animState}
                  className="absolute -translate-x-1/2"
                  style={{ left: "67.5%", bottom: "49%" }}
                />

                {[
                  { left: "78%", bottom: "42%", delay: "-0.4s", size: 12 },
                  { left: "84%", bottom: "50%", delay: "-1.9s", size: 10 },
                  { left: "81%", bottom: "58%", delay: "-3.1s", size: 11 },
                  { left: "88%", bottom: "44%", delay: "-4.2s", size: 9 },
                ].map((m, idx) => (
                  <FxSprite
                    key={idx}
                    src="/sprites/fx/desk-fx.webp"
                    cols={12}
                    startFrame={6}
                    frameCount={4}
                    width={m.size}
                    height={m.size}
                    duration="2.4s"
                    delay={m.delay}
                    playState={animState}
                    className="pug-mote-float absolute"
                    style={{
                      left: m.left,
                      bottom: m.bottom,
                      animationDelay: m.delay,
                      animationPlayState: animState,
                    }}
                  />
                ))}
              </>
            )}

            {/* Starry Night Camp: warm firelight aura, crackling ArtCraft flame, rising embers, fireflies & shooting star */}
            {background === "night-camp" && (
              <>
                <span
                  className="pug-warm-breath absolute -translate-x-1/2 translate-y-1/2 rounded-full"
                  style={{
                    left: "50%",
                    bottom: "39%",
                    width: "26%",
                    height: "52%",
                    background: "radial-gradient(circle, rgba(255,158,64,0.28) 0%, rgba(255,120,40,0) 70%)",
                    animationPlayState: animState,
                  }}
                />
                <span
                  className="pug-warm-breath absolute -translate-x-1/2 translate-y-1/2 rounded-full"
                  style={{
                    left: "18%",
                    bottom: "42%",
                    width: "16%",
                    height: "32%",
                    background: "radial-gradient(circle, rgba(255,214,102,0.18) 0%, rgba(255,214,102,0) 70%)",
                    animationDelay: "-1.1s",
                    animationPlayState: animState,
                  }}
                />
                <FxSprite
                  src="/sprites/fx/night-camp-fx.webp"
                  cols={16}
                  startFrame={0}
                  frameCount={6}
                  width={34}
                  height={34}
                  duration="0.85s"
                  playState={animState}
                  className="absolute -translate-x-1/2"
                  style={{ left: "50%", bottom: "36.5%" }}
                />
                {CAMP_EMBERS.map((e, idx) => (
                  <FxSprite
                    key={idx}
                    src="/sprites/fx/night-camp-fx.webp"
                    cols={16}
                    startFrame={6}
                    frameCount={4}
                    width={e.size}
                    height={e.size}
                    duration="1.1s"
                    delay={e.delay}
                    playState={animState}
                    className="pug-ember-rise absolute"
                    style={{
                      left: e.left,
                      bottom: e.bottom,
                      animationDelay: e.delay,
                      animationDuration: e.dur,
                      animationPlayState: animState,
                    }}
                  />
                ))}
                {CAMP_FIREFLIES.map((ff, idx) => (
                  <FxSprite
                    key={idx}
                    src="/sprites/fx/night-camp-fx.webp"
                    cols={16}
                    startFrame={10}
                    frameCount={4}
                    width={ff.size}
                    height={ff.size}
                    duration="1.8s"
                    delay={ff.delay}
                    playState={animState}
                    className="pug-firefly-drift absolute"
                    style={{
                      left: ff.left,
                      bottom: ff.bottom,
                      animationDelay: ff.delay,
                      animationPlayState: animState,
                    }}
                  />
                ))}
                <FxSprite
                  src="/sprites/fx/night-camp-fx.webp"
                  cols={16}
                  startFrame={14}
                  frameCount={1}
                  width={30}
                  height={30}
                  playState={animState}
                  className="pug-shooting-star absolute top-[6%] left-[12%]"
                  style={{ animationPlayState: animState }}
                />
              </>
            )}

            {/* Snowy Pine Cabin: billowing chimney smoke puffs, hearth glow & frost sparkles */}
            {background === "snow-cabin" && (
              <>
                <span
                  className="pug-warm-breath absolute -translate-x-1/2 translate-y-1/2 rounded-full"
                  style={{
                    left: "77%",
                    bottom: "44%",
                    width: "18%",
                    height: "36%",
                    background: "radial-gradient(circle, rgba(255,214,112,0.22) 0%, rgba(255,214,112,0) 70%)",
                    animationPlayState: animState,
                  }}
                />
                <FxSprite
                  src="/sprites/fx/snow-cabin-fx.webp"
                  cols={14}
                  startFrame={4}
                  frameCount={6}
                  width={28}
                  height={28}
                  duration="2.6s"
                  playState={animState}
                  className="absolute -translate-x-1/2"
                  style={{ left: "85.5%", bottom: "82%" }}
                />
                {[
                  { left: "26%", bottom: "26%", delay: "0s" },
                  { left: "58%", bottom: "20%", delay: "-1.4s" },
                  { left: "14%", bottom: "42%", delay: "-2.3s" },
                ].map((fr, idx) => (
                  <FxSprite
                    key={idx}
                    src="/sprites/fx/snow-cabin-fx.webp"
                    cols={14}
                    startFrame={10}
                    frameCount={4}
                    width={14}
                    height={14}
                    duration="2.2s"
                    delay={fr.delay}
                    playState={animState}
                    className="pug-star-twinkle absolute"
                    style={{
                      left: fr.left,
                      bottom: fr.bottom,
                      animationDelay: fr.delay,
                      animationPlayState: animState,
                    }}
                  />
                ))}
              </>
            )}

            {/* Ocean Boardwalk: shimmering surf glints, lighthouse beacon & distant sailboat bob */}
            {background === "boardwalk" && meadowWeather !== "rain" && (
              <>
                {OCEAN_GLINTS.map((g, idx) => (
                  <FxSprite
                    key={idx}
                    src="/sprites/fx/boardwalk-fx.webp"
                    cols={12}
                    startFrame={4}
                    frameCount={4}
                    width={g.width}
                    height={g.height}
                    duration="2.0s"
                    delay={g.delay}
                    playState={animState}
                    className="absolute -translate-x-1/2"
                    style={{ left: g.left, bottom: g.bottom }}
                  />
                ))}
                <FxSprite
                  src="/sprites/fx/boardwalk-fx.webp"
                  cols={12}
                  startFrame={8}
                  frameCount={4}
                  width={26}
                  height={26}
                  duration="1.8s"
                  playState={animState}
                  className="pug-lighthouse-beam absolute -translate-x-1/2 translate-y-1/2"
                  style={{ left: "86%", bottom: "63%", animationPlayState: animState }}
                />
                <span
                  className="pug-boat-bob absolute h-[2px] w-[16px]"
                  style={{
                    left: "18%",
                    bottom: "58%",
                    backgroundColor: "rgba(255,255,255,0.65)",
                    animationPlayState: animState,
                  }}
                />
              </>
            )}
          </div>
        )}
      </div>

      {/* Atmosphere tint layer for Day / Sunset / Twilight / Night */}
      <div className="pug-meadow-atmosphere pointer-events-none absolute inset-0 z-[1]" />

      {/* Moving pixel sunbeams on clear day */}
      {showParticles &&
        meadowWeather !== "rain" &&
        !effectiveNight &&
        background !== "desk" && (
          <div className="pug-meadow-sunbeam" style={{ animationPlayState: animState }} />
        )}

      {showSun && (
        <PixelSunOverlay
          reducedMotion={reducedMotion}
          warmWeather={meadowWeather === "warm"}
          animState={animState}
        />
      )}

      {showClouds && (
        <PixelCloudsOverlay
          reducedMotion={reducedMotion}
          night={effectiveNight}
          animState={animState}
        />
      )}

      {/* Twinkling sky stars for night themes & night-camp */}
      {effectiveNight && showParticles && (
        <svg
          width="100%"
          height="36"
          viewBox="0 0 120 36"
          preserveAspectRatio="xMidYMin slice"
          shapeRendering="crispEdges"
          className="pointer-events-none absolute inset-x-0 top-0 z-[2]"
        >
          <rect x="14" y="6" width="2" height="2" fill="#f8f2d4" className="pug-star-twinkle" style={{ animationPlayState: animState }} />
          <rect x="38" y="11" width="1" height="1" fill="#dce8ff" className="pug-star-twinkle" style={{ animationDelay: "-1.1s", animationPlayState: animState }} />
          <rect x="62" y="4" width="2" height="2" fill="#fff0b8" className="pug-star-twinkle" style={{ animationDelay: "-0.4s", animationPlayState: animState }} />
          <rect x="94" y="9" width="2" height="2" fill="#f8f2d4" className="pug-star-twinkle" style={{ animationDelay: "-1.6s", animationPlayState: animState }} />
          <rect x="26" y="16" width="1" height="1" fill="#ffffff" className="pug-star-twinkle" style={{ animationDelay: "-2.2s", animationPlayState: animState }} />
          <rect x="76" y="7" width="1" height="1" fill="#dce8ff" className="pug-star-twinkle" style={{ animationDelay: "-0.7s", animationPlayState: animState }} />
          <rect x="111" y="6" width="1" height="1" fill="#f8f2d4" className="pug-star-twinkle" style={{ animationDelay: "-1.8s", animationPlayState: animState }} />
        </svg>
      )}

      {/* Sunny Meadow: flapping ArtCraft butterflies, drifting dandelions & wildflower sparkles */}
      {isMeadow && showParticles && meadowWeather !== "rain" && (
        <>
          <div
            className="pug-butterfly-flight absolute top-[18px] left-0 z-[5]"
            style={{ animationPlayState: animState }}
          >
            <FxSprite
              src="/sprites/fx/meadow-fx.webp"
              cols={12}
              startFrame={0}
              frameCount={4}
              width={20}
              height={20}
              duration="0.48s"
              playState={animState}
            />
          </div>
          <div
            className="pug-butterfly-flight absolute top-[34px] left-0 z-[5]"
            style={{ animationDelay: "-7.5s", animationDuration: "18s", animationPlayState: animState }}
          >
            <FxSprite
              src="/sprites/fx/meadow-fx.webp"
              cols={12}
              startFrame={0}
              frameCount={4}
              width={16}
              height={16}
              duration="0.54s"
              playState={animState}
            />
          </div>
          {MEADOW_DANDELIONS.map((d, idx) => (
            <FxSprite
              key={idx}
              src="/sprites/fx/meadow-fx.webp"
              cols={12}
              startFrame={4}
              frameCount={4}
              width={d.size}
              height={d.size}
              duration="2.8s"
              delay={d.delay}
              playState={animState}
              className="pug-dandelion-drift absolute z-[4]"
              style={{
                left: d.left,
                top: d.top,
                animationDelay: d.delay,
                animationDuration: d.dur,
                animationPlayState: animState,
              }}
            />
          ))}
          {MEADOW_SPARKLES.map((sp, idx) => (
            <FxSprite
              key={idx}
              src="/sprites/fx/meadow-fx.webp"
              cols={12}
              startFrame={8}
              frameCount={4}
              width={sp.size}
              height={sp.size}
              duration="2.2s"
              delay={sp.delay}
              playState={animState}
              className="pug-mote-float absolute z-[4]"
              style={{
                left: sp.left,
                bottom: sp.bottom,
                animationDelay: sp.delay,
                animationPlayState: animState,
              }}
            />
          ))}
        </>
      )}

      {/* Sakura Park: tumbling notched ArtCraft sakura petals + spring pink butterfly */}
      {background === "sakura" && showParticles && (
        <div className="pointer-events-none absolute inset-0 z-[5]">
          {SAKURA_PETALS.map((pt, idx) => (
            <FxSprite
              key={idx}
              src="/sprites/fx/sakura-fx.webp"
              cols={12}
              startFrame={0}
              frameCount={4}
              width={pt.size}
              height={pt.size}
              duration="1.4s"
              delay={pt.delay}
              playState={animState}
              className="pug-pixel-petal-fall absolute top-0"
              style={{
                left: pt.left,
                animationDelay: pt.delay,
                animationDuration: pt.dur,
                animationPlayState: animState,
              }}
            />
          ))}
          {!effectiveNight && meadowWeather !== "rain" && (
            <div
              className="pug-butterfly-flight absolute top-[22px] left-0"
              style={{ animationDelay: "-4s", animationDuration: "16s", animationPlayState: animState }}
            >
              <FxSprite
                src="/sprites/fx/sakura-fx.webp"
                cols={12}
                startFrame={8}
                frameCount={4}
                width={18}
                height={18}
                duration="0.52s"
                playState={animState}
              />
            </div>
          )}
        </div>
      )}

      {/* Snowy Pine Cabin: multi-depth ArtCraft crystalline snowflakes */}
      {background === "snow-cabin" && showParticles && (
        <div className="pointer-events-none absolute inset-0 z-[5]">
          {SNOW_FLAKES.map((sf, idx) => (
            <FxSprite
              key={idx}
              src="/sprites/fx/snow-cabin-fx.webp"
              cols={14}
              startFrame={0}
              frameCount={4}
              width={sf.size}
              height={sf.size}
              duration="1.8s"
              delay={sf.delay}
              playState={animState}
              className="pug-pixel-snow-fall absolute top-0"
              style={{
                left: sf.left,
                animationDelay: sf.delay,
                animationDuration: sf.dur,
                animationPlayState: animState,
              }}
            />
          ))}
        </div>
      )}

      {/* Ocean Boardwalk: flapping ArtCraft coastal seagulls gliding at two heights */}
      {background === "boardwalk" &&
        !effectiveNight &&
        meadowWeather !== "rain" &&
        showParticles && (
          <>
            <div
              className="pug-gull-glide absolute top-[10px] left-0 z-[4]"
              style={{ animationPlayState: animState }}
            >
              <FxSprite
                src="/sprites/fx/boardwalk-fx.webp"
                cols={12}
                startFrame={0}
                frameCount={4}
                width={20}
                height={20}
                duration="0.9s"
                playState={animState}
              />
            </div>
            <div
              className="pug-gull-glide absolute top-[22px] left-0 z-[4] opacity-85"
              style={{ animationDelay: "-9s", animationDuration: "22s", animationPlayState: animState }}
            >
              <FxSprite
                src="/sprites/fx/boardwalk-fx.webp"
                cols={12}
                startFrame={0}
                frameCount={4}
                width={14}
                height={14}
                duration="1.1s"
                playState={animState}
              />
            </div>
          </>
        )}

      {/* Blocky pixel rain clouds + drops + splashes */}
      {meadowWeather === "rain" && (
        <PixelRainOverlay reducedMotion={reducedMotion || compact} animState={animState} />
      )}
    </div>
  );
});
