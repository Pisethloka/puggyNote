"use client";

import { memo, useEffect, useRef, useState } from "react";
import type { CompanionBackgroundId } from "@/lib/companion";
import type { MeadowWeather } from "@/components/CompanionArt";

export type CompanionPhase =
  | "init"
  | "run-right"
  | "rest-right"
  | "run-left"
  | "rest-left";

export interface PropInteractionEvent {
  message: string;
  cheer?: boolean;
}

const OUTLINE = "#241416";

function getParallaxShiftPx(
  phase: CompanionPhase,
  magnitude: number,
  disabled: boolean
): number {
  if (disabled || phase === "init") return 0;
  return phase === "run-right" || phase === "rest-right"
    ? -magnitude
    : magnitude;
}

interface InteractivePropDef {
  id: string;
  leftPct: number;
  label: string;
  toggleable?: boolean;
  defaultLitAtNight?: boolean;
  burstColor: string;
  burstAltColor?: string;
  animation: "bounce" | "wiggle";
  messageOn: string;
  messageOff?: string;
  cheer?: boolean;
  render: (lit: boolean) => React.ReactNode;
}

const SCENE_PROPS: Record<CompanionBackgroundId, readonly InteractivePropDef[]> = {
  meadow: [
    {
      id: "meadow-flowers",
      leftPct: 34,
      label: "Tap wildflowers and clover",
      burstColor: "#fff8d6",
      burstAltColor: "#f7a8b8",
      animation: "wiggle",
      messageOn: "Smells like spring!",
      render: () => (
        <svg width="26" height="22" viewBox="0 0 13 11" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="2" y="7" width="1" height="4" fill="#3a7d44" />
          <rect x="1" y="9" width="1" height="2" fill="#2c5e35" />
          <rect x="1" y="5" width="3" height="2" fill="#fff8e7" />
          <rect x="2" y="6" width="1" height="1" fill="#f2c14e" />
          <rect x="6" y="6" width="1" height="5" fill="#4f9b53" />
          <rect x="5" y="4" width="3" height="2" fill="#f7a8b8" />
          <rect x="6" y="5" width="1" height="1" fill="#fff6cf" />
          <rect x="10" y="7" width="1" height="4" fill="#3a7d44" />
          <rect x="9" y="5" width="3" height="2" fill="#ffd966" />
          <rect x="10" y="6" width="1" height="1" fill="#c97b2b" />
          <rect x="4" y="10" width="2" height="1" fill="#77c66e" />
          <rect x="8" y="10" width="2" height="1" fill="#2c5e35" />
        </svg>
      ),
    },
    {
      id: "meadow-mushroom",
      leftPct: 56,
      label: "Tap mossy red mushroom",
      burstColor: "#fff3c4",
      burstAltColor: "#f26b6b",
      animation: "bounce",
      messageOn: "Boing! Soft cap!",
      cheer: true,
      render: () => (
        <svg width="26" height="22" viewBox="0 0 13 11" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="2" y="8" width="4" height="3" fill="#6f7a7c" />
          <rect x="3" y="7" width="2" height="1" fill="#92a0a3" />
          <rect x="2" y="8" width="2" height="1" fill="#5ca85a" />
          <rect x="7" y="6" width="3" height="5" fill="#f0e2c6" />
          <rect x="8" y="7" width="1" height="4" fill="#d8c3a0" />
          <rect x="5" y="3" width="7" height="3" fill="#d14b4b" />
          <rect x="6" y="2" width="5" height="1" fill="#e0665e" />
          <rect x="6" y="4" width="1" height="1" fill="#fff7e6" />
          <rect x="9" y="3" width="1" height="1" fill="#fff7e6" />
          <rect x="10" y="5" width="1" height="1" fill="#fff7e6" />
          <rect x="5" y="6" width="7" height="1" fill="#8f2c2c" />
        </svg>
      ),
    },
    {
      id: "meadow-lantern",
      leftPct: 73,
      label: "Toggle cozy meadow lantern",
      toggleable: true,
      defaultLitAtNight: true,
      burstColor: "#ffe28a",
      burstAltColor: "#fff7d1",
      animation: "wiggle",
      messageOn: "Warm lantern glow!",
      messageOff: "Saving lantern light!",
      render: (lit) => (
        <svg width="22" height="30" viewBox="0 0 11 15" shapeRendering="crispEdges" aria-hidden="true" className="overflow-visible">
          {lit && <circle cx="7.5" cy="5.5" r="7" fill="rgba(255,214,102,0.34)" />}
          <rect x="2" y="13" width="4" height="2" fill="#5a3b2a" />
          <rect x="3" y="2" width="2" height="11" fill="#7c523a" />
          <rect x="3" y="2" width="1" height="11" fill="#9a694c" />
          <rect x="5" y="2" width="4" height="1" fill="#7c523a" />
          <rect x="7" y="3" width="1" height="1" fill={OUTLINE} />
          <rect x="5" y="4" width="5" height="1" fill="#3a3f47" />
          <rect x="6" y="5" width="3" height="3" fill={lit ? "#ffe37a" : "#7c8996"} />
          {lit && <rect x="7" y="6" width="1" height="1" fill="#fffdf0" />}
          <rect x="5" y="8" width="5" height="1" fill="#3a3f47" />
        </svg>
      ),
    },
  ],
  sakura: [
    {
      id: "sakura-lantern",
      leftPct: 28,
      label: "Toggle stone park lantern",
      toggleable: true,
      defaultLitAtNight: true,
      burstColor: "#ffd97d",
      burstAltColor: "#fff4d4",
      animation: "wiggle",
      messageOn: "Soft lantern glow!",
      messageOff: "Lantern resting!",
      render: (lit) => (
        <svg width="24" height="30" viewBox="0 0 12 15" shapeRendering="crispEdges" aria-hidden="true" className="overflow-visible">
          {lit && <circle cx="6" cy="5.5" r="7.5" fill="rgba(255,204,102,0.34)" />}
          <rect x="2" y="13" width="8" height="2" fill="#6f787d" />
          <rect x="4" y="8" width="4" height="5" fill="#8d969c" />
          <rect x="5" y="8" width="1" height="5" fill="#a8b0b5" />
          <rect x="3" y="7" width="6" height="1" fill="#6f787d" />
          <rect x="4" y="4" width="4" height="3" fill={lit ? "#ffe27a" : "#5a6268"} />
          {lit && <rect x="5" y="5" width="2" height="1" fill="#fffdf2" />}
          <rect x="2" y="3" width="8" height="1" fill="#6f787d" />
          <rect x="4" y="2" width="4" height="1" fill="#9da5aa" />
          <rect x="5" y="1" width="2" height="1" fill="#7c858a" />
        </svg>
      ),
    },
    {
      id: "sakura-matcha",
      leftPct: 53,
      label: "Tap matcha tea stool",
      burstColor: "#d9f5c6",
      burstAltColor: "#fffaf0",
      animation: "bounce",
      messageOn: "Warm tea break!",
      render: () => (
        <svg width="24" height="24" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="2" y="8" width="2" height="4" fill="#6d4731" />
          <rect x="8" y="8" width="2" height="4" fill="#6d4731" />
          <rect x="1" y="7" width="10" height="2" fill="#9c6a49" />
          <rect x="1" y="7" width="10" height="1" fill="#b8845d" />
          <rect x="4" y="4" width="4" height="3" fill="#f3ede1" />
          <rect x="4" y="3" width="4" height="1" fill="#7cb359" />
          <rect x="8" y="5" width="1" height="1" fill="#d9ceba" />
          <rect x="5" y="1" width="1" height="1" fill="rgba(255,255,255,0.75)" />
          <rect x="7" y="0" width="1" height="1" fill="rgba(255,255,255,0.6)" />
        </svg>
      ),
    },
    {
      id: "sakura-shrub",
      leftPct: 73,
      label: "Shake sakura blossom bush",
      burstColor: "#ffb8cf",
      burstAltColor: "#ffe4ed",
      animation: "wiggle",
      messageOn: "Petal shower!",
      cheer: true,
      render: () => (
        <svg width="30" height="24" viewBox="0 0 15 12" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="2" y="8" width="11" height="4" fill="#467a4c" />
          <rect x="1" y="9" width="13" height="2" fill="#355f3b" />
          <rect x="3" y="6" width="9" height="3" fill="#609b5e" />
          <rect x="2" y="5" width="4" height="3" fill="#ff9ebc" />
          <rect x="3" y="4" width="3" height="1" fill="#ffc4d6" />
          <rect x="7" y="3" width="5" height="3" fill="#ff9ebc" />
          <rect x="8" y="2" width="3" height="1" fill="#ffe1ec" />
          <rect x="10" y="6" width="3" height="2" fill="#ffb6cd" />
          <rect x="5" y="7" width="2" height="1" fill="#ffd2e1" />
        </svg>
      ),
    },
  ],
  desk: [
    {
      id: "desk-succulent",
      leftPct: 28,
      label: "Tap desk succulent",
      burstColor: "#a4e58c",
      burstAltColor: "#d9f7b5",
      animation: "bounce",
      messageOn: "Little desk sprout!",
      render: () => (
        <svg width="22" height="26" viewBox="0 0 11 13" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="3" y="8" width="5" height="5" fill="#c06c4e" />
          <rect x="2" y="7" width="7" height="2" fill="#d98462" />
          <rect x="4" y="9" width="3" height="1" fill="#e59c7d" />
          <rect x="4" y="4" width="3" height="3" fill="#5da65f" />
          <rect x="2" y="5" width="2" height="2" fill="#468549" />
          <rect x="7" y="5" width="2" height="2" fill="#468549" />
          <rect x="5" y="3" width="1" height="2" fill="#82c979" />
          <rect x="3" y="4" width="1" height="1" fill="#9de08f" />
          <rect x="7" y="4" width="1" height="1" fill="#9de08f" />
        </svg>
      ),
    },
    {
      id: "desk-cocoa",
      leftPct: 62,
      label: "Tap warm cocoa mug",
      burstColor: "#ffe9cf",
      burstAltColor: "#f28aa4",
      animation: "bounce",
      messageOn: "Warm cocoa break!",
      cheer: true,
      render: () => (
        <svg width="24" height="24" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="3" y="5" width="6" height="6" fill="#f7efe3" />
          <rect x="3" y="5" width="6" height="1" fill="#6b412e" />
          <rect x="9" y="6" width="2" height="3" fill="#e5d5bf" />
          <rect x="9" y="7" width="1" height="1" fill="#8d5d43" />
          <rect x="5" y="7" width="2" height="2" fill="#d97288" />
          <rect x="4" y="2" width="1" height="2" fill="rgba(255,255,255,0.72)" />
          <rect x="7" y="1" width="1" height="2" fill="rgba(255,255,255,0.58)" />
        </svg>
      ),
    },
    {
      id: "desk-lamp",
      leftPct: 76,
      label: "Toggle brass study lamp",
      toggleable: true,
      defaultLitAtNight: true,
      burstColor: "#ffe58f",
      burstAltColor: "#fff8db",
      animation: "wiggle",
      messageOn: "Cozy study light!",
      messageOff: "Resting the eyes!",
      render: (lit) => (
        <svg width="26" height="32" viewBox="0 0 13 16" shapeRendering="crispEdges" aria-hidden="true" className="overflow-visible">
          {lit && <polygon points="4,6 0,16 12,16 8,6" fill="rgba(255,226,122,0.22)" />}
          <rect x="4" y="14" width="6" height="2" fill="#a88032" />
          <rect x="7" y="6" width="2" height="8" fill="#c99f44" />
          <rect x="5" y="4" width="4" height="2" fill="#d8b257" />
          <rect x="2" y="4" width="6" height="3" fill="#e3be62" />
          <rect x="3" y="7" width="4" height="1" fill={lit ? "#fff4b0" : "#6c6454"} />
        </svg>
      ),
    },
  ],
  "night-camp": [
    {
      id: "camp-lantern",
      leftPct: 27,
      label: "Toggle tent lantern",
      toggleable: true,
      defaultLitAtNight: true,
      burstColor: "#ffdf7e",
      burstAltColor: "#fff5cf",
      animation: "wiggle",
      messageOn: "Cozy tent light!",
      messageOff: "Stargaze dark mode!",
      render: (lit) => (
        <svg width="22" height="26" viewBox="0 0 11 13" shapeRendering="crispEdges" aria-hidden="true" className="overflow-visible">
          {lit && <circle cx="5.5" cy="7" r="7.5" fill="rgba(255,204,92,0.34)" />}
          <rect x="4" y="1" width="3" height="2" fill="#596270" />
          <rect x="2" y="3" width="7" height="2" fill="#3a404a" />
          <rect x="3" y="5" width="5" height="5" fill={lit ? "#ffde73" : "#566170"} />
          {lit && <rect x="5" y="7" width="1" height="2" fill="#fffef0" />}
          <rect x="2" y="10" width="7" height="2" fill="#3a404a" />
        </svg>
      ),
    },
    {
      id: "camp-fire",
      leftPct: 50,
      label: "Stoke campfire",
      burstColor: "#ff9b42",
      burstAltColor: "#ffe375",
      animation: "bounce",
      messageOn: "Crackling warm!",
      cheer: true,
      render: () => (
        <svg width="30" height="24" viewBox="0 0 15 12" shapeRendering="crispEdges" aria-hidden="true" className="overflow-visible">
          <circle cx="7.5" cy="6.5" r="8" fill="rgba(255,148,56,0.28)" />
          <rect x="2" y="9" width="11" height="2" fill="#5c3c24" />
          <rect x="1" y="9" width="2" height="3" fill="#6f7c87" />
          <rect x="12" y="9" width="2" height="3" fill="#6f7c87" />
          <rect x="4" y="10" width="7" height="2" fill="#54606b" />
          <rect x="5" y="5" width="5" height="4" fill="#ff7426" />
          <rect x="6" y="3" width="3" height="5" fill="#ffb838" />
          <rect x="7" y="5" width="1" height="3" fill="#fff4a8" />
        </svg>
      ),
    },
    {
      id: "camp-stump",
      leftPct: 72,
      label: "Tap camp mug stump",
      burstColor: "#fff2bd",
      burstAltColor: "#b8f2e6",
      animation: "wiggle",
      messageOn: "Stargazing time!",
      render: () => (
        <svg width="26" height="24" viewBox="0 0 13 12" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="2" y="7" width="9" height="5" fill="#6c452d" />
          <rect x="3" y="8" width="2" height="4" fill="#4f311f" />
          <rect x="1" y="6" width="11" height="2" fill="#a87952" />
          <rect x="4" y="3" width="4" height="3" fill="#4e7a99" />
          <rect x="4" y="3" width="4" height="1" fill="#d9ecf7" />
          <rect x="8" y="4" width="1" height="1" fill="#d9ecf7" />
          <rect x="5" y="0" width="1" height="2" fill="rgba(255,255,255,0.68)" />
        </svg>
      ),
    },
  ],
  "snow-cabin": [
    {
      id: "snow-snowman",
      leftPct: 31,
      label: "Tap tiny snowman",
      burstColor: "#eef8ff",
      burstAltColor: "#b9dff8",
      animation: "bounce",
      messageOn: "Frosty friend!",
      cheer: true,
      render: () => (
        <svg width="24" height="30" viewBox="0 0 12 15" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="3" y="9" width="6" height="5" fill="#eef6fc" />
          <rect x="4" y="10" width="4" height="4" fill="#ffffff" />
          <rect x="4" y="4" width="4" height="4" fill="#ffffff" />
          <rect x="3" y="8" width="6" height="1" fill="#d94e4e" />
          <rect x="7" y="9" width="1" height="2" fill="#d94e4e" />
          <rect x="5" y="5" width="1" height="1" fill={OUTLINE} />
          <rect x="7" y="5" width="1" height="1" fill={OUTLINE} />
          <rect x="6" y="6" width="2" height="1" fill="#f08a32" />
          <rect x="3" y="3" width="6" height="1" fill="#3a3d47" />
          <rect x="4" y="1" width="4" height="2" fill="#3a3d47" />
        </svg>
      ),
    },
    {
      id: "snow-mailbox",
      leftPct: 53,
      label: "Toggle cabin mailbox flag",
      toggleable: true,
      defaultLitAtNight: false,
      burstColor: "#fff8db",
      burstAltColor: "#e65c5c",
      animation: "wiggle",
      messageOn: "Study mail arrived!",
      messageOff: "Mailbox tucked!",
      render: (flagUp) => (
        <svg width="24" height="28" viewBox="0 0 12 14" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="5" y="7" width="2" height="7" fill="#6d4b34" />
          <rect x="2" y="3" width="8" height="5" fill="#3f5d7a" />
          <rect x="2" y="2" width="8" height="1" fill="#eef6fc" />
          <rect x="3" y="4" width="5" height="3" fill="#527699" />
          {flagUp ? (
            <>
              <rect x="9" y="1" width="1" height="4" fill="#d94848" />
              <rect x="10" y="1" width="2" height="2" fill="#e85f5f" />
              <rect x="1" y="4" width="2" height="2" fill="#fffaf0" />
            </>
          ) : (
            <rect x="8" y="5" width="3" height="1" fill="#d94848" />
          )}
        </svg>
      ),
    },
    {
      id: "snow-pine",
      leftPct: 73,
      label: "Shake snowy pine sapling",
      burstColor: "#ffffff",
      burstAltColor: "#cce8fa",
      animation: "wiggle",
      messageOn: "Fresh snowfall!",
      render: () => (
        <svg width="26" height="30" viewBox="0 0 13 15" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="5" y="11" width="3" height="4" fill="#68432b" />
          <rect x="2" y="9" width="9" height="3" fill="#2c5942" />
          <rect x="3" y="6" width="7" height="3" fill="#376e52" />
          <rect x="4" y="3" width="5" height="3" fill="#468564" />
          <rect x="5" y="1" width="3" height="2" fill="#ffffff" />
          <rect x="3" y="5" width="3" height="1" fill="#eef7ff" />
          <rect x="8" y="6" width="2" height="1" fill="#eef7ff" />
          <rect x="2" y="8" width="4" height="1" fill="#eef7ff" />
          <rect x="8" y="9" width="3" height="1" fill="#eef7ff" />
        </svg>
      ),
    },
  ],
  boardwalk: [
    {
      id: "boardwalk-lantern",
      leftPct: 30,
      label: "Toggle harbor pier lantern",
      toggleable: true,
      defaultLitAtNight: true,
      burstColor: "#ffe187",
      burstAltColor: "#fff8db",
      animation: "wiggle",
      messageOn: "Harbor lights on!",
      messageOff: "Sunlight mode!",
      render: (lit) => (
        <svg width="22" height="30" viewBox="0 0 11 15" shapeRendering="crispEdges" aria-hidden="true" className="overflow-visible">
          {lit && <circle cx="5.5" cy="4.5" r="7" fill="rgba(255,214,102,0.34)" />}
          <rect x="3" y="7" width="5" height="8" fill="#8f6642" />
          <rect x="3" y="7" width="2" height="8" fill="#b38458" />
          <rect x="3" y="6" width="5" height="1" fill="#63452c" />
          <rect x="4" y="3" width="3" height="3" fill={lit ? "#ffe37a" : "#7892a8"} />
          <rect x="3" y="2" width="5" height="1" fill="#3a4552" />
        </svg>
      ),
    },
    {
      id: "boardwalk-shells",
      leftPct: 53,
      label: "Tap starfish and seashells",
      burstColor: "#ffd1dc",
      burstAltColor: "#fff4b8",
      animation: "bounce",
      messageOn: "Ocean treasure!",
      render: () => (
        <svg width="28" height="18" viewBox="0 0 14 9" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="4" y="3" width="2" height="2" fill="#f07167" />
          <rect x="2" y="5" width="6" height="2" fill="#f28482" />
          <rect x="3" y="7" width="1" height="2" fill="#e05c55" />
          <rect x="6" y="7" width="1" height="2" fill="#e05c55" />
          <rect x="9" y="5" width="4" height="3" fill="#f7e3d4" />
          <rect x="10" y="4" width="2" height="1" fill="#fff5ed" />
          <rect x="10" y="6" width="2" height="2" fill="#e8b8a8" />
        </svg>
      ),
    },
    {
      id: "boardwalk-bell",
      leftPct: 73,
      label: "Ring brass harbor bell",
      burstColor: "#ffe07d",
      burstAltColor: "#a8e6ff",
      animation: "wiggle",
      messageOn: "Sea breeze time!",
      cheer: true,
      render: () => (
        <svg width="24" height="28" viewBox="0 0 12 14" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="2" y="3" width="2" height="11" fill="#6b4b32" />
          <rect x="1" y="2" width="8" height="2" fill="#8d6544" />
          <rect x="6" y="4" width="1" height="1" fill="#3b332e" />
          <rect x="5" y="5" width="3" height="2" fill="#e0b34a" />
          <rect x="4" y="7" width="5" height="2" fill="#f2cc66" />
          <rect x="6" y="9" width="1" height="1" fill="#a87b22" />
        </svg>
      ),
    },
  ],
};

