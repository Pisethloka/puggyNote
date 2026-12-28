"use client";

import { useEffect, useRef, useState } from "react";
import type { ThemeId } from "@/types/notes";
import {
  formatBytes,
  parseReleaseNotesLines,
  type DesktopUpdaterStatus,
} from "@/lib/app-updater";
import { CloseGlyph, DownloadGlyph, ExternalLinkGlyph } from "@/components/icons/UiGlyphs";
import { spawnClickRipple } from "@/lib/motion";

type ScenePalette = {
  skyTop: string;
  skyBottom: string;
  cloud: string;
  cloudShade: string;
  hillFar: string;
  hillNear: string;
  horizon: string;
  ground: string;
  pebble: string;
  wood: string;
  woodDark: string;
  boxBody: string;
  boxTrim: string;
  flag: string;
  stars: boolean;
  starColor: string;
  glow: string | null;
  flowerA: string;
  flowerB: string;
  stem: string;
  shadow: string;
  dustLight: string;
  dustMid: string;
};

function getScenePalette(theme: ThemeId): ScenePalette {
  switch (theme) {
    case "sepia":
      return {
        skyTop: "#f3e4cf",
        skyBottom: "#faf2e5",
        cloud: "#fffaf0",
        cloudShade: "#e8dac2",
        hillFar: "#bdd0a1",
        hillNear: "#9db47d",
        horizon: "#54493b",
        ground: "#f7f1e3",
        pebble: "#dfd3bb",
        wood: "#8b5e3c",
        woodDark: "#5f3d25",
        boxBody: "#efe4cf",
        boxTrim: "#7d3947",
        flag: "#a83e52",
        stars: false,
        starColor: "#fffaf0",
        glow: null,
        flowerA: "#fff8e8",
        flowerB: "#df7e8c",
        stem: "#65834a",
        shadow: "rgba(62, 46, 31, 0.2)",
        dustLight: "#e3d6b8",
        dustMid: "#b5a078",
      };
    case "slate":
      return {
        skyTop: "#172132",
        skyBottom: "#223047",
        cloud: "#31425c",
        cloudShade: "#243248",
        hillFar: "#24384c",
        hillNear: "#1e3040",
        horizon: "#465a73",
        ground: "#1d2735",
        pebble: "#2c3a4f",
        wood: "#6d5041",
        woodDark: "#463128",
        boxBody: "#2d3a4e",
        boxTrim: "#e29aa8",
        flag: "#e29aa8",
        stars: true,
        starColor: "#e8eef7",
        glow: "#f4be5e",
        flowerA: "#dce5f2",
        flowerB: "#e29aa8",
        stem: "#4f7a68",
        shadow: "rgba(6, 10, 18, 0.45)",
        dustLight: "#536b87",
        dustMid: "#394d66",
      };
    case "dark":
      return {
        skyTop: "#19171e",
        skyBottom: "#25212b",
        cloud: "#342e3c",
        cloudShade: "#27222e",
        hillFar: "#26332c",
        hillNear: "#1f2a24",
        horizon: "#4c4352",
        ground: "#201e24",
        pebble: "#312d37",
        wood: "#6e4e3c",
        woodDark: "#452f24",
        boxBody: "#302b36",
        boxTrim: "#d48a98",
        flag: "#d97a8c",
        stars: true,
        starColor: "#f0e6d2",
        glow: "#f4be5e",
        flowerA: "#ece2d0",
        flowerB: "#d97a8c",
        stem: "#4f7d5b",
        shadow: "rgba(0, 0, 0, 0.5)",
        dustLight: "#5c5363",
        dustMid: "#3f3846",
      };
    default:
      return {
        skyTop: "#d8eef9",
        skyBottom: "#eef6fa",
        cloud: "#ffffff",
        cloudShade: "#e4eff5",
        hillFar: "#c3deb4",
        hillNear: "#9bc487",
        horizon: "#47525c",
        ground: "#faf8f4",
        pebble: "#ded8cd",
        wood: "#8b5e3c",
        woodDark: "#5f3d25",
        boxBody: "#f4efe6",
        boxTrim: "#833f4d",
        flag: "#b04a5a",
        stars: false,
        starColor: "#ffffff",
        glow: null,
        flowerA: "#ffffff",
        flowerB: "#e67e90",
        stem: "#5b9256",
        shadow: "rgba(36, 20, 22, 0.16)",
        dustLight: "#d9d2c5",
        dustMid: "#b8ae9e",
      };
  }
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
const BANDANA_MAIN = "#b04a5a";
const BANDANA_SHADOW = "#7d313d";
const PARCEL_BODY = "#f5efe6";
const PARCEL_SHADE = "#dfd5c5";
const PARCEL_RIBBON = "#b04a5a";
const PARCEL_BOW = "#d96b7f";

function DeliveryPugSprite({
  stride,
  dustLight,
  dustMid,
}: {
  stride: 0 | 1 | 2 | 3;
  dustLight: string;
  dustMid: string;
}) {
  const hopY = stride === 1 ? -2 : stride === 2 ? -1 : 0;
  const earX = stride === 0 || stride === 1 ? -1 : 0;
  const earY = stride === 1 ? -1 : stride === 3 ? 1 : 0;
  const tailY = stride === 1 ? -1 : stride === 3 ? 1 : 0;
  const tongueOut = stride !== 2;

  const legRects =
    stride === 0
      ? [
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
            { x: 4, y: 12, w: 2, h: 2, fill: OUTLINE },
            { x: 4, y: 12, w: 1, h: 1, fill: SHADE },
            { x: 6, y: 13, w: 2, h: 2, fill: OUTLINE },
            { x: 13, y: 13, w: 2, h: 2, fill: OUTLINE },
            { x: 15, y: 12, w: 2, h: 2, fill: OUTLINE },
            { x: 15, y: 12, w: 1, h: 1, fill: FAWN },
          ]
        : stride === 2
          ? [
              { x: 7, y: 12, w: 2, h: 3, fill: OUTLINE },
              { x: 7, y: 12, w: 1, h: 2, fill: SHADE },
              { x: 9, y: 13, w: 2, h: 3, fill: OUTLINE },
              { x: 9, y: 12, w: 1, h: 2, fill: FAWN },
              { x: 11, y: 13, w: 2, h: 3, fill: OUTLINE },
              { x: 12, y: 12, w: 1, h: 2, fill: FAWN_HI },
              { x: 13, y: 12, w: 2, h: 2, fill: OUTLINE },
            ]
          : [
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
      width="74"
      height="58"
      viewBox="0 0 22 17"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="block select-none"
    >
      {/* Trailing pixel dust puffs synced to paw contact */}
      {stride === 0 && (
        <>
          <rect x="0" y="15" width="2" height="1" fill={dustLight} fillOpacity="0.8" />
          <rect x="2" y="14" width="1" height="1" fill={dustMid} fillOpacity="0.6" />
        </>
      )}
      {stride === 1 && (
        <>
          <rect x="0" y="14" width="1" height="1" fill={dustMid} fillOpacity="0.55" />
          <rect x="2" y="15" width="1" height="1" fill={dustLight} fillOpacity="0.5" />
        </>
      )}
      {stride === 2 && (
        <rect x="1" y="15" width="1" height="1" fill={dustMid} fillOpacity="0.4" />
      )}
      {stride === 3 && (
        <>
          <rect x="0" y="15" width="2" height="1" fill={dustLight} fillOpacity="0.8" />
          <rect x="1" y="14" width="1" height="1" fill={dustMid} fillOpacity="0.6" />
        </>
      )}

      <g transform={`translate(1, ${hopY})`}>
        {/* Curly bouncing tail */}
        <g transform={`translate(0, ${tailY})`}>
          <rect x="3" y="6" width="3" height="2" fill={OUTLINE} />
          <rect x="4" y="7" width="2" height="1" fill={FAWN_HI} />
        </g>

        {/* Body & head silhouette matching SidebarPugRunner */}
        <rect x="11" y="2" width="5" height="1" fill={OUTLINE} />
        <rect x="9" y="3" width="8" height="1" fill={OUTLINE} />
        <rect x="9" y="4" width="9" height="1" fill={OUTLINE} />
        <rect x="4" y="7" width="5" height="1" fill={OUTLINE} />
        <rect x="3" y="8" width="15" height="1" fill={OUTLINE} />
        <rect x="2" y="9" width="16" height="2" fill={OUTLINE} />
        <rect x="3" y="11" width="14" height="2" fill={OUTLINE} />
        <rect x="4" y="13" width="11" height="1" fill={OUTLINE} />

        {/* Fawn coat */}
        <rect x="11" y="3" width="5" height="2" fill={FAWN_HI} />
        <rect x="10" y="4" width="7" height="5" fill={FAWN} />
        <rect x="4" y="8" width="10" height="4" fill={FAWN} />
        <rect x="6" y="8" width="3" height="2" fill={SADDLE} />
        <rect x="4" y="11" width="3" height="2" fill={SHADE} />
        <rect x="11" y="7" width="3" height="4" fill={SHADE} />
        <rect x="12" y="10" width="2" height="2" fill={FAWN_HI} />

        {/* Burgundy update parcel strapped on Puggy's back */}
        <rect x="4" y="3" width="6" height="5" fill={OUTLINE} />
        <rect x="5" y="4" width="4" height="3" fill={PARCEL_BODY} />
        <rect x="5" y="6" width="4" height="1" fill={PARCEL_SHADE} />
        <rect x="6" y="4" width="1" height="3" fill={PARCEL_RIBBON} />
        <rect x="5" y="5" width="4" height="1" fill={PARCEL_RIBBON} />
        <rect x="5" y="2" width="1" height="1" fill={PARCEL_BOW} />
        <rect x="7" y="2" width="1" height="1" fill={PARCEL_BOW} />
        <rect x="6" y="3" width="1" height="1" fill={PARCEL_RIBBON} />
        {/* Parcel strap */}
        <rect x="7" y="8" width="1" height="3" fill={BANDANA_SHADOW} />

        {/* Animated floppy ear */}
        <g transform={`translate(${earX}, ${earY})`}>
          <rect x="10" y="4" width="2" height="2" fill={DARK} />
        </g>

        {/* Face mask, nose & bright eye */}
        <rect x="14" y="5" width="4" height="3" fill={DARK} />
        <rect x="16" y="6" width="2" height="2" fill={NOSE} />
        <rect x="14" y="5" width="1" height="1" fill={EYE} />

        {/* Signature burgundy bandana */}
        <rect x="11" y="8" width="4" height="2" fill={BANDANA_MAIN} />
        <rect x="9" y="9" width="2" height="1" fill={BANDANA_SHADOW} />

        {/* Happy panting tongue */}
        {tongueOut && (
          <>
            <rect x="15" y="9" width="2" height="1" fill={TONGUE_SHADE} />
            <rect x="16" y="9" width="1" height="2" fill={TONGUE} />
          </>
        )}

        {/* Dynamic trotting legs */}
        {legRects.map((r, idx) => (
          <rect key={idx} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />
        ))}
      </g>
    </svg>
  );
}

function UpdatePugDeliveryScene({
  theme,
  fastMode,
}: {
  theme: ThemeId;
  fastMode: boolean;
}) {
  const palette = getScenePalette(theme);
  const [stride, setStride] = useState<0 | 1 | 2 | 3>(0);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const id = window.setInterval(() => {
      setStride((s) => ((s + 1) % 4) as 0 | 1 | 2 | 3);
    }, fastMode ? 85 : 120);
    return () => window.clearInterval(id);
  }, [fastMode]);

  return (
    <div
      className="relative h-[156px] w-full overflow-hidden border-b select-none"
      style={{
        borderColor: palette.horizon,
        background: `linear-gradient(180deg, ${palette.skyTop} 0%, ${palette.skyBottom} 68%, ${palette.ground} 68%, ${palette.ground} 100%)`,
      }}
    >
      {/* Crisp 16-bit pixel horizon scene */}
      <svg
        viewBox="0 0 120 48"
        preserveAspectRatio="xMidYMax slice"
        shapeRendering="crispEdges"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        {/* Twinkling pixel stars for Slate / Dark themes */}
        {palette.stars && (
          <>
            <rect x="14" y="6" width="1" height="1" fill={palette.starColor} className="update-star-twinkle" />
            <rect x="34" y="11" width="1" height="1" fill={palette.starColor} fillOpacity="0.8" />
            <rect x="52" y="5" width="1" height="1" fill={palette.starColor} className="update-star-twinkle" style={{ animationDelay: "-1.2s" }} />
            <rect x="74" y="9" width="1" height="1" fill={palette.starColor} fillOpacity="0.7" />
            <rect x="92" y="4" width="1" height="1" fill={palette.starColor} className="update-star-twinkle" style={{ animationDelay: "-0.7s" }} />
            <rect x="108" y="13" width="1" height="1" fill={palette.starColor} fillOpacity="0.6" />
          </>
        )}

        {/* Slowly drifting pixel clouds */}
        <g className="update-cloud-slow">
          <rect x="18" y="9" width="10" height="2" fill={palette.cloud} />
          <rect x="20" y="7" width="5" height="2" fill={palette.cloud} />
          <rect x="18" y="11" width="10" height="1" fill={palette.cloudShade} />

          <rect x="82" y="12" width="8" height="2" fill={palette.cloud} />
          <rect x="84" y="10" width="4" height="2" fill={palette.cloud} />
          <rect x="82" y="14" width="8" height="1" fill={palette.cloudShade} />
        </g>

        {/* Distant rolling meadow hills */}
        <rect x="0" y="30" width="120" height="3" fill={palette.hillFar} />
        <rect x="8" y="28" width="24" height="2" fill={palette.hillFar} />
        <rect x="56" y="27" width="32" height="3" fill={palette.hillFar} />
        <rect x="0" y="31" width="120" height="2" fill={palette.hillNear} />
        <rect x="28" y="30" width="18" height="1" fill={palette.hillNear} />
        <rect x="86" y="29" width="22" height="2" fill={palette.hillNear} />

        {/* Wooden pixel mailbox with raised burgundy flag on right */}
        <g transform="translate(92, 19)">
          {/* Post */}
          <rect x="4" y="6" width="2" height="8" fill={palette.wood} />
          <rect x="5" y="6" width="1" height="8" fill={palette.woodDark} />
          {/* Mailbox body */}
          <rect x="1" y="2" width="8" height="5" fill={OUTLINE} />
          <rect x="2" y="3" width="6" height="3" fill={palette.boxBody} />
          <rect x="2" y="3" width="6" height="1" fill={palette.boxTrim} />
          {palette.glow && (
            <rect x="3" y="4" width="2" height="1" fill={palette.glow} />
          )}
          {/* Raised update flag */}
          <rect x="6" y="0" width="1" height="3" fill={palette.woodDark} />
          <rect x="7" y="0" width="2" height="2" fill={palette.flag} />
        </g>

        {/* Two tiny wildflowers echoing calm horizon balance */}
        <rect x="86" y="30" width="1" height="3" fill={palette.stem} />
        <rect x="86" y="29" width="1" height="1" fill={palette.flowerA} />
        <rect x="105" y="30" width="1" height="3" fill={palette.stem} />
        <rect x="105" y="29" width="1" height="1" fill={palette.flowerB} />

        {/* Clean crisp horizon line & flat walking path */}
        <rect x="0" y="33" width="120" height="1" fill={palette.horizon} />
        <rect x="0" y="34" width="120" height="14" fill={palette.ground} />
        {/* Subtle walking-path pebbles */}
        <rect x="11" y="39" width="2" height="1" fill={palette.pebble} />
        <rect x="29" y="43" width="3" height="1" fill={palette.pebble} />
        <rect x="47" y="37" width="2" height="1" fill={palette.pebble} />
        <rect x="66" y="42" width="2" height="1" fill={palette.pebble} />
        <rect x="84" y="38" width="3" height="1" fill={palette.pebble} />
        <rect x="104" y="43" width="2" height="1" fill={palette.pebble} />
      </svg>

      {/* Animated Puggy delivery sprite trotting along the footpath */}
      <div
        className={`update-pug-track pointer-events-none absolute bottom-[10px] left-0 ${
          fastMode ? "update-pug-track-fast" : ""
        }`}
      >
        <div className="relative flex flex-col items-center">
          <DeliveryPugSprite
            stride={stride}
            dustLight={palette.dustLight}
            dustMid={palette.dustMid}
          />
          <span
            aria-hidden="true"
            className="mt-[-4px] h-[5px] w-[52px] rounded-full"
            style={{ backgroundColor: palette.shadow }}
          />
        </div>
      </div>
    </div>
  );
}

