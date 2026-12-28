type Point3 = [number, number, number];

export type DetectedShapeKind =
  | "line"
  | "arrow"
  | "right-angle"
  | "rectangle"
  | "diamond"
  | "triangle"
  | "pentagon"
  | "hexagon"
  | "star"
  | "circle"
  | "ellipse";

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
 * if it cleanly fits. Returns null if the stroke looks like regular handwriting.
 */
function buildRegularPolygon(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  startAngle: number,
  pressure: number
): Point3[] {
  const verts: Array<[number, number]> = [];
  for (let i = 0; i < sides; i += 1) {
    const theta = startAngle + (i / sides) * Math.PI * 2;
    verts.push([cx + radius * Math.cos(theta), cy + radius * Math.sin(theta)]);
  }
  verts.push(verts[0]);
  return interpolatePolygon(verts, pressure);
}

function isConvexAndEvenPolygon(
  verts: Array<[number, number]>,
  cx: number,
  cy: number
): boolean {
  const n = verts.length;
  if (n < 5) return false;
  let sign = 0;
  let sumR = 0;
  const rs: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const p = verts[(i + n - 1) % n];
    const c = verts[i];
    const next = verts[(i + 1) % n];
    const cross = (c[0] - p[0]) * (next[1] - c[1]) - (c[1] - p[1]) * (next[0] - c[0]);
    if (Math.abs(cross) < 1e-2) return false;
    const curSign = cross > 0 ? 1 : -1;
    if (sign === 0) sign = curSign;
    else if (sign !== curSign) return false;
    const r = dist(cx, cy, c[0], c[1]);
    rs.push(r);
    sumR += r;
  }
  const meanR = sumR / n;
  if (meanR < 16) return false;
  const maxRelDev = Math.max(...rs.map((r) => Math.abs(r - meanR) / meanR));
  return maxRelDev <= 0.36;
}

function detectFivePointStar(
  points: Point3[],
  cx: number,
  cy: number,
  pressure: number
): { kind: "star"; points: Point3[] } | null {
  const n = points.length;
  if (n < 20) return null;
  const rs = points.map(([x, y]) => dist(cx, cy, x, y));
  const meanR = rs.reduce((a, b) => a + b, 0) / n;
  if (meanR < 18) return null;

  const peaks: Array<{ angle: number; r: number }> = [];
  const win = Math.max(2, Math.floor(n * 0.04));
  for (let i = 0; i < n; i += 1) {
    const r = rs[i];
    if (r < meanR * 1.16) continue;
    let isMax = true;
    for (let k = -win; k <= win; k += 1) {
      if (k === 0) continue;
      if (rs[(i + k + n) % n] > r) {
        isMax = false;
        break;
      }
    }
    if (!isMax) continue;
    const angle = Math.atan2(points[i][1] - cy, points[i][0] - cx);
    const dup = peaks.find((p) => {
      let diff = Math.abs(p.angle - angle);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      return diff < (38 * Math.PI) / 180;
    });
    if (!dup) {
      peaks.push({ angle, r });
    } else if (r > dup.r) {
      dup.angle = angle;
      dup.r = r;
    }
  }

  if (peaks.length !== 5) return null;
  peaks.sort((a, b) => a.angle - b.angle);
  for (let i = 0; i < 5; i += 1) {
    const next = peaks[(i + 1) % 5];
    let gap = next.angle - peaks[i].angle;
    if (gap <= 0) gap += Math.PI * 2;
    if (gap < (42 * Math.PI) / 180 || gap > (108 * Math.PI) / 180) {
      return null;
    }
  }

  const outerR = peaks.reduce((s, p) => s + p.r, 0) / 5;
  const innerR = outerR * 0.42;
  const startAngle = -Math.PI / 2;
  const verts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i += 1) {
    const theta = startAngle + (i / 10) * Math.PI * 2;
    const r = i % 2 === 0 ? outerR : innerR;
    verts.push([cx + r * Math.cos(theta), cy + r * Math.sin(theta)]);
  }
  verts.push(verts[0]);
  return {
    kind: "star",
    points: interpolatePolygon(verts, pressure),
  };
}

