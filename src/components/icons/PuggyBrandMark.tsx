export function PuggyBrandMark({
  size = 24,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      {/* Fawn pug silhouette peeking over the burgundy hardcover */}
      <rect x="7" y="1" width="10" height="1" fill="#241416" />
      <rect x="4" y="2" width="16" height="5" fill="#241416" />
      <rect x="5" y="7" width="14" height="3" fill="#241416" />
      {/* Forehead & cheeks */}
      <rect x="8" y="2" width="8" height="2" fill="#f3dfb4" />
      <rect x="7" y="4" width="10" height="5" fill="#e8cf9d" />
      {/* Bold floppy dark pug ears */}
      <rect x="5" y="2" width="3" height="4" fill="#3d3534" />
      <rect x="16" y="2" width="3" height="4" fill="#3d3534" />
      {/* Dark muzzle, nose & clear catchlight eyes */}
      <rect x="8" y="5" width="8" height="3" fill="#3d3534" />
      <rect x="11" y="6" width="2" height="2" fill="#6b6062" />
      <rect x="8" y="5" width="2" height="1" fill="#ffffff" />
      <rect x="14" y="5" width="2" height="1" fill="#ffffff" />
      {/* Cheerful pink tongue */}
      <rect x="11" y="8" width="2" height="2" fill="#e67e90" />

      {/* Full-scale hardcover burgundy notebook (22x22 active footprint) */}
      <rect x="2" y="9" width="20" height="13" fill="#241416" />
      <rect x="3" y="10" width="3" height="11" fill="#5e2934" />
      <rect x="6" y="10" width="15" height="9" fill="#833f4d" />
      <rect x="6" y="10" width="15" height="1" fill="#a25363" />
      {/* Cover plaque */}
      <rect x="9" y="13" width="9" height="3" fill="#f5efe6" />
      <rect x="10" y="14" width="7" height="1" fill="#8a5452" />
      {/* Bottom cream page edge & bookmark ribbon */}
      <rect x="6" y="19" width="15" height="2" fill="#f5efe6" />
      <rect x="16" y="19" width="2" height="4" fill="#d96b7f" />

      {/* Paws resting on notebook top edge */}
      <rect x="5" y="8" width="4" height="2" fill="#241416" />
      <rect x="15" y="8" width="4" height="2" fill="#241416" />
      <rect x="6" y="9" width="2" height="1" fill="#f3dfb4" />
      <rect x="16" y="9" width="2" height="1" fill="#f3dfb4" />
    </svg>
  );
}
