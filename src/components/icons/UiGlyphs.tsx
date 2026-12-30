"use client";

import type { CSSProperties } from "react";

interface GlyphProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
}

export function SearchGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="8" cy="8" r="5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 12L15.5 15.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function PlusGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M9 3.5V14.5M3.5 9H14.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function SunGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="9" cy="9" r="3.2" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M9 2V3.5M9 14.5V16M2 9H3.5M14.5 9H16M4.1 4.1L5.2 5.2M12.8 12.8L13.9 13.9M13.9 4.1L12.8 5.2M5.2 12.8L4.1 13.9"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MoonGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M14.6 11.1A5.8 5.8 0 0 1 6.9 3.4 5.9 5.9 0 1 0 14.6 11.1Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SidebarGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="2.5" y="3" width="13" height="12" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6.8 3V15" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function MenuGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M3 4.8H15M3 9H15M3 13.2H15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function ChevronRightGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ArrowLeftGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M11 4L6 9L11 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.5 9H14.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function CloseGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M4.5 4.5L13.5 13.5M13.5 4.5L4.5 13.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function StarGlyph({
  size = 16,
  filled = false,
  className = "",
}: GlyphProps & { filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M9 2.6L10.9 6.5L15.2 7.1L12.1 10.1L12.8 14.4L9 12.4L5.2 14.4L5.9 10.1L2.8 7.1L7.1 6.5L9 2.6Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ClockGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 5.5V9.2L11.6 10.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AllNotesGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="3" y="3" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <rect x="10" y="3" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <rect x="3" y="10" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <rect x="10" y="10" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function ImageGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="2.5" y="3.5" width="13" height="11" rx="1.8" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="6.2" cy="7.2" r="1.1" fill="currentColor" />
      <path d="M3.5 13L7.2 9.4L10 12L12.3 10L14.8 13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TrashGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M3.5 5H14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M6.8 5V3.5C6.8 3 7.2 2.6 7.7 2.6H10.3C10.8 2.6 11.2 3 11.2 3.5V5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5 5L5.7 14.2C5.8 14.9 6.3 15.4 7 15.4H11C11.7 15.4 12.2 14.9 12.3 14.2L13 5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function PencilGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M11.6 3.4L14.6 6.4L6.3 14.7H3.3V11.7L11.6 3.4Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

export function FolderMoveGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M2.5 5C2.5 4.2 3.2 3.5 4 3.5H7.2L8.7 5.2H14C14.8 5.2 15.5 5.9 15.5 6.7V13C15.5 13.8 14.8 14.5 14 14.5H4C3.2 14.5 2.5 13.8 2.5 13V5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M6.8 9.8H11.4M9.6 8L11.6 9.8L9.6 11.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function KeyboardGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="2" y="4.5" width="14" height="9" rx="1.8" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5 7.5H6.2M8.4 7.5H9.6M11.8 7.5H13M5 10.5H13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function CheckGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path d="M3.5 8.2L6.6 11.3L12.8 4.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AlertGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 5.5V9.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="9" cy="12.5" r="0.9" fill="currentColor" />
    </svg>
  );
}

export function GridViewGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="2.8" y="2.8" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="10.2" y="2.8" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="2.8" y="10.2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="10.2" y="10.2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function ListViewGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M6.5 4.8H15M6.5 9H15M6.5 13.2H15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="3.6" cy="4.8" r="0.9" fill="currentColor" />
      <circle cx="3.6" cy="9" r="0.9" fill="currentColor" />
      <circle cx="3.6" cy="13.2" r="0.9" fill="currentColor" />
    </svg>
  );
}

export function RestoreGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M4.2 7.5A5.4 5.4 0 1 1 5.2 12.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M3 4.2V7.8H6.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PaletteGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="7" cy="6.8" r="1" fill="currentColor" />
      <circle cx="11.2" cy="7.2" r="1" fill="currentColor" />
      <circle cx="6.6" cy="10.6" r="1" fill="currentColor" />
      <circle cx="11" cy="11.4" r="1.2" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

