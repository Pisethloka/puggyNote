type Point3 = [number, number, number];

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
export function detectAndSnapShape(points: Point3[]): Point3[] | null {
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

  // 1. Straight line check
  if (startEndDist >= 28 && totalLen <= startEndDist * 1.18) {
    let maxDev = 0;
    for (const pt of points) {
      const d = perpendicularDistance(pt[0], pt[1], start[0], start[1], end[0], end[1]);
      if (d > maxDev) maxDev = d;
    }
    if (maxDev <= Math.max(10, startEndDist * 0.085)) {
      return interpolateSegment(start[0], start[1], end[0], end[1], pressure);
    }
  }

  // 2. Closed shape check (circle/ellipse, triangle, rectangle)
  const closeThreshold = Math.max(32, diag * 0.26);
  if (startEndDist <= closeThreshold && totalLen >= diag * 1.8) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = Math.max(12, boxW / 2);
    const ry = Math.max(12, boxH / 2);

    // Ellipse/Circle test via normalized radius deviation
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

    // Also measure rectangle perimeter alignment
    let rectEdgeDistSum = 0;
    for (const [x, y] of points) {
      const dLeft = Math.abs(x - minX);
      const dRight = Math.abs(x - maxX);
      const dTop = Math.abs(y - minY);
      const dBot = Math.abs(y - maxY);
      rectEdgeDistSum += Math.min(dLeft, dRight, dTop, dBot);
    }
    const avgRectDist = rectEdgeDistSum / points.length;

    // Simplified vertices for triangle / polygon detection
    const closedPts: Point3[] = [...points, start];
    const simplified = rdpSimplify(closedPts, Math.max(12, diag * 0.06));
    const uniqueVerts =
      simplified.length > 2 &&
      dist(
        simplified[0][0],
        simplified[0][1],
        simplified[simplified.length - 1][0],
        simplified[simplified.length - 1][1]
      ) < closeThreshold
        ? simplified.slice(0, -1)
        : simplified;

    // Circle/ellipse wins if radial uniformity is tight and it's noticeably rounder than a rectangle
    if (cv < 0.21 && avgRectDist > Math.min(boxW, boxH) * 0.055) {
      const count = 40;
      const circle: Point3[] = [];
      for (let i = 0; i <= count; i += 1) {
        const theta = (i / count) * Math.PI * 2;
        circle.push([
          Math.round((cx + rx * Math.cos(theta)) * 10) / 10,
          Math.round((cy + ry * Math.sin(theta)) * 10) / 10,
          pressure,
        ]);
      }
      return circle;
    }

    // Rectangle wins if points closely hug bounding box edges
    if (avgRectDist <= Math.max(14, diag * 0.065) && boxW > 24 && boxH > 24) {
      const corners: Array<[number, number]> = [
        [minX, minY],
        [maxX, minY],
        [maxX, maxY],
        [minX, maxY],
        [minX, minY],
      ];
      const rect: Point3[] = [];
      for (let i = 0; i < corners.length - 1; i += 1) {
        const seg = interpolateSegment(
          corners[i][0],
          corners[i][1],
          corners[i + 1][0],
          corners[i + 1][1],
          pressure,
          14
        );
        rect.push(...(i === 0 ? seg : seg.slice(1)));
      }
      return rect;
    }

    // Triangle if simplified into 3 clear vertices
    if (uniqueVerts.length === 3 && diag >= 42) {
      const verts = [...uniqueVerts, uniqueVerts[0]];
      const tri: Point3[] = [];
      for (let i = 0; i < 3; i += 1) {
        const seg = interpolateSegment(
          verts[i][0],
          verts[i][1],
          verts[i + 1][0],
          verts[i + 1][1],
          pressure,
          14
        );
        tri.push(...(i === 0 ? seg : seg.slice(1)));
      }
      return tri;
    }

    // Fallback loose circle
    if (cv < 0.27) {
      const count = 40;
      const circle: Point3[] = [];
      for (let i = 0; i <= count; i += 1) {
        const theta = (i / count) * Math.PI * 2;
        circle.push([
          Math.round((cx + rx * Math.cos(theta)) * 10) / 10,
          Math.round((cy + ry * Math.sin(theta)) * 10) / 10,
          pressure,
        ]);
      }
      return circle;
    }
  }

  // 3. Arrow detection: mostly straight shaft ending with a short angled barb return
  const simplifiedOpen = rdpSimplify(points, Math.max(10, diag * 0.05));
  if (simplifiedOpen.length === 3 || simplifiedOpen.length === 4) {
    const p0 = simplifiedOpen[0];
    const tip = simplifiedOpen[1];
    const shaftLen = dist(p0[0], p0[1], tip[0], tip[1]);
    const barb1Len = dist(tip[0], tip[1], simplifiedOpen[2][0], simplifiedOpen[2][1]);
    if (shaftLen >= 42 && barb1Len >= 10 && barb1Len <= shaftLen * 0.42) {
      const ux = (tip[0] - p0[0]) / shaftLen;
      const uy = (tip[1] - p0[1]) / shaftLen;
      const wingLen = Math.min(24, Math.max(12, shaftLen * 0.22));
      const angle = Math.atan2(uy, ux);
      const wingA: [number, number] = [
        tip[0] - wingLen * Math.cos(angle - Math.PI / 5),
        tip[1] - wingLen * Math.sin(angle - Math.PI / 5),
      ];
      const wingB: [number, number] = [
        tip[0] - wingLen * Math.cos(angle + Math.PI / 5),
        tip[1] - wingLen * Math.sin(angle + Math.PI / 5),
      ];
      return [
        ...interpolateSegment(p0[0], p0[1], tip[0], tip[1], pressure, 12),
        ...interpolateSegment(tip[0], tip[1], wingA[0], wingA[1], pressure, 10).slice(1),
        ...interpolateSegment(wingA[0], wingA[1], tip[0], tip[1], pressure, 10).slice(1),
        ...interpolateSegment(tip[0], tip[1], wingB[0], wingB[1], pressure, 10).slice(1),
      ];
    }
  }

  return null;
}
