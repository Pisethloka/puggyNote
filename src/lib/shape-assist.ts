type Point3 = [number, number, number];

export type DetectedShapeKind =
  | "line"
  | "rectangle"
  | "triangle"
  | "circle"
  | "ellipse"
  | "arrow";

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function perpendicularDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return Math.hypot(px - ax, py - ay);
  return Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
}

function interpolateSegment(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  pressure: number,
  stepPx = 12
): Point3[] {
  const len = dist(ax, ay, bx, by);
  const count = Math.max(2, Math.min(48, Math.ceil(len / stepPx)));
  const out: Point3[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    out.push([
      Math.round((ax + (bx - ax) * t) * 10) / 10,
      Math.round((ay + (by - ay) * t) * 10) / 10,
      pressure,
    ]);
  }
  return out;
}

function interpolatePolygon(
  closedVerts: Array<[number, number]>,
  pressure: number
): Point3[] {
  const out: Point3[] = [];
  for (let i = 0; i < closedVerts.length - 1; i += 1) {
    const [ax, ay] = closedVerts[i];
    const [bx, by] = closedVerts[i + 1];
    const len = dist(ax, ay, bx, by);
    if (len < 1) continue;
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    const pin = Math.min(2.2, len * 0.12);
    if (i === 0) {
      out.push([Math.round(ax * 10) / 10, Math.round(ay * 10) / 10, pressure]);
    }
    // Pin anchors 2px from vertices so quadratic stroke smoothing preserves crisp corners
    out.push([
      Math.round((ax + ux * pin) * 10) / 10,
      Math.round((ay + uy * pin) * 10) / 10,
      pressure,
    ]);
    const midCount = Math.max(1, Math.min(18, Math.ceil(len / 18)));
    for (let m = 1; m < midCount; m += 1) {
      const t = m / midCount;
      out.push([
        Math.round((ax + (bx - ax) * t) * 10) / 10,
        Math.round((ay + (by - ay) * t) * 10) / 10,
        pressure,
      ]);
    }
    out.push([
      Math.round((bx - ux * pin) * 10) / 10,
      Math.round((by - uy * pin) * 10) / 10,
      pressure,
    ]);
    out.push([Math.round(bx * 10) / 10, Math.round(by * 10) / 10, pressure]);
  }
  return out;
}

function rdpSimplify(points: Point3[], epsilon: number): Point3[] {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let index = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i += 1) {
    const d = perpendicularDistance(
      points[i][0],
      points[i][1],
      first[0],
      first[1],
      last[0],
      last[1]
    );
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpSimplify(points.slice(0, index + 1), epsilon);
    const right = rdpSimplify(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function mergeCloseVertices(
  verts: Array<[number, number]>,
  minDist: number
): Array<[number, number]> {
  if (verts.length <= 2) return verts;
  const out: Array<[number, number]> = [verts[0]];
  for (let i = 1; i < verts.length; i += 1) {
    const prev = out[out.length - 1];
    if (dist(prev[0], prev[1], verts[i][0], verts[i][1]) >= minDist) {
      out.push(verts[i]);
    }
  }
  if (
    out.length > 2 &&
    dist(out[0][0], out[0][1], out[out.length - 1][0], out[out.length - 1][1]) < minDist
  ) {
    out.pop();
  }
  return out;
}

function snapEndpointHV(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  degTolerance = 6
): [number, number] {
  const radTol = (degTolerance * Math.PI) / 180;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1) return [bx, by];
  if (Math.abs(dy) <= Math.sin(radTol) * len) return [bx, ay];
  if (Math.abs(dx) <= Math.sin(radTol) * len) return [ax, by];
  return [bx, by];
}

function snapQuadCornerAngles(verts: Array<[number, number]>): boolean {
  if (verts.length !== 4) return false;
  for (let i = 0; i < 4; i += 1) {
    const p = verts[(i + 3) % 4];
    const c = verts[i];
    const n = verts[(i + 1) % 4];
    const v1x = p[0] - c[0];
    const v1y = p[1] - c[1];
    const v2x = n[0] - c[0];
    const v2y = n[1] - c[1];
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 16 || l2 < 16) return false;
    const cosA = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const deg = (Math.acos(cosA) * 180) / Math.PI;
    if (Math.abs(deg - 90) > 28) return false;
  }
  return true;
}