export function DownloadGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M9 3.2V11.2M6 8.5L9 11.6L12 8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.5 13.8H14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function PrintGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M5 6.5V3H13V6.5" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="2.8" y="6.5" width="12.4" height="6" rx="1.4" stroke="currentColor" strokeWidth="1.4" />
      <rect x="5.2" y="10.5" width="7.6" height="4.5" fill="var(--bg-canvas)" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function BackupGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="3" y="3.2" width="12" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <rect x="3" y="10.3" width="12" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="12.5" cy="5.4" r="0.8" fill="currentColor" />
      <circle cx="12.5" cy="12.5" r="0.8" fill="currentColor" />
    </svg>
  );
}

export function CommandGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M5.5 3.5L11.5 9L5.5 14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.5 14.5H14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function SplitPaneGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="2.5" y="3.2" width="13" height="11.6" rx="1.8" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9 3.2V14.8" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function TextColorGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M5.5 12.2L9 3.5L12.5 12.2M6.7 9.6H11.3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="3.5" y="14" width="11" height="1.8" rx="0.9" fill="var(--accent)" />
    </svg>
  );
}

export function PinGlyph({
  size = 16,
  filled = false,
  className = "",
}: GlyphProps & { filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.2 3.2H11.8L11 7.4L13.3 9.7V11H9.6V15.4L9 16L8.4 15.4V11H4.7V9.7L7 7.4L6.2 3.2Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TagGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M3.2 9.4V4.2C3.2 3.6 3.6 3.2 4.2 3.2H9.4L15 8.8C15.5 9.3 15.5 10.1 15 10.6L10.6 15C10.1 15.5 9.3 15.5 8.8 15L3.2 9.4Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="6.4" cy="6.4" r="1" fill="currentColor" />
    </svg>
  );
}

export function CopyGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="6.2" y="6.2" width="8.6" height="8.6" rx="1.6" stroke="currentColor" strokeWidth="1.4" />
      <path d="M11.8 6.2V4.6C11.8 3.8 11.2 3.2 10.4 3.2H4.6C3.8 3.2 3.2 3.8 3.2 4.6V10.4C3.2 11.2 3.8 11.8 4.6 11.8H6.2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function HistoryGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M4.2 6.8A5.5 5.5 0 1 1 4.6 12.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M3 3.8V7H6.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.4 6V9.2L11.6 10.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function OutlineGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M3.5 4.6H14.5M5.5 9H14.5M7.5 13.4H14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function TemplateGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="3" y="3" width="12" height="12" rx="1.8" stroke="currentColor" strokeWidth="1.4" />
      <path d="M3 7H15M8 7V15" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function UploadGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M9 11.4V3.4M6 6.2L9 3.2L12 6.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.5 14H14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function LinkSyncGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M5.5 3.6V13.8M3.3 11.6L5.5 14L7.7 11.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12.5 14.4V4.2M10.3 6.4L12.5 4L14.7 6.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TypeGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M3.5 4.2H14.5M9 4.2V14.2M6.8 14.2H11.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function CalendarGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="2.6" y="3.8" width="12.8" height="11.6" rx="1.8" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2.6 7.4H15.4M6 2.4V5.1M12 2.4V5.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="6.2" cy="10.4" r="0.85" fill="currentColor" />
      <circle cx="9" cy="10.4" r="0.85" fill="currentColor" />
      <circle cx="11.8" cy="10.4" r="0.85" fill="currentColor" />
    </svg>
  );
}

export function ChevronLeftGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M11 4.5L6.5 9L11 13.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ChevronDownGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4.5 6.8L9 11.3L13.5 6.8"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FlagGlyph({
  size = 15,
  filled = false,
  className = "",
}: GlyphProps & { filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M4 2.8V15.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path
        d="M4.2 3.3H13.8L11.8 6.8L13.8 10.3H4.2V3.3Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PersonGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="9" cy="5.6" r="2.6" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M3.8 14.8C4.3 12 6.4 10.6 9 10.6C11.6 10.6 13.7 12 14.2 14.8"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function OptionalGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="9" cy="9" r="5.6" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.5 2.2" />
      <circle cx="9" cy="9" r="1.6" fill="currentColor" />
    </svg>
  );
}

