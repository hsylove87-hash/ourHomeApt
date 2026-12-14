// 경기도 버스도착정보 v2 (getBusArrivalListv2) 응답을 정규화한 타입과 순수 표시 로직

export type Station = {
  stationId: number;
  name: string;
  mobileNo: string;
  latitude: number;
  longitude: number;
  distance: number; // 아파트 경계(geojson)로부터의 최단거리(m), 경계 안쪽은 0
};

export type ArrivalSlot = {
  seconds: number | null; // 도착 예상시간(초)
  stops: number | null; // 남은 정류장 수
  crowded: number | null; // 1 여유 · 2 보통 · 3 혼잡 · 4 매우혼잡
  plateNo: string | null;
  locationName: string | null; // 버스 현재 위치 정류장명
  stateCd: number | null; // 0 교차로통과 · 1 정차 · 2 운행
};

export type RouteStatus = "running" | "waiting" | "ended" | "none";

export type RouteArrival = {
  routeId: number;
  routeName: string;
  destName: string | null;
  flag: string | null; // RUN/PASS 운행중 · WAIT 회차지대기 · STOP 운행종료
  status: RouteStatus;
  first: ArrivalSlot | null;
  second: ArrivalSlot | null;
};

export type StationArrivals = {
  station: Station;
  routes: RouteArrival[];
  fetchedAt: string | null; // 마지막 정상 조회시각 (ISO)
  stale: boolean; // 최신 갱신 실패로 이전 데이터를 보여주는 경우
  error: string | null;
};

export type BusResponse = {
  stations: StationArrivals[];
  totalStations: number;
  updatedAt: string | null;
  notice: string | null;
};

// 정류장 탭 화면용: 전체 정류장 목록(가까운 순) + 선택한 정류장 1곳의 도착정보
export type BusTabResponse = {
  list: Station[];
  selected: StationArrivals | null;
  updatedAt: string | null;
  notice: string | null;
};

export const IMMINENT_SEC = 180;

export type Urgency = "imminent" | "normal";

export const urgencyOf = (seconds: number | null): Urgency | null =>
  seconds == null ? null : seconds <= IMMINENT_SEC ? "imminent" : "normal";

export function arrivalText(seconds: number | null): string {
  if (seconds == null) return "정보 없음";
  if (seconds <= 60) return "1분 이내";
  return `${Math.round(seconds / 60)}분 후`;
}

export const CROWDED_LABEL: Record<number, string> = { 1: "여유", 2: "보통", 3: "혼잡", 4: "매우 혼잡" };

export function statusText(status: RouteStatus): string | null {
  if (status === "ended") return "운행 종료";
  if (status === "waiting") return "회차지 대기";
  if (status === "none") return "도착 정보 없음";
  return null;
}
