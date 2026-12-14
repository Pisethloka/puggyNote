"use client";

import { useId } from "react";
import type { CoverStampId } from "@/types/notes";
import { CoverStampBadgeSvg } from "@/components/icons/CoverStampGlyph";

interface NoteIconProps {
  size?: number;
  hasImages?: boolean;
  isFavorite?: boolean;
  selected?: boolean;
  coverStamp?: CoverStampId | null;
  className?: string;
}

export function NoteIcon({
  size = 52,
  hasImages = false,
  isFavorite = false,
  selected = false,
  coverStamp = null,
  className = "",
}: NoteIconProps) {
  const uid = useId().replace(/:/g, "");
  const paperGradId = `note-paper-${uid}`;
  const shadowId = `note-shadow-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 56 56"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={paperGradId} x1="28" y1="6" x2="28" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--paper-top)" />
          <stop offset="100%" stopColor="var(--paper-bottom)" />
        </linearGradient>
        <filter id={shadowId} x="6" y="3" width="44" height="50" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="1.8" stdDeviation="1.4" floodColor="#000000" floodOpacity="0.16" />
        </filter>
      </defs>

      <g filter={`url(#${shadowId})`}>
        {/* Paper sheet with folded top-right corner */}
        <path
          d="M10.5 9.8C10.5 7.7 12.2 6 14.3 6H34.8L45.5 16.7V43.7C45.5 45.8 43.8 47.5 41.7 47.5H14.3C12.2 47.5 10.5 45.8 10.5 43.7V9.8Z"
          fill={`url(#${paperGradId})`}
          stroke={selected ? "var(--accent)" : "var(--paper-stroke)"}
          strokeWidth={selected ? "1.6" : "1"}
          strokeLinejoin="round"
        />

        {/* Folded corner crease shadow */}
        <path
          d="M34.8 16.7H45.5L45.5 18.7H36.8C35.7 18.7 34.8 17.8 34.8 16.7Z"
          fill="#000000"
          fillOpacity="0.08"
        />

        {/* Folded dog-ear flap */}
        <path
          d="M34.8 6V14.2C34.8 15.6 35.9 16.7 37.3 16.7H45.5L34.8 6Z"
          fill="var(--paper-fold)"
          stroke={selected ? "var(--accent)" : "var(--paper-stroke)"}
          strokeWidth={selected ? "1.1" : "0.85"}
          strokeLinejoin="round"
        />

        {hasImages ? (
          <g>
            {/* Compact embedded image thumbnail */}
            <rect
              x="15.5"
              y="15.5"
              width="25"
              height="15"
              rx="2"
              fill="var(--paper-thumb-bg)"
              stroke="var(--paper-stroke)"
              strokeWidth="0.7"
            />
            <circle cx="34.5" cy="20.2" r="2" fill="var(--paper-top)" />
            <path
              d="M16.5 29.5L22.5 22.8L27.2 27.6L31.4 23.8L39.5 29.5H16.5Z"
              fill="var(--paper-thumb-accent)"
              fillOpacity="0.88"
            />
            <rect x="15.5" y="34.2" width="24" height="2.1" rx="1" fill="var(--paper-line-title)" />
            <rect x="15.5" y="38.8" width="17" height="2" rx="1" fill="var(--paper-line-body)" />
          </g>
        ) : (
          <g>
            {/* Minimal written document lines */}
            <rect x="15.5" y="15.5" width="14.5" height="2.4" rx="1.1" fill="var(--paper-line-title)" />
            <rect x="15.5" y="21.5" width="24.5" height="1.9" rx="0.95" fill="var(--paper-line-body)" />
            <rect x="15.5" y="26.5" width="24.5" height="1.9" rx="0.95" fill="var(--paper-line-body)" />
            <rect x="15.5" y="31.5" width="21" height="1.9" rx="0.95" fill="var(--paper-line-body)" />
            <rect x="15.5" y="36.5" width="15" height="1.9" rx="0.95" fill="var(--paper-line-body)" />
          </g>
        )}

        {/* Small favorite star indicator */}
        {isFavorite && (
          <path
            d="M12.5 4.2L14 7.3L17.4 7.8L14.9 10.2L15.5 13.6L12.5 12L9.5 13.6L10.1 10.2L7.6 7.8L11 7.3L12.5 4.2Z"
            fill="var(--paper-star)"
            stroke="var(--paper-top)"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        )}

        {coverStamp && <CoverStampBadgeSvg stamp={coverStamp} x={32} y={32} />}
      </g>
    </svg>
  );
}
