"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ThemeId } from "@/types/notes";
import type { AmbientSoundId } from "@/lib/useFocusTimer";
import {
  COMPANION_CHANGED_EVENT,
  DEFAULT_COMPANION_PROFILE,
  getAnimalLabel,
  loadCompanionProfile,
  type CompanionAnimalId,
  type CompanionBackgroundId,
  type CompanionHatId,
  type CompanionProfileState,
} from "@/lib/companion";
import {
  CompanionSceneBackdrop,
  CompanionSprite,
  getPetSpeechAnchor,
  type CompanionBehavior,
  type MeadowMood,
  type MeadowWeather,
  type PugMoodState,
  type StrideIndex,
} from "@/components/CompanionArt";
import {
  CompanionForegroundLayer,
  CompanionMiddleGroundProps,
  type PropInteractionEvent,
} from "@/components/CompanionSceneLayers";

type PugPhase = "init" | "run-right" | "rest-right" | "run-left" | "rest-left";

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

const PET_MESSAGES_BY_ANIMAL: Record<CompanionAnimalId, readonly string[]> = {
  pug: ["Pets! Thank you!", "Happy tail wags!", "Best study buddy!", "Play-bow time!"],
  cat: ["Soft purrs!", "Headbonk! Thanks!", "Cozy loaf mode!", "Slow blink love!"],
  corgi: ["Sploot mode!", "Happy butt wiggles!", "Big ear perks!", "Best study buddy!"],
  bunny: ["Happy binky hop!", "Soft nose twitch!", "Cozy loaf mode!", "Pets! Thank you!"],
  "red-panda": ["Fluffy tail wags!", "Stand tall cheer!", "Cozy tail hug!", "Best study buddy!"],
};

const BEHAVIOR_SEQUENCE_BY_ANIMAL: Record<
  CompanionAnimalId,
  readonly { behavior: CompanionBehavior; durationMs: number }[]
> = {
  pug: [
    { behavior: "idle", durationMs: 2200 },
    { behavior: "behavior-b", durationMs: 2800 }, // Sniff ground
    { behavior: "idle", durationMs: 1600 },
    { behavior: "behavior-a", durationMs: 2400 }, // Curious head-tilt
    { behavior: "blink", durationMs: 700 },
    { behavior: "behavior-c", durationMs: 2200 }, // Play-bow
  ],
  cat: [
    { behavior: "idle", durationMs: 2200 },
    { behavior: "behavior-a", durationMs: 2600 }, // Paw-lick face groom
    { behavior: "idle", durationMs: 1500 },
    { behavior: "behavior-b", durationMs: 2400 }, // Big yoga stretch
    { behavior: "behavior-c", durationMs: 4200 }, // Cozy bread-loaf
    { behavior: "blink", durationMs: 800 },
  ],
  corgi: [
    { behavior: "idle", durationMs: 2000 },
    { behavior: "behavior-b", durationMs: 2600 }, // Ear-radar swivel
    { behavior: "behavior-a", durationMs: 3800 }, // Full corgi sploot
    { behavior: "idle", durationMs: 1400 },
    { behavior: "behavior-c", durationMs: 1800 }, // Happy hop-bark
    { behavior: "blink", durationMs: 650 },
  ],
  bunny: [
    { behavior: "idle", durationMs: 2000 },
    { behavior: "behavior-a", durationMs: 2600 }, // Periscope stand-up
    { behavior: "behavior-b", durationMs: 2400 }, // Face & ear wash
    { behavior: "idle", durationMs: 1600 },
    { behavior: "behavior-c", durationMs: 1500 }, // Joyful binky hop
    { behavior: "blink", durationMs: 650 },
  ],
  "red-panda": [
    { behavior: "idle", durationMs: 2100 },
    { behavior: "behavior-a", durationMs: 2500 }, // Bipedal paws-up stand
    { behavior: "idle", durationMs: 1500 },
    { behavior: "behavior-b", durationMs: 3400 }, // Bushy tail hug
    { behavior: "behavior-c", durationMs: 2200 }, // Curious forward paw-pat
    { behavior: "blink", durationMs: 700 },
  ],
};


const OUTLINE = "#241416";
const TONGUE = "#e67e90";

function themeToMood(theme?: ThemeId): MeadowMood {
  switch (theme) {
    case "sepia": return "sunset";
    case "slate": return "twilight";
    case "dark": return "night";
    default: return "day";
  }
}

