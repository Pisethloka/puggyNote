"use client";

import { useId } from "react";
import type { CoverStampId, FolderTabColor } from "@/types/notes";
import { CoverStampBadgeSvg } from "@/components/icons/CoverStampGlyph";

interface FolderIconProps {
  size?: number;
  empty?: boolean;
  selected?: boolean;
  dropTarget?: boolean;
  tabColor?: FolderTabColor;
  coverStamp?: CoverStampId | null;
  className?: string;
}

export function FolderIcon({
  size = 52,
  empty = false,
  selected = false,
  dropTarget = false,
  tabColor = "burgundy",
  coverStamp = null,
  className = "",
}: FolderIconProps) {
  const uid = useId().replace(/:/g, "");
  const tabGradId = `folder-tab-${uid}`;
  const bodyGradId = `folder-body-${uid}`;
  const shadowId = `folder-shadow-${uid}`;

  const topColor = `var(--tab-${tabColor}-top)`;
  const bottomColor = `var(--tab-${tabColor}-bottom)`;
  const backColor = `var(--tab-${tabColor}-back)`;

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
        <linearGradient
          id={tabGradId}
          x1="28"
          y1="10"
          x2="28"
          y2="25"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={topColor} />
          <stop offset="100%" stopColor={bottomColor} />
        </linearGradient>
        <linearGradient
          id={bodyGradId}
          x1="28"
          y1="19"
          x2="28"
          y2="48"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--folder-body-top)" />
          <stop offset="100%" stopColor="var(--folder-body-bottom)" />
        </linearGradient>
        <filter
          id={shadowId}
          x="1"
          y="7"
          width="54"
          height="46"
          filterUnits="userSpaceOnUse"
        >
          <feDropShadow
            dx="0"
            dy="1.8"
            stdDeviation="1.4"
            floodColor="#000000"
            floodOpacity="0.22"
          />
        </filter>
      </defs>

      <g filter={`url(#${shadowId})`}>
        <path
          d="M6 14.5C6 11.9 8.1 9.8 10.7 9.8H20.8C22.6 9.8 24 10.7 25.1 12.3L26.7 14.8H46.2C48.3 14.8 50 16.5 50 18.6V31H6V14.5Z"
          fill={`url(#${tabGradId})`}
          stroke={selected || dropTarget ? "var(--accent)" : backColor}
          strokeWidth={selected || dropTarget ? "1.3" : "0.75"}
        />

        <path
          d="M9.5 11.1H20.5C21.8 11.1 22.9 11.7 23.7 12.8L25.6 15.6H46.5"
          stroke="#FFFFFF"
          strokeOpacity="0.22"
          strokeWidth="0.9"
          strokeLinecap="round"
        />

        {!empty && (
          <g>
            <rect
              x="10.5"
              y="17.4"
              width="35"
              height="6.5"
              rx="1.5"
              fill="var(--folder-paper)"
            />
            <line
              x1="10.5"
              y1="19.6"
              x2="45.5"
              y2="19.6"
              stroke="#000000"
              strokeOpacity="0.09"
              strokeWidth="0.7"
            />
          </g>
        )}

        <g transform={dropTarget ? "translate(0, 1.5)" : undefined}>
          <path
            d="M5.5 23.4C5.5 21.4 7.1 19.8 9.1 19.8H46.9C48.9 19.8 50.5 21.4 50.5 23.4V43C50.5 45.5 48.5 47.5 46 47.5H10C7.5 47.5 5.5 45.5 5.5 43V23.4Z"
            fill={`url(#${bodyGradId})`}
            stroke={selected || dropTarget ? "var(--accent)" : "var(--folder-rim)"}
            strokeWidth={selected || dropTarget ? "1.4" : "0.85"}
          />

          <path
            d="M8.5 20.9H47.5"
            stroke="#FFFFFF"
            strokeOpacity="0.18"
            strokeWidth="0.9"
            strokeLinecap="round"
          />

          <path
            d="M9.5 46.2H46.5"
            stroke="#000000"
            strokeOpacity="0.28"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          {coverStamp && <CoverStampBadgeSvg stamp={coverStamp} x={34} y={31} />}
        </g>
      </g>
    </svg>
  );
}