export function ExamGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M2.2 7.2L9 3.8L15.8 7.2L9 10.6L2.2 7.2Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M5 8.8V12.5C5 13.5 6.8 14.5 9 14.5C11.2 14.5 13 13.5 13 12.5V8.8"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M15 7.7V11.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function MoreHorizontalGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="4.5" cy="9" r="1.4" fill="currentColor" />
      <circle cx="9" cy="9" r="1.4" fill="currentColor" />
      <circle cx="13.5" cy="9" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function LockGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="3.5" y="8" width="11" height="7" rx="1.8" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 8V5.8A3 3 0 0 1 12 5.8V8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="9" cy="11.5" r="1" fill="currentColor" />
    </svg>
  );
}

export function UnlockGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="3.5" y="8" width="11" height="7" rx="1.8" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 8V5.6A3 3 0 0 1 11.8 4.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="9" cy="11.5" r="1" fill="currentColor" />
    </svg>
  );
}

export function PaperclipGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12.8 6.4L7.4 11.8A2 2 0 1 1 4.6 9L10.3 3.3A3.2 3.2 0 0 1 14.8 7.8L9 13.6A4.5 4.5 0 0 1 2.7 7.3L8.2 1.8"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FileDocGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4.2 2.8H10.6L13.8 6V15.2H4.2V2.8Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M10.4 2.8V6.2H13.8M6.5 9.2H11.5M6.5 12H10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function TimerGlyph({ size = 16, className = "", style }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className} style={style}>
      <circle cx="9" cy="10" r="5.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7.2 2.6H10.8M9 2.6V4.5M9 7.2V10L11 11.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PlayGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M5.5 3.8L14 9L5.5 14.2V3.8Z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

export function PauseGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="4.5" y="3.8" width="3" height="10.4" rx="0.8" fill="currentColor" />
      <rect x="10.5" y="3.8" width="3" height="10.4" rx="0.8" fill="currentColor" />
    </svg>
  );
}

