import type { Station } from "./types";

// 단지 경계(apartment-boundary.geojson) 중심. 정류장이 단지 어느 쪽에 있는지 계산하는 기준이다.
const CENTER = { latitude: 37.4889, longitude: 126.8641 };
const DIRS = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"] as const;

// 입주민이 알아보기 쉬운 표기를 직접 지정하려면 stationId 로 추가한다.
// 예) 213000266: { title: "정문(1번 게이트) 앞", hint: "포레나 1단지" }
export const STATION_OVERRIDES: Record<number, { title?: string; hint?: string }> = {};

// 입주민용 축약 별칭. 키는 정류소 번호(mobileNo). 화면 표시 전용이며 API 호출·원본 데이터에는 쓰지 않는다.
export const STATION_ALIASES: Record<string, string> = {
  "14262": "2단지 1G",
  "14263": "1단지 1G",
  "14298": "1단지 2G",
  "14287": "1단지 2G 건너편",
  "14100": "2단지 과일",
  "14099": "2단지 메가커피",
};

export const stationAlias = (s: Pick<Station, "mobileNo">): string | undefined => STATION_ALIASES[s.mobileNo];

// 별칭이 있는 정류장을 번호순으로 앞에 두고, 나머지는 기존 순서(가까운 순)를 유지한다.
export function sortByAlias<T>(items: T[], get: (x: T) => Pick<Station, "mobileNo">): T[] {
  const aliased = items.filter((x) => stationAlias(get(x))).sort((a, b) => Number(get(a).mobileNo) - Number(get(b).mobileNo));
  return [...aliased, ...items.filter((x) => !stationAlias(get(x)))];
}

export function directionFromComplex(lat: number, lon: number): string {
  const dy = (lat - CENTER.latitude) * 111320;
  const dx = (lon - CENTER.longitude) * 111320 * Math.cos((CENTER.latitude * Math.PI) / 180);
  const deg = (Math.atan2(dx, dy) * 180) / Math.PI; // 북쪽 0°, 시계 방향
  return DIRS[Math.round(((deg + 360) % 360) / 45) % 8];
}

// 공공 API 정류장명 + 단지 기준 위치(방위·경계로부터 거리)로 읽기 쉬운 이름을 만든다.
export function stationLabel(s: Pick<Station, "stationId" | "mobileNo" | "name" | "latitude" | "longitude" | "distance">) {
  const o = STATION_OVERRIDES[s.stationId];
  const base = s.name.replace(/^\(임시\)/, "").trim();
  const dir = directionFromComplex(s.latitude, s.longitude);
  const title = o?.title ?? stationAlias(s) ?? (base.includes("광명자이더샵포레나") ? base : `${base} 앞`);
  const place = s.distance <= 0 ? `단지 내 ${dir}쪽` : `단지 ${dir}쪽 · 경계에서 ${s.distance}m`;
  return { title, hint: o?.hint ?? place };
}

// 탭에 쓰는 짧은 이름. 같은 이름의 정류장(양방향)은 단지 기준 방위로 구분한다.
export function tabNames(list: Station[]): Map<number, string> {
  const short = (n: string) => n.replace(/^\(임시\)/, "").replace("광명자이더샵포레나", "포레나 ").trim();
  const count = new Map<string, number>();
  for (const s of list) count.set(short(s.name), (count.get(short(s.name)) ?? 0) + 1);
  return new Map(list.map((s) => {
    const alias = stationAlias(s);
    if (alias) return [s.stationId, alias];
    const n = short(s.name);
    return [s.stationId, (count.get(n) ?? 0) > 1 ? `${n} (${directionFromComplex(s.latitude, s.longitude)})` : n];
  }));
}