export const CompanionMiddleGroundProps = memo(function CompanionMiddleGroundProps({
  background,
  isNightSky,
  reducedMotion,
  suspended,
  isRunning,
  phase,
  bloomCount = 0,
  compact = false,
  interactive = true,
  avoidCenter = false,
  scale = 1,
  onInteract,
}: {
  background: CompanionBackgroundId;
  isNightSky: boolean;
  reducedMotion: boolean;
  suspended: boolean;
  isRunning: boolean;
  phase: CompanionPhase;
  bloomCount?: number;
  compact?: boolean;
  interactive?: boolean;
  avoidCenter?: boolean;
  scale?: number;
  onInteract?: (ev: PropInteractionEvent) => void;
}) {
  const [litMap, setLitMap] = useState<Record<string, boolean>>({});
  const [bursts, setBursts] = useState<Record<string, number>>({});
  const [animating, setAnimating] = useState<Record<string, boolean>>({});
  const timersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach((id) => window.clearTimeout(id));
    };
  }, []);

  if (compact) return null;

  const props = SCENE_PROPS[background] ?? SCENE_PROPS.meadow;
  const shiftX = getParallaxShiftPx(phase, 7, reducedMotion || compact);
  const propScale = Math.min(1.45, Math.max(0.85, scale * 0.52));
  const animState: "running" | "paused" =
    suspended || reducedMotion ? "paused" : "running";

  const triggerProp = (prop: InteractivePropDef, e: React.MouseEvent) => {
    e.stopPropagation();
    const currentLit = litMap[prop.id] ?? Boolean(prop.defaultLitAtNight && isNightSky);
    const nextLit = prop.toggleable ? !currentLit : true;
    if (prop.toggleable) {
      setLitMap((prev) => ({ ...prev, [prop.id]: nextLit }));
    }

    if (!reducedMotion) {
      setBursts((prev) => ({ ...prev, [prop.id]: (prev[prop.id] ?? 0) + 1 }));
      setAnimating((prev) => ({ ...prev, [prop.id]: true }));
      if (timersRef.current[prop.id]) {
        window.clearTimeout(timersRef.current[prop.id]);
      }
      timersRef.current[prop.id] = window.setTimeout(() => {
        setAnimating((prev) => ({ ...prev, [prop.id]: false }));
      }, 900);
    }

    onInteract?.({
      message: prop.toggleable ? (nextLit ? prop.messageOn : prop.messageOff ?? prop.messageOn) : prop.messageOn,
      cheer: prop.cheer && (!prop.toggleable || nextLit),
    });
  };

  return (
    <div
      className="pointer-events-none absolute inset-0 z-[9] overflow-hidden select-none"
      role={interactive ? "group" : undefined}
      aria-label={interactive ? "Interactive scene decorations" : undefined}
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
            ? "transform 1650ms cubic-bezier(0.32, 0.04, 0.24, 1)"
            : "transform 700ms ease-out",
        }}
      >
        {/* Session milestone blooms tucked cleanly in the middle ground for meadow */}
        {background === "meadow" && bloomCount > 0 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-[6px]">
            {[
              { left: "22%", color: "#f7a8b8", core: "#ffe57f" },
              { left: "46%", color: "#ffd966", core: "#c97b2b" },
              { left: "66%", color: "#fff8e7", core: "#f2c14e" },
              { left: "81%", color: "#9ad1f5", core: "#fff8e7" },
            ]
              .slice(0, Math.min(4, bloomCount))
              .filter((b) => !avoidCenter || (b.left !== "46%" && b.left !== "66%"))
              .map((b, i) => (
                <svg
                  key={i}
                  width="12"
                  height="12"
                  viewBox="0 0 6 6"
                  shapeRendering="crispEdges"
                  className="pug-blade-sway-a absolute bottom-0"
                  style={{
                    left: b.left,
                    transformOrigin: "center bottom",
                    animationDelay: `${-i * 0.7}s`,
                    animationPlayState: animState,
                  }}
                >
                  <rect x="2" y="3" width="2" height="3" fill="#3a7d44" />
                  <rect x="1" y="1" width="4" height="2" fill={b.color} />
                  <rect x="2" y="0" width="2" height="1" fill={b.color} />
                  <rect x="2" y="1" width="2" height="1" fill={b.core} />
                </svg>
              ))}
          </div>
        )}

        {props.map((prop, propIdx) => {
          const lit = litMap[prop.id] ?? Boolean(prop.defaultLitAtNight && isNightSky);
          const burstKey = bursts[prop.id] ?? 0;
          const isAnim = Boolean(animating[prop.id]) && !reducedMotion;
          const animClass = isAnim
            ? prop.animation === "bounce"
              ? "pug-prop-bounce"
              : "pug-prop-wiggle"
            : "";
          const flankPositions = [20, 74, 86] as const;
          const leftPct = avoidCenter
            ? (flankPositions[propIdx] ?? prop.leftPct)
            : prop.leftPct;

          const body = (
            <span
              className="relative inline-flex items-end justify-center"
              style={{
                transformOrigin: "center bottom",
                transform: `scale(${propScale})`,
              }}
            >
              <span
                key={isAnim ? burstKey : "idle"}
                className={`relative inline-flex items-end justify-center ${animClass}`}
                style={{ transformOrigin: "center bottom" }}
              >
                {prop.render(lit)}
                {burstKey > 0 && !reducedMotion && (
                  <span
                    key={burstKey}
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2"
                  >
                    <span
                      className="pug-prop-burst absolute -left-3 h-[4px] w-[4px]"
                      style={{ backgroundColor: prop.burstColor, animationDelay: "0ms" }}
                    />
                    <span
                      className="pug-prop-burst absolute left-0 -top-1 h-[4px] w-[4px]"
                      style={{
                        backgroundColor: prop.burstAltColor ?? prop.burstColor,
                        animationDelay: "60ms",
                      }}
                    />
                    <span
                      className="pug-prop-burst absolute left-2 h-[3px] w-[3px]"
                      style={{ backgroundColor: prop.burstColor, animationDelay: "120ms" }}
                    />
                  </span>
                )}
              </span>
            </span>
          );

          if (!interactive) {
            return (
              <div
                key={prop.id}
                aria-hidden="true"
                className="pointer-events-none absolute bottom-[4px] -translate-x-1/2"
                style={{ left: `${leftPct}%` }}
              >
                {body}
              </div>
            );
          }

          return (
            <button
              key={prop.id}
              type="button"
              aria-label={prop.label}
              aria-pressed={prop.toggleable ? lit : undefined}
              title={prop.label}
              onClick={(e) => triggerProp(prop, e)}
              className="pointer-events-auto absolute bottom-0 flex min-h-[38px] min-w-[38px] -translate-x-1/2 cursor-pointer items-end justify-center pb-[4px] transition-transform duration-150 hover:scale-105 focus-visible:outline-2 active:scale-95"
              style={{ left: `${leftPct}%` }}
            >
              {body}
            </button>
          );
        })}
      </div>
    </div>
  );
});