interface UpdateModalProps {
  open: boolean;
  theme: ThemeId;
  status: DesktopUpdaterStatus;
  onInstall: () => Promise<void>;
  onRetryCheck: () => Promise<void>;
  onLater: () => void;
  onSkip: (version: string) => void;
  onOpenReleases: () => void;
}

export function UpdateModal({
  open,
  theme,
  status,
  onInstall,
  onRetryCheck,
  onLater,
  onSkip,
  onOpenReleases,
}: UpdateModalProps) {
  const primaryBtnRef = useRef<HTMLButtonElement>(null);
  const busy = status.state === "downloading" || status.state === "installing";
  const notes = parseReleaseNotesLines(status.notes);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      primaryBtnRef.current?.focus({ preventScroll: true });
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        onLater();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [busy, onLater, open]);

  if (!open) return null;

  const progressPct = Math.max(0, Math.min(100, status.progressPercent ?? 0));

  return (
    <div
      className="backdrop-fade fixed inset-0 z-[80] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(12, 10, 14, 0.56)" }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onLater();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-modal-title"
        className="update-modal-pop relative w-full max-w-[430px] overflow-hidden rounded-2xl border shadow-2xl"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {/* Subtle close button in top-right hero corner */}
        {!busy && (
          <button
            type="button"
            onClick={onLater}
            aria-label="Close update dialog"
            className="ui-press absolute right-2.5 top-2.5 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-colors"
            style={{
              backgroundColor: "color-mix(in srgb, var(--bg-elevated) 78%, transparent)",
              borderColor: "color-mix(in srgb, var(--border-subtle) 80%, transparent)",
              color: "var(--text-primary)",
            }}
          >
            <CloseGlyph size={14} />
          </button>
        )}

        <UpdatePugDeliveryScene theme={theme} fastMode={busy} />

        <div className="px-6 pt-5 pb-6 text-center">
          <h2
            id="update-modal-title"
            className="text-[20px] font-bold tracking-[-0.01em] text-[var(--text-primary)]"
          >
            {status.state === "installing"
              ? "Installing update"
              : status.state === "downloading"
                ? "Downloading update"
                : status.state === "error"
                  ? "Update paused"
                  : "Update your app"}
          </h2>

          {status.availableVersion && (
            <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-[var(--text-secondary)]"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-canvas)",
              }}
            >
              <span>v{status.currentVersion}</span>
              <span aria-hidden="true">-&gt;</span>
              <span style={{ color: "var(--accent)" }}>
                v{status.availableVersion}
              </span>
            </p>
          )}

          <p className="mx-auto mt-2.5 max-w-[340px] text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
            {status.state === "installing"
              ? "Puggy is unpacking the new version and will restart automatically."
              : status.state === "downloading"
                ? "Hang tight while we fetch the signed desktop installer."
                : status.state === "error"
                  ? status.error || "Could not install the update right now."
                  : "Install the newest puggyNote build with one click and restart automatically."}
          </p>

          {notes.length > 0 && status.state === "available" && (
            <ul
              className="mt-3.5 max-h-[96px] list-disc space-y-1 overflow-y-auto rounded-lg border px-5 py-2.5 text-left text-[12.5px] leading-relaxed text-[var(--text-secondary)]"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-canvas)",
              }}
            >
              {notes.slice(0, 6).map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}

          {busy && (
            <div className="mt-5 space-y-2 text-left">
              <div className="flex items-center justify-between text-[12.5px] font-semibold text-[var(--text-primary)]">
                <span>
                  {status.state === "installing"
                    ? "Installing and restarting..."
                    : "Downloading..."}
                </span>
                <span className="tabular-nums text-[var(--text-secondary)]">
                  {progressPct}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Update download progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPct}
                className="h-2.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: "var(--bg-chrome)" }}
              >
                <div
                  className="h-full w-full rounded-full transition-transform duration-150 ease-out"
                  style={{
                    transform: `scaleX(${progressPct / 100})`,
                    transformOrigin: "left center",
                    backgroundColor: "var(--accent)",
                  }}
                />
              </div>
              <p className="text-center text-[12px] tabular-nums text-[var(--text-secondary)]">
                {status.totalBytes
                  ? `${formatBytes(status.downloadedBytes)} / ${formatBytes(status.totalBytes)}`
                  : `${formatBytes(status.downloadedBytes)} downloaded`}
              </p>
            </div>
          )}

          {status.state === "available" && (
            <div className="mt-5 space-y-2.5">
              <button
                ref={primaryBtnRef}
                type="button"
                onClick={(e) => {
                  spawnClickRipple(e);
                  void onInstall();
                }}
                className="ui-press ui-ripple-host flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-[14.5px] font-semibold"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                <DownloadGlyph size={16} />
                <span>Update &amp; Restart</span>
              </button>

              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onLater}
                  className="ui-press min-h-[38px] cursor-pointer rounded-lg px-3.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  Later
                </button>
                {status.availableVersion && (
                  <button
                    type="button"
                    onClick={() => onSkip(status.availableVersion!)}
                    className="ui-press min-h-[38px] cursor-pointer rounded-lg px-3.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    Skip v{status.availableVersion}
                  </button>
                )}
              </div>
            </div>
          )}

          {status.state === "error" && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                ref={primaryBtnRef}
                type="button"
                onClick={(e) => {
                  spawnClickRipple(e);
                  void onRetryCheck();
                }}
                className="ui-press ui-ripple-host min-h-[42px] cursor-pointer rounded-xl px-5 text-[13.5px] font-semibold"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                Retry
              </button>
              <button
                type="button"
                onClick={onOpenReleases}
                className="ui-press flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border px-4 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                style={{ borderColor: "var(--border-control)" }}
              >
                <ExternalLinkGlyph size={14} />
                <span>Download Manually</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