export function ResetGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M4.2 6.8A5.4 5.4 0 1 1 4.6 12.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M3.2 3.8V7H6.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SkipForwardGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M4.2 4.2L10.6 9L4.2 13.8V4.2Z" fill="currentColor" />
      <path d="M13 4.2V13.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function RepeatGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M3.8 6.5H13.5L11.4 4.4M14.2 11.5H4.5L6.6 13.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LinkGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M7.5 10.5L10.5 7.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M10.2 5L11.5 3.7A2.6 2.6 0 0 1 15.2 7.4L13.5 9.1M7.8 13L6.5 14.3A2.6 2.6 0 1 1 2.8 10.6L4.5 8.9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function SyncGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M14 7.5A5.3 5.3 0 0 0 4.6 5.6M4 10.5A5.3 5.3 0 0 0 13.4 12.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M11.2 7.5H14.5V4.2M6.8 10.5H3.5V13.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function EyeGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M2.2 9C3.6 5.9 6.1 4.4 9 4.4C11.9 4.4 14.4 5.9 15.8 9C14.4 12.1 11.9 13.6 9 13.6C6.1 13.6 3.6 12.1 2.2 9Z" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="9" cy="9" r="2.1" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function EyeOffGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M3 3L15 15M4.6 6.2C3.5 7 2.7 8 2.2 9C3.6 12.1 6.1 13.6 9 13.6C10.2 13.6 11.4 13.3 12.4 12.8M7.5 4.6C8 4.5 8.5 4.4 9 4.4C11.9 4.4 14.4 5.9 15.8 9C15.4 9.9 14.8 10.7 14.1 11.3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function SlidersGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M3 5.5H15M3 12.5H15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="6.5" cy="5.5" r="2" fill="var(--bg-canvas)" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="11.5" cy="12.5" r="2" fill="var(--bg-canvas)" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function UnderlineGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M5.2 3.5V8.3A3.8 3.8 0 0 0 12.8 8.3V3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M4.2 14.5H13.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function HighlightGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M10.8 3.2L14.3 6.7L7.8 13.2H4.3V9.7L10.8 3.2Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M3.5 15.2H14.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function OrderedListGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M7.5 4.8H14.8M7.5 9H14.8M7.5 13.2H14.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M3.3 4.2L4.2 3.6V6M3.1 8.4C3.5 7.9 4.5 8 4.5 8.7C4.5 9.2 3.2 9.7 3.2 10.2H4.7M3.2 12.3H4.6L3.6 13.3C4.2 13.3 4.7 13.6 4.7 14.1C4.7 14.6 4 14.9 3.2 14.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function QuoteGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M4.2 5.2H7.6V9.2C7.6 10.9 6.6 12.1 4.6 12.8M10.4 5.2H13.8V9.2C13.8 10.9 12.8 12.1 10.8 12.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CodeBlockGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="2.6" y="3.2" width="12.8" height="11.6" rx="2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M6.8 6.8L4.8 9L6.8 11.2M11.2 6.8L13.2 9L11.2 11.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SourceCodeGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M6.2 5.2L2.8 9L6.2 12.8M11.8 5.2L15.2 9L11.8 12.8M10 3.8L8 14.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BulletListGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="4" cy="4.8" r="1.2" fill="currentColor" />
      <circle cx="4" cy="9" r="1.2" fill="currentColor" />
      <circle cx="4" cy="13.2" r="1.2" fill="currentColor" />
      <path d="M7.5 4.8H14.8M7.5 9H14.8M7.5 13.2H14.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function ChecklistGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M3 5.2L4.2 6.4L6.4 4M3 11.8L4.2 13L6.4 10.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.5 5.2H15M8.5 11.8H15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function TableGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="2.6" y="3.2" width="12.8" height="11.6" rx="1.8" stroke="currentColor" strokeWidth="1.45" />
      <path d="M2.8 7.2H15.2M7 7.2V14.6M11.2 7.2V14.6" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  );
}

export function CalloutGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="2.8" y="3.4" width="12.4" height="11.2" rx="2" stroke="currentColor" strokeWidth="1.45" />
      <path d="M6.2 7.2H12.4M6.2 10.6H10.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function MathGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M13.2 4.2H5.8L9.6 9L5.8 13.8H13.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function DividerGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M2.6 9H15.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M5.5 5H12.5M5.5 13H12.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.45" />
    </svg>
  );
}

export function ExternalLinkGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M10.5 3.2H14.8V7.5M14.5 3.5L8.2 9.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.5 4.5H4.4C3.7 4.5 3.2 5 3.2 5.7V13.6C3.2 14.3 3.7 14.8 4.4 14.8H12.3C13 14.8 13.5 14.3 13.5 13.6V9.5" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
    </svg>
  );
}

export function FlashcardsGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="4.5" y="2.8" width="10.5" height="8.5" rx="1.5" stroke="currentColor" strokeWidth="1.35" opacity="0.55" />
      <rect x="2.6" y="5.5" width="11.2" height="9.4" rx="1.6" stroke="currentColor" strokeWidth="1.45" fill="var(--bg-elevated)" />
      <path d="M5.2 9H11.2M5.2 11.8H9.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

