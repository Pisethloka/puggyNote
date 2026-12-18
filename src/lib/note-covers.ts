export interface NoteCoverPreset {
  id: string;
  label: string;
  src: string;
}

export const NOTE_COVER_PRESETS: NoteCoverPreset[] = [
  { id: "navy-cat", label: "Midnight Cat", src: "/covers/navy-cat.jpg" },
  { id: "botanical-doves", label: "Botanical Doves", src: "/covers/botanical-doves.jpg" },
  { id: "crimson-doves", label: "Crimson Doves", src: "/covers/crimson-doves.jpg" },
  { id: "warm-daisy", label: "Warm Daisy", src: "/covers/warm-daisy.jpg" },
  { id: "olive-toile", label: "Olive Toile", src: "/covers/olive-toile.jpg" },
  { id: "green-plaid", label: "Starry Plaid", src: "/covers/green-plaid.jpg" },
  { id: "denim-plaid", label: "Denim Lace", src: "/covers/denim-plaid.jpg" },
  { id: "mocha-lace", label: "Mocha Ribbon", src: "/covers/mocha-lace.jpg" },
];

const PRESET_MAP = new Map<string, NoteCoverPreset>(
  NOTE_COVER_PRESETS.map((preset) => [preset.id, preset])
);

const CUSTOM_COVER_RE = /^att:[a-zA-Z0-9_-]{1,120}$/;

export function sanitizeNoteCover(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, 128);
  if (!trimmed) return undefined;
  if (PRESET_MAP.has(trimmed)) return trimmed;
  if (CUSTOM_COVER_RE.test(trimmed)) return trimmed;
  return undefined;
}

export function resolveNoteCoverUrl(cover?: string): string | null {
  if (!cover) return null;
  const preset = PRESET_MAP.get(cover);
  if (preset) return preset.src;
  if (CUSTOM_COVER_RE.test(cover)) {
    return `/api/attachments/${cover.slice(4)}`;
  }
  return null;
}