const STRIDE_WRAPPERS: Record<StrideIndex, string> = {
  0: "rotate(-2.5deg) scaleX(1.04) scaleY(0.97)",
  1: "rotate(2.5deg) scaleX(0.98) scaleY(1.03)",
  2: "rotate(1deg) scaleX(0.95) scaleY(1.02)",
  3: "rotate(-1deg) scaleX(1.05) scaleY(0.94)",
};

function PixelSpeechBubble({
  message,
  headWorldX,
  headTopFromBottomPx,
  trackWidth,
  trackHeight,
  isRunning,
  clipToTrack,
  large = false,
}: {
  message: string;
  headWorldX: number;
  headTopFromBottomPx: number;
  trackWidth: number;
  trackHeight: number;
  isRunning: boolean;
  clipToTrack: boolean;
  large?: boolean;
}) {
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({
    w: large ? 132 : 112,
    h: large ? 32 : 28,
  });

  useLayoutEffect(() => {
    const el = bubbleRef.current;
    if (!el) return;
    // Measure layout dimensions so .pug-bubble-pop's initial scale(0.86) never shrinks clamping bounds.
    const nextW = el.offsetWidth;
    const nextH = el.offsetHeight;
    if (nextW > 0 && nextH > 0) {
      setSize((prev) =>
        Math.abs(prev.w - nextW) <= 1 && Math.abs(prev.h - nextH) <= 1
          ? prev
          : { w: nextW, h: nextH }
      );
    }
  }, [message, large]);

  const edgePad = 6;
  const maxLeft = Math.max(edgePad, trackWidth - size.w - edgePad);
  const bubbleLeftPx = Math.max(
    edgePad,
    Math.min(maxLeft, Math.round(headWorldX - size.w / 2))
  );
  const tailLeftPx = Math.max(
    10,
    Math.min(Math.max(10, size.w - 20), Math.round(headWorldX - bubbleLeftPx - 5))
  );
  const targetBottom = headTopFromBottomPx + (large ? 8 : 6);
  const maxBottom = clipToTrack
    ? Math.max(24, trackHeight - size.h - 6)
    : Math.max(24, trackHeight - 8);
  const bottomPx = Math.min(Math.max(24, targetBottom), maxBottom);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute bottom-0 left-0 z-20 will-change-transform"
      style={{
        transform: `translate3d(${bubbleLeftPx}px, ${-bottomPx}px, 0)`,
        transition: isRunning
          ? `transform ${RUN_DURATION_MS}ms cubic-bezier(0.32, 0.04, 0.24, 1)`
          : "transform 240ms ease-out",
      }}
    >
      <div
        ref={bubbleRef}
        key={message}
        className={`pug-pixel-bubble pug-bubble-pop relative flex max-w-[260px] items-center gap-1.5 ${
          large ? "px-3 py-1.5" : "px-2.5 py-1.5"
        }`}
        style={{
          transformOrigin: `${tailLeftPx + 5}px bottom`,
        }}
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
          <rect x="3" y="1" width="1" height="2" fill={OUTLINE} />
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
          style={{ left: `${tailLeftPx}px` }}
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
    </div>
  );
}