export function StylusPenGlyph({ size = 14, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12.6 2.9L15.1 5.4L6.3 14.2L3 15L3.8 11.7L12.6 2.9Z"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      <path d="M10.7 4.8L13.2 7.3" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

export function UndoGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.8 5.2L3.5 8.2L6.8 11.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3.8 8.2H10.5C12.9 8.2 14.5 9.8 14.5 12C14.5 13.4 13.7 14.5 12.2 14.8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function RedoGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M11.2 5.2L14.5 8.2L11.2 11.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.2 8.2H7.5C5.1 8.2 3.5 9.8 3.5 12C3.5 13.4 4.3 14.5 5.8 14.8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EraserGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M7.2 14.5H15M3.3 11.2L9.8 4.7C10.4 4.1 11.4 4.1 12 4.7L14.3 7C14.9 7.6 14.9 8.6 14.3 9.2L9 14.5H5.5L3.3 12.3C2.7 11.7 2.7 11.8 3.3 11.2Z"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M6.4 8.2L10.8 12.6" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

export function HandPanGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.2 9.2V4.3C6.2 3.7 6.7 3.2 7.3 3.2C7.9 3.2 8.4 3.7 8.4 4.3V8.2M8.4 8.2V3.2C8.4 2.6 8.9 2.1 9.5 2.1C10.1 2.1 10.6 2.6 10.6 3.2V8.2M10.6 8.2V4.1C10.6 3.5 11.1 3 11.7 3C12.3 3 12.8 3.5 12.8 4.1V8.6M12.8 8.6V6C12.8 5.4 13.3 4.9 13.9 4.9C14.5 4.9 15 5.4 15 6V11.2C15 13.8 12.9 15.6 10.1 15.6C8.1 15.6 6.7 14.7 5.5 13.1L3.3 10.3C2.9 9.8 3 9 3.5 8.6C4 8.2 4.8 8.3 5.2 8.8L6.2 9.9"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PalmLockGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.4 9V4.8C6.4 4.2 6.8 3.8 7.4 3.8C8 3.8 8.4 4.2 8.4 4.8V8.4M8.4 8.4V3.9C8.4 3.3 8.8 2.9 9.4 2.9C10 2.9 10.4 3.3 10.4 3.9V8.4M10.4 8.4V4.7C10.4 4.1 10.8 3.7 11.4 3.7C12 3.7 12.4 4.1 12.4 4.7V8.8M12.4 8.8V6.4C12.4 5.8 12.8 5.4 13.4 5.4C14 5.4 14.4 5.8 14.4 6.4V11.1C14.4 13.6 12.5 15.3 10 15.3C8.2 15.3 6.9 14.5 5.8 13.1L3.9 10.6C3.5 10.1 3.6 9.4 4.1 9C4.6 8.6 5.3 8.7 5.7 9.2L6.4 10"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M3 15L15 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function LassoGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <ellipse
        cx="9"
        cy="7.8"
        rx="6"
        ry="4.5"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeDasharray="3.1 2.2"
      />
      <path
        d="M9.4 12.2C9.4 14.1 8 15.3 6.2 15.3C5 15.3 4.2 14.5 4.2 13.5C4.2 12.5 5 11.8 6.2 11.8C7.6 11.8 9.2 12.4 9.4 12.2Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FountainPenGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M11.6 2.5L15.5 6.4L13.1 8.8L9.2 4.9L11.6 2.5Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path
        d="M9.2 4.9L4.3 9.2L2.8 15.2L8.8 13.7L13.1 8.8"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path d="M2.8 15.2L6.8 11.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

export function PencilSketchGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12.3 2.8L15.2 5.7L6.3 14.6L2.7 15.3L3.4 11.7L12.3 2.8Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path d="M10.5 4.6L13.4 7.5" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

export function PagesGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="5" y="2.6" width="9.5" height="11.5" rx="1.6" stroke="currentColor" strokeWidth="1.35" />
      <path
        d="M3.5 5.4V14C3.5 14.9 4.2 15.6 5.1 15.6H12"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <path d="M7.5 6.2H12M7.5 8.8H12M7.5 11.4H10.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  );
}

export function MicGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="6.5" y="2.4" width="5" height="8" rx="2.5" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M4.2 8.8C4.2 11.5 6.3 13.4 9 13.4C11.7 13.4 13.8 11.5 13.8 8.8"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path d="M9 13.4V15.8M6.6 15.8H11.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function StopSquareGlyph({ size = 13, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.6" fill="currentColor" />
    </svg>
  );
}

export function SettingsGlyph({ size = 16, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="9" cy="9" r="2.4" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M7.6 2.1H10.4L10.8 3.9C11.3 4.1 11.7 4.3 12.1 4.6L13.8 4L15.2 6.4L13.9 7.6C14 8.1 14 8.5 14 9C14 9.5 14 9.9 13.9 10.4L15.2 11.6L13.8 14L12.1 13.4C11.7 13.7 11.3 13.9 10.8 14.1L10.4 15.9H7.6L7.2 14.1C6.7 13.9 6.3 13.7 5.9 13.4L4.2 14L2.8 11.6L4.1 10.4C4 9.9 4 9.5 4 9C4 8.5 4 8.1 4.1 7.6L2.8 6.4L4.2 4L5.9 4.6C6.3 4.3 6.7 4.1 7.2 3.9L7.6 2.1Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WifiSyncGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path d="M2.6 7.1C6.2 3.8 11.8 3.8 15.4 7.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M5.1 9.8C7.3 7.8 10.7 7.8 12.9 9.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M7.6 12.5C8.4 11.8 9.6 11.8 10.4 12.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M9 14.6L9.1 14.7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function FloatWindowGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <rect x="2.2" y="3.2" width="13.6" height="11.6" rx="2" stroke="currentColor" strokeWidth="1.35" />
      <rect x="7.8" y="7.5" width="6.2" height="5.2" rx="1" fill="var(--bg-canvas)" stroke="currentColor" strokeWidth="1.35" />
      <path d="M4.6 6.2H8.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function RainDropGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M9 2.6C9 2.6 4.2 7.8 4.2 11.1C4.2 13.7 6.35 15.8 9 15.8C11.65 15.8 13.8 13.7 13.8 11.1C13.8 7.8 9 2.6 9 2.6Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M7 11.2C7 12.4 7.85 13.3 8.9 13.45"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function VolumeOffGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M3.2 7.1H5.8L9.6 4V14L5.8 10.9H3.2C2.75 10.9 2.4 10.55 2.4 10.1V7.9C2.4 7.45 2.75 7.1 3.2 7.1Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path
        d="M12.2 6.8L15.6 10.2M15.6 6.8L12.2 10.2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BellGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M13.5 11.4V7.6C13.5 5.1 11.5 3.1 9 3.1C6.5 3.1 4.5 5.1 4.5 7.6V11.4L3 13.2H15L13.5 11.4Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path
        d="M7.3 13.6C7.55 14.7 8.2 15.3 9 15.3C9.8 15.3 10.45 14.7 10.7 13.6"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function PawGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <ellipse cx="5" cy="6.8" rx="1.4" ry="1.8" stroke="currentColor" strokeWidth="1.3" />
      <ellipse cx="7.7" cy="4.4" rx="1.35" ry="1.75" stroke="currentColor" strokeWidth="1.3" />
      <ellipse cx="10.8" cy="4.4" rx="1.35" ry="1.75" stroke="currentColor" strokeWidth="1.3" />
      <ellipse cx="13.3" cy="6.8" rx="1.4" ry="1.8" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="M5.5 12.1C5.5 10.1 7.1 8.8 9 8.8C10.9 8.8 12.5 10.1 12.5 12.1C12.5 13.6 11.4 14.6 10.2 14.6C9.6 14.6 9.35 14.2 9 14.2C8.65 14.2 8.4 14.6 7.8 14.6C6.6 14.6 5.5 13.6 5.5 12.1Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CrownGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <path
        d="M2.6 13.4L3.8 5.8L7 8.9L9 4.2L11 8.9L14.2 5.8L15.4 13.4H2.6Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path d="M3.4 15.2H14.6" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

export function ShapesGlyph({ size = 15, className = "" }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className={className}>
      <circle cx="6" cy="6.2" r="3" stroke="currentColor" strokeWidth="1.35" />
      <rect x="9.6" y="9.6" width="5.6" height="5.6" rx="1.1" stroke="currentColor" strokeWidth="1.35" />
      <path
        d="M12.4 2.8L15.4 7.4H9.4L12.4 2.8Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M3.2 14.6L7.4 10.6" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}
