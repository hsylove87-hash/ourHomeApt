import { booleanPointInPolygon } from "@turf/boolean-point-in-polygon";
import { point, polygon } from "@turf/helpers";
import boundaryJson from "@/data/apartment-boundary.geojson";

export type GeoVerdict = "inside" | "outside" | "uncertain" | "invalid";

export type GeoResult = {
  verdict: GeoVerdict;
  distanceM?: number; // 경계선까지의 거리(m)
  reason?: string;
};

type Ring = [number, number][]; // [경도, 위도]

const isLonLat = (c: unknown): c is [number, number] =>
  Array.isArray(c) &&
  c.length >= 2 &&
  Number.isFinite(c[0]) &&
  Number.isFinite(c[1]) &&
  Math.abs(c[0] as number) <= 180 &&
  Math.abs(c[1] as number) <= 90;

// GeoJSON 에서 Polygon 외곽 링을 추출한다. 형식이 올바르지 않으면 null (Fail-Closed).
export function loadBoundary(data: unknown = boundaryJson): Ring[] | null {
  try {
    const fc = data as { type?: string; features?: { geometry?: { type?: string; coordinates?: unknown } }[] };
    if (fc?.type !== "FeatureCollection" || !Array.isArray(fc.features)) return null;
    const rings: Ring[] = [];
    for (const f of fc.features) {
      if (f?.geometry?.type !== "Polygon") continue;
      const ring = (f.geometry.coordinates as unknown[])?.[0];
      if (!Array.isArray(ring) || ring.length < 4 || !ring.every(isLonLat)) return null;
      const a = ring[0] as number[];
      const b = ring[ring.length - 1] as number[];
      if (a[0] !== b[0] || a[1] !== b[1]) return null; // 닫히지 않은 다각형
      rings.push(ring.map((c) => [c[0], c[1]] as [number, number]));
    }
    return rings.length ? rings : null;
  } catch {
    return null;
  }
}

// 점과 선분 사이 최단거리(m). 단지 규모에서는 평면 근사로 충분하다.
function distToSegmentM(p: [number, number], a: [number, number], b: [number, number]) {
  const kLat = 111_320;
  const kLon = 111_320 * Math.cos((p[1] * Math.PI) / 180);
  const ax = (a[0] - p[0]) * kLon, ay = (a[1] - p[1]) * kLat;
  const bx = (b[0] - p[0]) * kLon, by = (b[1] - p[1]) * kLat;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

export function distanceToBoundaryM(lon: number, lat: number, rings: Ring[]) {
  let min = Infinity;
  for (const r of rings)
    for (let i = 0; i < r.length - 1; i++) min = Math.min(min, distToSegmentM([lon, lat], r[i], r[i + 1]));
  return min;
}

/**
 * GPS 좌표가 단지 경계 안인지 판정한다.
 * - 경계까지의 거리가 GPS 오차(accuracy)보다 크면 inside/outside 확정
 * - 오차 반경이 경계와 겹치면 uncertain (재측정 안내)
 * - 좌표/경계 데이터 오류는 invalid (접속 불허)
 */
export function judgeLocation(
  latitude: number,
  longitude: number,
  accuracy: number,
  boundary: unknown = boundaryJson,
): GeoResult {
  if (!isLonLat([longitude, latitude])) return { verdict: "invalid", reason: "좌표 오류" };
  if (!Number.isFinite(accuracy) || accuracy < 0) return { verdict: "invalid", reason: "정확도 오류" };
  const rings = loadBoundary(boundary);
  if (!rings) return { verdict: "invalid", reason: "경계 데이터 오류" };

  try {
    const pt = point([longitude, latitude]);
    const isInside = rings.some((r) => booleanPointInPolygon(pt, polygon([r])));
    const distanceM = distanceToBoundaryM(longitude, latitude, rings);
    if (distanceM <= accuracy) return { verdict: "uncertain", distanceM };
    return { verdict: isInside ? "inside" : "outside", distanceM };
  } catch {
    return { verdict: "invalid", reason: "판정 오류" };
  }
}
