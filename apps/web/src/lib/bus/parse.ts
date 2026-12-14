import type { ArrivalSlot, RouteArrival, RouteStatus, Station } from "./types";

type Raw = Record<string, unknown>;

export class BusApiError extends Error {
  constructor(message: string, readonly code: number | null = null) {
    super(message);
  }
}

const num = (v: unknown): number | null => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => {
  const s = v == null ? "" : String(v).trim();
  return s ? s : null;
};
const asList = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : v && typeof v === "object" ? [v as Raw] : []);

// 결과 코드: 0 정상 · 4 결과 없음(빈 목록). 그 외(인증 실패 등)는 오류로 취급한다.
export function unwrap(json: unknown, listKey: string): Raw[] {
  const res = (json as { response?: Raw })?.response;
  const header = (res?.msgHeader ?? {}) as Raw;
  const code = num(header.resultCode);
  if (code === 4) return [];
  if (code !== 0) throw new BusApiError(String(header.resultMessage ?? "버스 API 응답 오류"), code);
  return asList(((res?.msgBody ?? {}) as Raw)[listKey]);
}

export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// 여러 지점 검색 결과를 합쳐 stationId 기준으로 중복 제거하고, 중심점 기준 반경 이내만 남긴다.
// distanceOf: 정류장 좌표 -> 기준까지 거리(m). 기준(아파트 경계)은 호출자가 정한다.
export function mergeStations(lists: Raw[][], distanceOf: (lat: number, lon: number) => number, radiusM: number): Station[] {
  const byId = new Map<number, Station>();
  for (const r of lists.flat()) {
    const id = num(r.stationId), lat = num(r.y), lon = num(r.x);
    if (id == null || lat == null || lon == null || byId.has(id)) continue;
    const distance = Math.round(distanceOf(lat, lon));
    if (distance > radiusM) continue;
    byId.set(id, { stationId: id, name: str(r.stationName) ?? "이름 없음", mobileNo: str(r.mobileNo) ?? "", latitude: lat, longitude: lon, distance });
  }
  return [...byId.values()].sort((a, b) => a.distance - b.distance);
}

function slot(r: Raw, n: 1 | 2): ArrivalSlot | null {
  const plateNo = str(r[`plateNo${n}`]);
  const sec = num(r[`predictTimeSec${n}`]);
  const min = num(r[`predictTime${n}`]);
  // 초 단위 값을 우선 사용하고, 없으면 분 단위를 초로 환산
  const seconds = sec ?? (min != null ? min * 60 : null);
  if (seconds == null && !plateNo) return null;
  return {
    seconds,
    stops: num(r[`locationNo${n}`]),
    crowded: num(r[`crowded${n}`]),
    plateNo,
    locationName: str(r[`stationNm${n}`]),
    stateCd: num(r[`stateCd${n}`]),
  };
}

// 도착시간 0 은 '곧 도착'일 수 있으므로 종료로 보지 않는다. 운행 종료는 flag 로만 판단한다.
export function parseRoute(r: Raw): RouteArrival | null {
  const routeId = num(r.routeId);
  if (routeId == null) return null;
  const flag = str(r.flag)?.toUpperCase() ?? null;
  const first = slot(r, 1), second = slot(r, 2);
  const status: RouteStatus =
    flag === "STOP" ? "ended" : flag === "WAIT" && !first ? "waiting" : first || second ? "running" : "none";
  return { routeId, routeName: str(r.routeName) ?? String(routeId), destName: str(r.routeDestName), flag, status, first, second };
}

export function parseArrivals(json: unknown): RouteArrival[] {
  const routes = unwrap(json, "busArrivalList").map(parseRoute).filter((x): x is RouteArrival => x != null);
  return routes.sort((a, b) => (a.first?.seconds ?? Infinity) - (b.first?.seconds ?? Infinity));
}