function isDiamondQuad(
  verts: Array<[number, number]>,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  cx: number,
  cy: number
): boolean {
  if (verts.length !== 4) return false;
  const boxW = maxX - minX;
  const boxH = maxY - minY;
  if (boxW < 28 || boxH < 28) return false;
  const tolX = Math.max(14, boxW * 0.24);
  const tolY = Math.max(14, boxH * 0.24);
  const targets: Array<[number, number]> = [
    [cx, minY],
    [maxX, cy],
    [cx, maxY],
    [minX, cy],
  ];
  const matched = targets.every(([tx, ty]) =>
    verts.some(([vx, vy]) => Math.abs(vx - tx) <= tolX && Math.abs(vy - ty) <= tolY)
  );
  if (matched) return true;

  // Fallback: 4 roughly equal sides with diagonals near horizontal/vertical
  const sides = [0, 1, 2, 3].map((i) =>
    dist(verts[i][0], verts[i][1], verts[(i + 1) % 4][0], verts[(i + 1) % 4][1])
  );
  const meanSide = sides.reduce((a, b) => a + b, 0) / 4;
  if (meanSide < 20) return false;
  const evenSides = sides.every((s) => Math.abs(s - meanSide) / meanSide <= 0.34);
  if (!evenSides) return false;
  const d0Angle = Math.abs(
    (Math.atan2(verts[2][1] - verts[0][1], verts[2][0] - verts[0][0]) * 180) / Math.PI
  );
  const d0NearHV = d0Angle <= 18 || Math.abs(d0Angle - 90) <= 18 || Math.abs(d0Angle - 180) <= 18;
  return d0NearHV && !snapQuadCornerAngles(verts);
}

function segmentMaxDev(points: Point3[], startIdx: number, endIdx: number): number {
  const a = points[startIdx];
  const b = points[endIdx];
  let maxD = 0;
  for (let i = startIdx + 1; i < endIdx; i += 1) {
    const d = perpendicularDistance(points[i][0], points[i][1], a[0], a[1], b[0], b[1]);
    if (d > maxD) maxD = d;
  }
  return maxD;
}