function averagePressure(points: Point3[]): number {
  if (points.length === 0) return 0.5;
  let sum = 0;
  for (const pt of points) sum += pt[2] > 0 ? pt[2] : 0.5;
  return Math.round((sum / points.length) * 10) / 10;
}

/**
 * Analyzes a completed freehand stroke and snaps it to a crisp geometric shape
 * (line, arrow, circle/ellipse, triangle, or rectangle) if it cleanly fits.
 * Returns null if the stroke looks like regular handwriting or scribble.
 */
export function detectAndSnapShape(
  points: Point3[],
  options?: { mode?: "all" | "line-only" }
): { kind: DetectedShapeKind; points: Point3[] } | null {
  if (points.length < 5) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let totalLen = 0;

  for (let i = 0; i < points.length; i += 1) {
    const [x, y] = points[i];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (i > 0) {
      totalLen += dist(points[i - 1][0], points[i - 1][1], x, y);
    }
  }

  const boxW = maxX - minX;
  const boxH = maxY - minY;
  const diag = Math.hypot(boxW, boxH);
  if (diag < 30 || totalLen < 32) return null;

  const pressure = averagePressure(points);
  const start = points[0];
  const end = points[points.length - 1];
  const startEndDist = dist(start[0], start[1], end[0], end[1]);

  // 1. Straight line check (tolerates natural hand tremor + snaps near H/V)
  if (startEndDist >= 30 && totalLen <= startEndDist * 1.24) {
    let maxDev = 0;
    for (const pt of points) {
      const d = perpendicularDistance(pt[0], pt[1], start[0], start[1], end[0], end[1]);
      if (d > maxDev) maxDev = d;
    }
    if (maxDev <= Math.max(14, startEndDist * 0.105)) {
      const [sx, sy] = [start[0], start[1]];
      const [ex, ey] = snapEndpointHV(sx, sy, end[0], end[1], 6);
      return {
        kind: "line",
        points: interpolateSegment(sx, sy, ex, ey, pressure, 12),
      };
    }
  }

  if (options?.mode === "line-only") {
    return null;
  }

  // 2. Closed shape check (triangle, rectangle/square, circle/ellipse)
  const closeThreshold = Math.max(40, diag * 0.32);
  if (startEndDist <= closeThreshold && totalLen >= diag * 1.65) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = Math.max(12, boxW / 2);
    const ry = Math.max(12, boxH / 2);

    const radii: number[] = [];
    for (const [x, y] of points) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      radii.push(Math.hypot(nx, ny));
    }
    const meanR = radii.reduce((a, b) => a + b, 0) / radii.length;
    const variance =
      radii.reduce((acc, r) => acc + (r - meanR) * (r - meanR), 0) / radii.length;
    const stdR = Math.sqrt(variance);
    const cv = meanR > 0 ? stdR / meanR : 1;

    let rectEdgeDistSum = 0;
    for (const [x, y] of points) {
      const dLeft = Math.abs(x - minX);
      const dRight = Math.abs(x - maxX);
      const dTop = Math.abs(y - minY);
      const dBot = Math.abs(y - maxY);
      rectEdgeDistSum += Math.min(dLeft, dRight, dTop, dBot);
    }
    const avgRectDist = rectEdgeDistSum / points.length;

    const closedPts: Point3[] = [...points, start];
    const simplified = rdpSimplify(closedPts, Math.max(12, diag * 0.065));
    const uniqueVerts = mergeCloseVertices(
      simplified.map(([x, y]) => [x, y]),
      Math.max(14, diag * 0.14)
    );

    // Triangle first when 3 distinct vertices have clean side lengths & area
    if (uniqueVerts.length === 3 && diag >= 40) {
      const [a, b, c] = uniqueVerts;
      const ab = dist(a[0], a[1], b[0], b[1]);
      const bc = dist(b[0], b[1], c[0], c[1]);
      const ca = dist(c[0], c[1], a[0], a[1]);
      const minSide = diag * 0.22;
      const area = Math.abs(
        (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
      ) / 2;
      if (ab >= minSide && bc >= minSide && ca >= minSide && area >= diag * diag * 0.03) {
        const s0: [number, number] = [a[0], a[1]];
        const s1 = snapEndpointHV(s0[0], s0[1], b[0], b[1], 5);
        const s2 = snapEndpointHV(s1[0], s1[1], c[0], c[1], 5);
        return {
          kind: "triangle",
          points: interpolatePolygon([s0, s1, s2, s0], pressure),
        };
      }
    }

    // Circle/ellipse wins if radial uniformity is tight and not tightly hugging box edges
    if (cv < 0.22 && avgRectDist > Math.min(boxW, boxH) * 0.05) {
      const isCircle = rx / ry >= 0.84 && rx / ry <= 1.16;
      const radX = isCircle ? (rx + ry) / 2 : rx;
      const radY = isCircle ? (rx + ry) / 2 : ry;
      const count = 48;
      const circle: Point3[] = [];
      for (let i = 0; i <= count; i += 1) {
        const theta = (i / count) * Math.PI * 2;
        circle.push([
          Math.round((cx + radX * Math.cos(theta)) * 10) / 10,
          Math.round((cy + radY * Math.sin(theta)) * 10) / 10,
          pressure,
        ]);
      }
      return {
        kind: isCircle ? "circle" : "ellipse",
        points: circle,
      };
    }

    // Axis-aligned Rectangle / Square
    if (avgRectDist <= Math.max(15, diag * 0.075) && boxW > 24 && boxH > 24) {
      const ratio = boxW / boxH;
      let rMinX = minX;
      let rMaxX = maxX;
      let rMinY = minY;
      let rMaxY = maxY;
      if (ratio >= 0.88 && ratio <= 1.14) {
        const halfSide = (boxW + boxH) / 4;
        rMinX = cx - halfSide;
        rMaxX = cx + halfSide;
        rMinY = cy - halfSide;
        rMaxY = cy + halfSide;
      }
      return {
        kind: "rectangle",
        points: interpolatePolygon(
          [
            [rMinX, rMinY],
            [rMaxX, rMinY],
            [rMaxX, rMaxY],
            [rMinX, rMaxY],
            [rMinX, rMinY],
          ],
          pressure
        ),
      };
    }

    // Rotated 4-corner rectangle (edges orthogonal within +-28 deg)
    if (uniqueVerts.length === 4 && snapQuadCornerAngles(uniqueVerts)) {
      const v0 = uniqueVerts[0];
      const v1 = uniqueVerts[1];
      const angle = Math.atan2(v1[1] - v0[1], v1[0] - v0[0]);
      const degMod90 = Math.abs(((angle * 180) / Math.PI) % 90);
      const nearAxis = degMod90 <= 12 || Math.abs(degMod90 - 90) <= 12;
      if (nearAxis) {
        return {
          kind: "rectangle",
          points: interpolatePolygon(
            [
              [minX, minY],
              [maxX, minY],
              [maxX, maxY],
              [minX, maxY],
              [minX, minY],
            ],
            pressure
          ),
        };
      }
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      let minU = Infinity;
      let maxU = -Infinity;
      let minV = Infinity;
      let maxV = -Infinity;
      for (const [x, y] of uniqueVerts) {
        const u = (x - cx) * cosA + (y - cy) * sinA;
        const v = -(x - cx) * sinA + (y - cy) * cosA;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      const toWorld = (u: number, v: number): [number, number] => [
        cx + u * cosA - v * sinA,
        cy + u * sinA + v * cosA,
      ];
      const c0 = toWorld(minU, minV);
      return {
        kind: "rectangle",
        points: interpolatePolygon(
          [c0, toWorld(maxU, minV), toWorld(maxU, maxV), toWorld(minU, maxV), c0],
          pressure
        ),
      };
    }

    // Fallback loose circle/ellipse
    if (cv < 0.27) {
      const isCircle = rx / ry >= 0.84 && rx / ry <= 1.16;
      const radX = isCircle ? (rx + ry) / 2 : rx;
      const radY = isCircle ? (rx + ry) / 2 : ry;
      const count = 48;
      const circle: Point3[] = [];
      for (let i = 0; i <= count; i += 1) {
        const theta = (i / count) * Math.PI * 2;
        circle.push([
          Math.round((cx + radX * Math.cos(theta)) * 10) / 10,
          Math.round((cy + radY * Math.sin(theta)) * 10) / 10,
          pressure,
        ]);
      }
      return {
        kind: isCircle ? "circle" : "ellipse",
        points: circle,
      };
    }
  }

  // 3. Arrow detection: straight shaft ending with a short angled barb return
  const simplifiedOpen = rdpSimplify(points, Math.max(10, diag * 0.05));
  if (simplifiedOpen.length === 3 || simplifiedOpen.length === 4) {
    const p0 = simplifiedOpen[0];
    const tip = simplifiedOpen[1];
    const shaftLen = dist(p0[0], p0[1], tip[0], tip[1]);
    const barb1Len = dist(tip[0], tip[1], simplifiedOpen[2][0], simplifiedOpen[2][1]);
    if (shaftLen >= 48 && barb1Len >= 10 && barb1Len <= shaftLen * 0.42) {
      // Ensure shaft portion before tip is genuinely straight
      const tipIdx = points.findIndex(
        (pt) => dist(pt[0], pt[1], tip[0], tip[1]) <= Math.max(14, shaftLen * 0.08)
      );
      let maxShaftDev = 0;
      const checkEnd = tipIdx > 2 ? tipIdx : Math.floor(points.length * 0.65);
      for (let i = 0; i < checkEnd; i += 1) {
        const d = perpendicularDistance(
          points[i][0],
          points[i][1],
          p0[0],
          p0[1],
          tip[0],
          tip[1]
        );
        if (d > maxShaftDev) maxShaftDev = d;
      }
      if (maxShaftDev <= Math.max(14, shaftLen * 0.1)) {
        const [snappedTipX, snappedTipY] = snapEndpointHV(p0[0], p0[1], tip[0], tip[1], 6);
        const sLen = dist(p0[0], p0[1], snappedTipX, snappedTipY);
        const ux = (snappedTipX - p0[0]) / Math.max(1, sLen);
        const uy = (snappedTipY - p0[1]) / Math.max(1, sLen);
        const wingLen = Math.min(24, Math.max(12, sLen * 0.22));
        const angle = Math.atan2(uy, ux);
        const wingA: [number, number] = [
          snappedTipX - wingLen * Math.cos(angle - Math.PI / 5),
          snappedTipY - wingLen * Math.sin(angle - Math.PI / 5),
        ];
        const wingB: [number, number] = [
          snappedTipX - wingLen * Math.cos(angle + Math.PI / 5),
          snappedTipY - wingLen * Math.sin(angle + Math.PI / 5),
        ];
        return {
          kind: "arrow",
          points: [
            ...interpolateSegment(p0[0], p0[1], snappedTipX, snappedTipY, pressure, 12),
            ...interpolateSegment(snappedTipX, snappedTipY, wingA[0], wingA[1], pressure, 10).slice(1),
            ...interpolateSegment(wingA[0], wingA[1], snappedTipX, snappedTipY, pressure, 10).slice(1),
            ...interpolateSegment(snappedTipX, snappedTipY, wingB[0], wingB[1], pressure, 10).slice(1),
          ],
        };
      }
    }
  }

  return null;
}
