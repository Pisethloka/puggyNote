import type { CoverStampId } from "@/types/notes";

export const COVER_STAMP_OPTIONS: Array<{ id: CoverStampId; label: string }> = [
  { id: "coffee", label: "Coffee" },
  { id: "book", label: "Book" },
  { id: "code", label: "Code" },
  { id: "leaf", label: "Leaf" },
  { id: "music", label: "Music" },
  { id: "bell", label: "Exam Bell" },
  { id: "star", label: "Star" },
  { id: "heart", label: "Heart" },
];

function StampPixels({ stamp }: { stamp: CoverStampId }) {
  switch (stamp) {
    case "coffee":
      return (
        <>
          <rect x="3" y="1" width="1" height="1" fill="#9c8868" />
          <rect x="6" y="1" width="1" height="1" fill="#9c8868" />
          <rect x="2" y="3" width="5" height="5" fill="#7c4a38" />
          <rect x="3" y="4" width="3" height="1" fill="#e8cf9d" />
          <rect x="7" y="4" width="2" height="3" fill="#7c4a38" />
          <rect x="7" y="5" width="1" height="1" fill="#fbf6ec" />
          <rect x="2" y="8" width="6" height="1" fill="#241416" />
        </>
      );
    case "book":
      return (
        <>
          <rect x="1" y="2" width="4" height="6" fill="#46729c" />
          <rect x="5" y="2" width="4" height="6" fill="#355b80" />
          <rect x="2" y="3" width="2" height="4" fill="#fbf6ec" />
          <rect x="6" y="3" width="2" height="4" fill="#ede4d4" />
          <rect x="4" y="2" width="2" height="6" fill="#241416" />
          <rect x="2" y="8" width="6" height="1" fill="#241416" />
        </>
      );
    case "code":
      return (
        <>
          <rect x="2" y="3" width="1" height="1" fill="#5e3b68" />
          <rect x="1" y="4" width="1" height="2" fill="#5e3b68" />
          <rect x="2" y="6" width="1" height="1" fill="#5e3b68" />
          <rect x="7" y="3" width="1" height="1" fill="#5e3b68" />
          <rect x="8" y="4" width="1" height="2" fill="#5e3b68" />
          <rect x="7" y="6" width="1" height="1" fill="#5e3b68" />
          <rect x="5" y="2" width="1" height="2" fill="#833f4d" />
          <rect x="4" y="4" width="1" height="2" fill="#833f4d" />
          <rect x="3" y="6" width="1" height="2" fill="#833f4d" />
        </>
      );
    case "leaf":
      return (
        <>
          <rect x="4" y="1" width="3" height="2" fill="#5a9c5f" />
          <rect x="2" y="2" width="5" height="4" fill="#498751" />
          <rect x="3" y="3" width="3" height="2" fill="#86cc6a" />
          <rect x="2" y="6" width="3" height="2" fill="#3d7345" />
          <rect x="1" y="7" width="2" height="2" fill="#2d5f49" />
        </>
      );
    case "music":
      return (
        <>
          <rect x="4" y="1" width="4" height="2" fill="#833f4d" />
          <rect x="4" y="3" width="1" height="4" fill="#833f4d" />
          <rect x="7" y="3" width="1" height="3" fill="#833f4d" />
          <rect x="2" y="6" width="3" height="2" fill="#5e2934" />
          <rect x="5" y="5" width="3" height="2" fill="#5e2934" />
        </>
      );
    case "bell":
      return (
        <>
          <rect x="4" y="1" width="2" height="1" fill="#b7791f" />
          <rect x="3" y="2" width="4" height="4" fill="#d99b26" />
          <rect x="2" y="5" width="6" height="2" fill="#b7791f" />
          <rect x="4" y="3" width="2" height="2" fill="#f7d36f" />
          <rect x="4" y="7" width="2" height="2" fill="#7c4a38" />
        </>
      );
    case "star":
      return (
        <>
          <rect x="4" y="1" width="2" height="2" fill="#d99b26" />
          <rect x="1" y="3" width="8" height="2" fill="#f4be5e" />
          <rect x="2" y="5" width="6" height="2" fill="#d99b26" />
          <rect x="2" y="7" width="2" height="2" fill="#b7791f" />
          <rect x="6" y="7" width="2" height="2" fill="#b7791f" />
        </>
      );
    case "heart":
      return (
        <>
          <rect x="1" y="2" width="3" height="2" fill="#d96b7f" />
          <rect x="6" y="2" width="3" height="2" fill="#d96b7f" />
          <rect x="1" y="4" width="8" height="2" fill="#c44b62" />
          <rect x="2" y="6" width="6" height="1" fill="#c44b62" />
          <rect x="3" y="7" width="4" height="1" fill="#9a3247" />
          <rect x="4" y="8" width="2" height="1" fill="#9a3247" />
          <rect x="2" y="3" width="1" height="1" fill="#ffdbe2" />
        </>
      );
  }
}

export function CoverStampGlyph({
  stamp,
  size = 14,
  className = "",
}: {
  stamp: CoverStampId;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 10 10"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      <StampPixels stamp={stamp} />
    </svg>
  );
}

export function CoverStampBadgeSvg({
  stamp,
  x = 34,
  y = 30,
}: {
  stamp: CoverStampId;
  x?: number;
  y?: number;
}) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect
        x="0"
        y="0"
        width="18"
        height="18"
        rx="4"
        fill="#fbf6ec"
        stroke="#241416"
        strokeWidth="1.2"
      />
      <svg x="3" y="3" width="12" height="12" viewBox="0 0 10 10" shapeRendering="crispEdges">
        <StampPixels stamp={stamp} />
      </svg>
    </g>
  );
}