/**
 * Classifies a freehand stroke into a clean geometric primitive:
 * line, arrow, right-angle, rectangle/square, diamond, triangle, pentagon, hexagon, star, or circle/ellipse.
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

    // 5-Point Star detection (self-crossing or scalloped closed outline)
    const starSnap = detectFivePointStar(points, cx, cy, pressure);
    if (starSnap) {
      return starSnap;
    }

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

    // Diamond detection before rectangle so rotated rhombuses snap cleanly
    if (uniqueVerts.length === 4 && isDiamondQuad(uniqueVerts, minX, minY, maxX, maxY, cx, cy)) {
      return {
        kind: "diamond",
        points: interpolatePolygon(
          [
            [cx, minY],
            [maxX, cy],
            [cx, maxY],
            [minX, cy],
            [cx, minY],
          ],
          pressure
        ),
      };
    }

    // Regular Pentagon / Hexagon
    if (
      (uniqueVerts.length === 5 || uniqueVerts.length === 6) &&
      diag >= 48 &&
      isConvexAndEvenPolygon(uniqueVerts, cx, cy)
    ) {
      const avgPolyR =
        uniqueVerts.reduce((acc, [vx, vy]) => acc + dist(cx, cy, vx, vy), 0) /
        uniqueVerts.length;
      const firstAngle = Math.atan2(
        uniqueVerts[0][1] - cy,
        uniqueVerts[0][0] - cx
      );
      return {
        kind: uniqueVerts.length === 5 ? "pentagon" : "hexagon",
        points: buildRegularPolygon(
          cx,
          cy,
          avgPolyR,
          uniqueVerts.length,
          firstAngle,
          pressure
        ),
      };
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

  // 3. Forgiving Arrow detection (handles 1-barb or 2-barb strokes drawn continuously)
  const simplifiedOpen = rdpSimplify(points, Math.max(8, diag * 0.045));
  if (simplifiedOpen.length >= 3 && simplifiedOpen.length <= 5) {
    const p0 = simplifiedOpen[0];
    let tipIdxInSimpl = 1;
    let tipDist = 0;
    for (let i = 1; i < simplifiedOpen.length - 1; i += 1) {
      const d = dist(p0[0], p0[1], simplifiedOpen[i][0], simplifiedOpen[i][1]);
      if (d > tipDist) {
        tipDist = d;
        tipIdxInSimpl = i;
      }
    }
    const tip = simplifiedOpen[tipIdxInSimpl];
    const shaftLen = dist(p0[0], p0[1], tip[0], tip[1]);
    const nextAfterTip = simplifiedOpen[tipIdxInSimpl + 1];
    const barb1Len = nextAfterTip
      ? dist(tip[0], tip[1], nextAfterTip[0], nextAfterTip[1])
      : 0;

    if (shaftLen >= 34 && barb1Len >= 8 && barb1Len <= shaftLen * 0.46) {
      const tipRawIdx = points.findIndex(
        (pt) => dist(pt[0], pt[1], tip[0], tip[1]) <= Math.max(14, shaftLen * 0.09)
      );
      const checkEnd = tipRawIdx > 2 ? tipRawIdx : Math.floor(points.length * 0.65);
      const maxShaftDev = segmentMaxDev(points, 0, Math.min(points.length - 1, checkEnd));

      const sUx = (tip[0] - p0[0]) / Math.max(1, shaftLen);
      const sUy = (tip[1] - p0[1]) / Math.max(1, shaftLen);
      const bUx = (nextAfterTip[0] - tip[0]) / Math.max(1, barb1Len);
      const bUy = (nextAfterTip[1] - tip[1]) / Math.max(1, barb1Len);
      // Barb should turn back toward the shaft start (acute arrowhead angle)
      const turnsBack = sUx * bUx + sUy * bUy < -0.15;

      if (turnsBack && maxShaftDev <= Math.max(18, shaftLen * 0.14)) {
        const [snappedTipX, snappedTipY] = snapEndpointHV(p0[0], p0[1], tip[0], tip[1], 6);
        const sLen = dist(p0[0], p0[1], snappedTipX, snappedTipY);
        const angle = Math.atan2(snappedTipY - p0[1], snappedTipX - p0[0]);
        const wingLen = Math.min(26, Math.max(12, sLen * 0.22));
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

  // 4. Right-angle (L-connector) detection for diagrams and flow lines
  if (simplifiedOpen.length === 3) {
    const a = simplifiedOpen[0];
    const corner = simplifiedOpen[1];
    const b = simplifiedOpen[2];
    const leg1 = dist(a[0], a[1], corner[0], corner[1]);
    const leg2 = dist(corner[0], corner[1], b[0], b[1]);
    if (leg1 >= 28 && leg2 >= 28) {
      const v1x = a[0] - corner[0];
      const v1y = a[1] - corner[1];
      const v2x = b[0] - corner[0];
      const v2y = b[1] - corner[1];
      const cosA = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (leg1 * leg2)));
      const deg = (Math.acos(cosA) * 180) / Math.PI;
      if (Math.abs(deg - 90) <= 22) {
        let cornerIdx = 1;
        let bestCornerDist = Infinity;
        for (let i = 1; i < points.length - 1; i += 1) {
          const d = dist(points[i][0], points[i][1], corner[0], corner[1]);
          if (d < bestCornerDist) {
            bestCornerDist = d;
            cornerIdx = i;
          }
        }
        const dev1 = segmentMaxDev(points, 0, cornerIdx);
        const dev2 = segmentMaxDev(points, cornerIdx, points.length - 1);
        if (
          dev1 <= Math.max(12, leg1 * 0.12) &&
          dev2 <= Math.max(12, leg2 * 0.12)
        ) {
          const [scx, scy] = snapEndpointHV(a[0], a[1], corner[0], corner[1], 14);
          const l1 = dist(a[0], a[1], scx, scy);
          const u1x = (scx - a[0]) / Math.max(1, l1);
          const u1y = (scy - a[1]) / Math.max(1, l1);
          // Perpendicular unit vector oriented toward drawn endpoint b
          let pnx = -u1y;
          let pny = u1x;
          const dotB = (b[0] - scx) * pnx + (b[1] - scy) * pny;
          if (dotB < 0) {
            pnx = -pnx;
            pny = -pny;
          }
          const projLen = Math.max(24, Math.abs(dotB));
          const endX = scx + pnx * projLen;
          const endY = scy + pny * projLen;
          return {
            kind: "right-angle",
            points: interpolatePolygon(
              [
                [a[0], a[1]],
                [scx, scy],
                [endX, endY],
              ],
              pressure
            ),
          };
        }
      }
    }
  }

  return null;
}