const MEADOW_GRASS_TUFTS = [
  { left: "2%", h: 24, delay: "0s", cls: "pug-blade-sway-a" },
  { left: "9%", h: 18, delay: "-0.8s", cls: "pug-blade-sway-b" },
  { left: "17%", h: 12, delay: "-1.5s", cls: "pug-blade-sway-a" },
  { left: "39%", h: 9, delay: "-0.4s", cls: "pug-blade-sway-b" },
  { left: "64%", h: 10, delay: "-1.2s", cls: "pug-blade-sway-a" },
  { left: "83%", h: 14, delay: "-0.6s", cls: "pug-blade-sway-b" },
  { left: "91%", h: 22, delay: "-1.9s", cls: "pug-blade-sway-a" },
  { left: "97%", h: 19, delay: "-0.3s", cls: "pug-blade-sway-b" },
] as const;

export const CompanionForegroundLayer = memo(function CompanionForegroundLayer({
  background,
  isNightSky,
  meadowWeather,
  reducedMotion,
  suspended,
  isRunning,
  phase,
  compact = false,
}: {
  background: CompanionBackgroundId;
  isNightSky: boolean;
  meadowWeather: MeadowWeather;
  reducedMotion: boolean;
  suspended: boolean;
  isRunning: boolean;
  phase: CompanionPhase;
  compact?: boolean;
}) {
  const shiftX = getParallaxShiftPx(phase, 12, reducedMotion || compact);
  const animState: "running" | "paused" =
    suspended || reducedMotion ? "paused" : "running";
  const dimFilter =
    isNightSky && background !== "night-camp" && background !== "desk"
      ? "brightness(0.76) saturate(0.86)"
      : meadowWeather === "rain" && background !== "desk"
        ? "brightness(0.84) saturate(0.85)"
        : undefined;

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
            ? "transform 1650ms cubic-bezier(0.32, 0.04, 0.24, 1)"
            : "transform 700ms ease-out",
          filter: dimFilter,
        }}
      >
        {/* MEADOW FOREGROUND: swaying tall grass, wildflowers, mossy pebbles & clover leaves */}
        {background === "meadow" && (
          <>
            {MEADOW_GRASS_TUFTS.map((tuft, i) => (
              <svg
                key={i}
                width={tuft.h >= 18 ? 22 : 16}
                height={tuft.h}
                viewBox="0 0 11 12"
                preserveAspectRatio="none"
                shapeRendering="crispEdges"
                className={`absolute bottom-0 ${tuft.cls}`}
                style={{
                  left: tuft.left,
                  transformOrigin: "center bottom",
                  animationDelay: tuft.delay,
                  animationPlayState: animState,
                }}
              >
                <rect x="1" y="5" width="1" height="7" fill="#214d2e" />
                <rect x="3" y="2" width="1" height="10" fill="#3a7d44" />
                <rect x="5" y="4" width="1" height="8" fill="#5ca85a" />
                <rect x="7" y="1" width="1" height="11" fill="#77c66e" />
                <rect x="9" y="6" width="1" height="6" fill="#2f6638" />
                {tuft.h >= 18 && (
                  <>
                    <rect x="2" y="4" width="2" height="2" fill={i % 2 === 0 ? "#fff8e7" : "#f7a8b8"} />
                    <rect x="3" y="5" width="1" height="1" fill="#f2c14e" />
                  </>
                )}
              </svg>
            ))}
            <svg
              width="100%"
              height="10"
              viewBox="0 0 240 10"
              preserveAspectRatio="none"
              shapeRendering="crispEdges"
              className="absolute inset-x-0 bottom-0"
            >
              <rect x="8" y="6" width="6" height="4" fill="#596668" />
              <rect x="9" y="5" width="4" height="1" fill="#7f8f91" />
              <rect x="58" y="7" width="4" height="3" fill="#637073" />
              <rect x="118" y="7" width="5" height="3" fill="#596668" />
              <rect x="119" y="6" width="3" height="1" fill="#829294" />
              <rect x="182" y="7" width="3" height="3" fill="#4f5b5e" />
              <rect x="220" y="6" width="7" height="4" fill="#596668" />
              <rect x="222" y="5" width="3" height="1" fill="#859699" />
              <rect x="44" y="8" width="2" height="2" fill="#f2c14e" />
              <rect x="148" y="8" width="2" height="2" fill="#fff8e7" />
              <rect x="196" y="8" width="2" height="2" fill="#f7a8b8" />
            </svg>
          </>
        )}

        {/* SAKURA FOREGROUND: overhanging blossom sprigs, fallen petal drifts & river pebbles */}
        {background === "sakura" && (
          <>
            {!compact && (
              <>
                <svg
                  width="54"
                  height="28"
                  viewBox="0 0 27 14"
                  shapeRendering="crispEdges"
                  className="pug-fg-branch-sway absolute top-0 left-0"
                  style={{ transformOrigin: "left top", animationPlayState: animState }}
                >
                  <rect x="0" y="1" width="14" height="2" fill="#5a3629" />
                  <rect x="10" y="2" width="10" height="1" fill="#6e4434" />
                  <rect x="2" y="0" width="8" height="4" fill="#ff9ebc" />
                  <rect x="6" y="3" width="9" height="4" fill="#ffb8cf" />
                  <rect x="14" y="1" width="7" height="4" fill="#ffd1e0" />
                  <rect x="19" y="4" width="5" height="3" fill="#ff9ebc" />
                  <rect x="11" y="6" width="3" height="2" fill="#ffe8f0" />
                </svg>
                <div
                  className="pug-fg-branch-sway absolute top-0 right-0"
                  style={{
                    transformOrigin: "right top",
                    animationDelay: "-2.1s",
                    animationPlayState: animState,
                  }}
                >
                  <svg
                    width="54"
                    height="28"
                    viewBox="0 0 27 14"
                    shapeRendering="crispEdges"
                    className="-scale-x-100 block"
                    style={{ transformOrigin: "center" }}
                  >
                    <rect x="0" y="1" width="14" height="2" fill="#5a3629" />
                    <rect x="10" y="2" width="10" height="1" fill="#6e4434" />
                    <rect x="2" y="0" width="8" height="4" fill="#ff9ebc" />
                    <rect x="6" y="3" width="9" height="4" fill="#ffb8cf" />
                    <rect x="14" y="1" width="7" height="4" fill="#ffd1e0" />
                    <rect x="19" y="4" width="5" height="3" fill="#ff9ebc" />
                  </svg>
                </div>
              </>
            )}
            <svg
              width="100%"
              height="16"
              viewBox="0 0 240 16"
              preserveAspectRatio="none"
              shapeRendering="crispEdges"
              className="absolute inset-x-0 bottom-0"
            >
              <rect x="4" y="11" width="8" height="5" fill="#6b747a" />
              <rect x="6" y="10" width="4" height="1" fill="#929ca3" />
              <rect x="15" y="13" width="3" height="2" fill="#ffb8cf" />
              <rect x="26" y="14" width="4" height="2" fill="#ffd6e3" />
              <rect x="42" y="13" width="3" height="2" fill="#ff9ebc" />
              <rect x="88" y="14" width="4" height="2" fill="#ffd6e3" />
              <rect x="116" y="13" width="5" height="3" fill="#778087" />
              <rect x="152" y="14" width="3" height="2" fill="#ffb8cf" />
              <rect x="198" y="13" width="4" height="2" fill="#ffd6e3" />
              <rect x="220" y="10" width="10" height="6" fill="#6b747a" />
              <rect x="222" y="9" width="6" height="1" fill="#99a3aa" />
              <rect x="2" y="7" width="1" height="9" fill="#3a6b42" />
              <rect x="12" y="9" width="1" height="7" fill="#4f8f53" />
              <rect x="233" y="6" width="1" height="10" fill="#3a6b42" />
              <rect x="236" y="8" width="1" height="8" fill="#5ca85a" />
            </svg>
          </>
        )}

        {/* DESK FOREGROUND: warm oak front desk rim + tiny stationery corners */}
        {background === "desk" && (
          <svg
            width="100%"
            height="12"
            viewBox="0 0 240 12"
            preserveAspectRatio="none"
            shapeRendering="crispEdges"
            className="absolute inset-x-0 bottom-0"
          >
            <rect x="0" y="8" width="240" height="4" fill="#3b2318" />
            <rect x="0" y="8" width="240" height="1" fill="#6d432f" />
            <rect x="10" y="5" width="14" height="3" fill="#f5e393" />
            <rect x="10" y="5" width="14" height="1" fill="#fff3bd" />
            <rect x="210" y="6" width="16" height="2" fill="#d9b25f" />
            <rect x="226" y="6" width="4" height="2" fill="#e8c8a0" />
            <rect x="230" y="7" width="2" height="1" fill="#2b211f" />
            <rect x="34" y="6" width="5" height="2" fill="#d9a84e" />
          </svg>
        )}

        {/* NIGHT CAMP FOREGROUND: dark ferns with warm firelight rim, stones & glowing mushrooms */}
        {background === "night-camp" && (
          <>
            <svg
              width="100%"
              height="20"
              viewBox="0 0 240 20"
              preserveAspectRatio="none"
              shapeRendering="crispEdges"
              className="absolute inset-x-0 bottom-0"
            >
              <rect x="4" y="9" width="2" height="11" fill="#101b24" />
              <rect x="8" y="6" width="2" height="14" fill="#182a33" />
              <rect x="13" y="10" width="2" height="10" fill="#203940" />
              <rect x="17" y="14" width="8" height="6" fill="#26313a" />
              <rect x="18" y="13" width="6" height="1" fill="#5c493d" />
              <rect x="28" y="15" width="3" height="5" fill="#1a2c33" />
              <rect x="36" y="16" width="2" height="4" fill="#70b39e" />
              <rect x="35" y="15" width="4" height="1" fill="#9bf2d6" />
              <rect x="196" y="15" width="2" height="5" fill="#70b39e" />
              <rect x="195" y="14" width="4" height="1" fill="#9bf2d6" />
              <rect x="210" y="13" width="9" height="7" fill="#26313a" />
              <rect x="212" y="12" width="5" height="1" fill="#634b3c" />
              <rect x="224" y="8" width="2" height="12" fill="#182a33" />
              <rect x="229" y="5" width="2" height="15" fill="#101b24" />
              <rect x="234" y="10" width="2" height="10" fill="#203940" />
            </svg>
            {!compact && !reducedMotion && (
              <>
                <span
                  className="pug-firefly-drift absolute bottom-[18px] left-[24%] h-[4px] w-[4px]"
                  style={{
                    backgroundColor: "#fff099",
                    boxShadow: "0 0 6px #ffd452",
                    animationPlayState: animState,
                  }}
                />
                <span
                  className="pug-firefly-drift absolute bottom-[24px] right-[26%] h-[3px] w-[3px]"
                  style={{
                    backgroundColor: "#fff099",
                    boxShadow: "0 0 5px #ffd452",
                    animationDelay: "-2.2s",
                    animationPlayState: animState,
                  }}
                />
              </>
            )}
          </>
        )}

        {/* SNOW CABIN FOREGROUND: crisp snowdrifts, holly pine sprigs & icy pebbles */}
        {background === "snow-cabin" && (
          <>
            <svg
              width="100%"
              height="18"
              viewBox="0 0 240 18"
              preserveAspectRatio="none"
              shapeRendering="crispEdges"
              className="absolute inset-x-0 bottom-0"
            >
              <rect x="0" y="10" width="28" height="8" fill="#d9ecfa" />
              <rect x="0" y="9" width="22" height="3" fill="#ffffff" />
              <rect x="28" y="13" width="14" height="5" fill="#e8f4fc" />
              <rect x="14" y="14" width="6" height="4" fill="#7d90a3" />
              <rect x="116" y="15" width="10" height="3" fill="#eef7ff" />
              <rect x="196" y="13" width="18" height="5" fill="#e8f4fc" />
              <rect x="212" y="10" width="28" height="8" fill="#d9ecfa" />
              <rect x="218" y="8" width="22" height="4" fill="#ffffff" />
              <rect x="224" y="14" width="5" height="4" fill="#7d90a3" />
              <rect x="5" y="11" width="2" height="2" fill="#d94848" />
              <rect x="228" y="11" width="2" height="2" fill="#d94848" />
            </svg>
            {!compact && (
              <svg
                width="48"
                height="22"
                viewBox="0 0 24 11"
                shapeRendering="crispEdges"
                className="pug-fg-branch-sway absolute top-0 left-0"
                style={{ transformOrigin: "left top", animationPlayState: animState }}
              >
                <rect x="0" y="0" width="16" height="4" fill="#2c5942" />
                <rect x="2" y="0" width="12" height="2" fill="#ffffff" />
                <rect x="8" y="4" width="10" height="3" fill="#376e52" />
                <rect x="11" y="4" width="6" height="1" fill="#eef7ff" />
                <rect x="6" y="3" width="2" height="2" fill="#d94848" />
              </svg>
            )}
          </>
        )}

        {/* BOARDWALK FOREGROUND: timber deck rim, seashells, pebbles & coastal sea-oats */}
        {background === "boardwalk" && (
          <svg
            width="100%"
            height="18"
            viewBox="0 0 240 18"
            preserveAspectRatio="none"
            shapeRendering="crispEdges"
            className="absolute inset-x-0 bottom-0"
          >
            <rect x="0" y="14" width="240" height="4" fill="#4f3522" />
            <rect x="0" y="14" width="240" height="1" fill="#8f6642" />
            <rect x="4" y="6" width="1" height="12" fill="#b8a863" />
            <rect x="8" y="8" width="1" height="10" fill="#8b9c56" />
            <rect x="14" y="11" width="5" height="3" fill="#f7e3d4" />
            <rect x="16" y="10" width="2" height="1" fill="#fff5ed" />
            <rect x="86" y="12" width="4" height="2" fill="#f28482" />
            <rect x="164" y="12" width="5" height="2" fill="#8c8882" />
            <rect x="220" y="11" width="4" height="3" fill="#f7e3d4" />
            <rect x="229" y="5" width="1" height="13" fill="#b8a863" />
            <rect x="234" y="9" width="1" height="9" fill="#8b9c56" />
          </svg>
        )}
      </div>
    </div>
  );
});