export function SidebarPugRunner({
  externalCheer,
  theme = "light",
  focusPhase = "focus",
  focusRunning = false,
  completedSessions = 0,
  ambientSound = "off",
  variant = "sidebar",
  paused = false,
  animalOverride,
  hatOverride,
  backgroundOverride,
}: {
  externalCheer?: { id: number; message: string } | null;
  theme?: ThemeId;
  focusPhase?: "focus" | "break";
  focusRunning?: boolean;
  completedSessions?: number;
  ambientSound?: AmbientSoundId;
  variant?: "sidebar" | "banner";
  paused?: boolean;
  animalOverride?: CompanionAnimalId;
  hatOverride?: CompanionHatId;
  backgroundOverride?: CompanionBackgroundId;
} = {}) {
  const [companionProfile, setCompanionProfile] = useState<CompanionProfileState>(
    DEFAULT_COMPANION_PROFILE
  );

  useEffect(() => {
    const sync = () => setCompanionProfile(loadCompanionProfile());
    const timer = window.setTimeout(sync, 0);
    window.addEventListener(COMPANION_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(COMPANION_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const activeAnimal = animalOverride ?? companionProfile.equippedAnimal;
  const activeHat = hatOverride ?? companionProfile.equippedHat;
  const activeBackground = backgroundOverride ?? companionProfile.equippedBackground;
  const activeAnimalName = getAnimalLabel(activeAnimal);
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
  const [behaviorStep, setBehaviorStep] = useState(0);
  const [behaviorFrame, setBehaviorFrame] = useState(0);
  const [wanderOffset, setWanderOffset] = useState(0);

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
  const pugHeightPx = Math.round(46 * pugScale);
  const heartScale = Math.min(1.6, Math.max(1, pugScale * 0.55));
  const maxX = Math.max(TRACK_PADDING_X, trackSize.w - pugWidthPx - TRACK_PADDING_X);

  const posX =
    reducedMotion || phase === "init" || phase === "run-left" || phase === "rest-left"
      ? TRACK_PADDING_X + (isRunning || reducedMotion ? 0 : wanderOffset)
      : maxX - (isRunning || reducedMotion ? 0 : wanderOffset);

  // Sit facing inward toward the track; run facing direction of travel
  const facingLeft =
    !reducedMotion && (phase === "run-left" || phase === "rest-right");

  const pose = isRunning ? "run" : "sit";
  const frameTag = isRunning ? `run-${stride}` : `sit-${idleTick % 24}`;
  const dynamicWrapperTransform = isRunning ? STRIDE_WRAPPERS[stride] : undefined;
  const showSitSettle = !isRunning && phase !== "init" && !reducedMotion;
  const showBubble = Boolean(bubbleMessage) && (bubbleAutoVisible || hovered);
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

  const activeSequence = BEHAVIOR_SEQUENCE_BY_ANIMAL[activeAnimal];
  const currentEpisode = activeSequence[behaviorStep % activeSequence.length];
  const activeBehavior: CompanionBehavior =
    isRunning
      ? "run"
      : pugMood === "cheering"
        ? "cheer"
        : pugMood === "napping"
          ? "nap"
          : reducedMotion || pugMood === "studying"
            ? "idle"
            : currentEpisode.behavior;

  const speechAnchor = getPetSpeechAnchor({
    animal: activeAnimal,
    hat: activeHat,
    pose: isRunning ? "run" : "sit",
    mood: pugMood,
    // Keep anchor stable during sprints so the 1650ms transform transition does not restart every 85ms.
    stride: isRunning ? 0 : stride,
    idleTick,
    behavior: activeBehavior,
    behaviorFrame,
    reducedMotion,
    hovered,
  });
  const spriteSide = Math.min(pugWidthPx, pugHeightPx);
  const spriteOffsetX = (pugWidthPx - spriteSide) / 2;
  const headXRatio = facingLeft
    ? 1 - speechAnchor.headCenterXRatio
    : speechAnchor.headCenterXRatio;
  const snoutNudge = (facingLeft ? -0.04 : 0.04) * spriteSide;
  const headWorldX = posX + spriteOffsetX + headXRatio * spriteSide + snoutNudge;
  const headTopFromBottomPx = Math.round(speechAnchor.headTopFromBottomRatio * spriteSide);

  // Autonomous lifelike behavior episodes & gentle curiosity micro-wander during rest phases
  useEffect(() => {
    if (reducedMotion || isSuspended || isRunning || pugMood !== "idle") {
      return;
    }
    const seq = BEHAVIOR_SEQUENCE_BY_ANIMAL[activeAnimal];
    const ep = seq[behaviorStep % seq.length];
    const timer = window.setTimeout(() => {
      setBehaviorStep((prev) => (prev + 1) % seq.length);
      if (ep.behavior === "behavior-b") {
        setWanderOffset((prev) => (prev > 8 ? 0 : Math.min(18, Math.round(12 * pugScale))));
      }
    }, ep.durationMs);
    return () => window.clearTimeout(timer);
  }, [activeAnimal, behaviorStep, isRunning, isSuspended, pugMood, pugScale, reducedMotion]);

  useEffect(() => {
    if (reducedMotion || isSuspended || isRunning) return;
    const frameTimer = window.setInterval(() => {
      setBehaviorFrame((prev) => (prev + 1) % 2);
    }, 320);
    return () => window.clearInterval(frameTimer);
  }, [isRunning, isSuspended, reducedMotion]);

  useEffect(() => {
    if (!isRunning) return;
    const t = window.setTimeout(() => setWanderOffset(0), 0);
    return () => window.clearTimeout(t);
  }, [isRunning]);

  const handlePropInteract = useCallback((ev: PropInteractionEvent) => {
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
  }, [isRunning, reducedMotion]);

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
      {/* Layer 3 - Background: slowest parallax panoramic scenery */}
      <CompanionSceneBackdrop
        background={activeBackground}
        meadowMood={meadowMood}
        meadowWeather={meadowWeather}
        isNightSky={isNightSky}
        reducedMotion={reducedMotion}
        suspended={isSuspended}
        isRunning={isRunning}
        phase={phase}
        bloomCount={bloomCount}
      />

      {/* Layer 2a - Middle ground: interactive cozy props and decorations */}
      <CompanionMiddleGroundProps
        background={activeBackground}
        isNightSky={isNightSky}
        reducedMotion={reducedMotion}
        suspended={isSuspended}
        isRunning={isRunning}
        phase={phase}
        bloomCount={bloomCount}
        interactive={true}
        scale={pugScale}
        onInteract={handlePropInteract}
      />

      <span className="sr-only" role="status" aria-live="polite">
        {showBubble && bubbleMessage ? bubbleMessage : ""}
      </span>

      {showBubble && bubbleMessage && (
        <PixelSpeechBubble
          message={bubbleMessage}
          headWorldX={headWorldX}
          headTopFromBottomPx={headTopFromBottomPx}
          trackWidth={trackSize.w}
          trackHeight={trackSize.h}
          isRunning={isRunning}
          clipToTrack={variant === "banner"}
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

          const msgs = PET_MESSAGES_BY_ANIMAL[activeAnimal];
          const pool = msgs.filter((m) => m !== bubbleMessage);
          const msg = pool[Math.floor(Math.random() * pool.length)] ?? msgs[0];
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
        aria-label={`Cute pixel ${activeAnimalName.toLowerCase()} companion (tap to pet, double-tap to sprint)`}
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
          className="relative block"
          style={{
            transform: facingLeft ? "scaleX(-1)" : "scaleX(1)",
          }}
        >
          <span
            className={`relative block ${
              !reducedMotion && pugMood === "cheering"
                ? petted
                  ? "pug-pet-hop"
                  : "pug-cheer-hop"
                : ""
            }`}
          >
            <span
              key={showSitSettle ? phase : "motion"}
              className={showSitSettle ? "pug-sit-settle block" : "block"}
              style={{
                transformOrigin: "center bottom",
                transform: dynamicWrapperTransform,
              }}
            >
              <CompanionSprite
                animal={activeAnimal}
                hat={activeHat}
                pose={isRunning ? "run" : "sit"}
                idleTick={idleTick}
                stride={stride}
                hovered={hovered}
                reducedMotion={reducedMotion}
                mood={pugMood}
                behavior={activeBehavior}
                behaviorFrame={behaviorFrame}
                width={pugWidthPx}
                height={pugHeightPx}
              />
            </span>
          </span>
        </span>
        {pugMood === "napping" && !reducedMotion && (
          <span
            aria-hidden="true"
            className="pug-zzz-float pointer-events-none absolute -translate-x-1/2 font-mono text-[9.5px] font-bold text-[#f7f1e5] drop-shadow-[0_1px_0_rgba(36,20,22,0.9)] select-none"
            style={{
              left: `${Math.round(headWorldX - posX)}px`,
              bottom: `${headTopFromBottomPx + 4}px`,
            }}
          >
            zZz
          </span>
        )}
        {pugMood === "cheering" && !reducedMotion && (
          <span
            aria-hidden="true"
            className="pug-heart-rise pointer-events-none absolute left-1/2 select-none"
            style={{ bottom: `${headTopFromBottomPx + 6}px` }}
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

      {/* Layer 1 - Foreground: fastest parallax tall grass, rocks, leaves, and corner sprigs */}
      <CompanionForegroundLayer
        background={activeBackground}
        isNightSky={isNightSky}
        meadowWeather={meadowWeather}
        reducedMotion={reducedMotion}
        suspended={isSuspended}
        isRunning={isRunning}
        phase={phase}
      />
    </div>
  );
}
