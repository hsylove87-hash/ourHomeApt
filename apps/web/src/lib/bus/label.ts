import type { Station } from "./types";

// 단지 경계(apartment-boundary.geojson) 중심. 정류장이 단지 어느 쪽에 있는지 계산하는 기준이다.
const CENTER = { latitude: 37.4889, longitude: 126.8641 };
const DIRS = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"] as const;

// 입주민이 알아보기 쉬운 표기를 직접 지정하려면 stationId 로 추가한다.
// 예) 213000266: { title: "정문(1번 게이트) 앞", hint: "포레나 1단지" }
export const STATION_OVERRIDES: Record<number, { title?: string; hint?: string }> = {};

export function directionFromComplex(lat: number, lon: number): string {
  const dy = (lat - CENTER.latitude) * 111320;
  const dx = (lon - CENTER.longitude) * 111320 * Math.cos((CENTER.latitude * Math.PI) / 180);
  const deg = (Math.atan2(dx, dy) * 180) / Math.PI; // 북쪽 0°, 시계 방향
  return DIRS[Math.round(((deg + 360) % 360) / 45) % 8];
}

// 공공 API 정류장명 + 단지 기준 위치(방위·경계로부터 거리)로 읽기 쉬운 이름을 만든다.
export function stationLabel(s: Pick<Station, "stationId" | "name" | "latitude" | "longitude" | "distance">) {
  const o = STATION_OVERRIDES[s.stationId];
  const base = s.name.replace(/^\(임시\)/, "").trim();
  const dir = directionFromComplex(s.latitude, s.longitude);
  const title = o?.title ?? (base.includes("광명자이더샵포레나") ? base : `${base} 앞`);
  const place = s.distance <= 0 ? `단지 내 ${dir}쪽` : `단지 ${dir}쪽 · 경계에서 ${s.distance}m`;
  return { title, hint: o?.hint ?? place };
}

// 탭에 쓰는 짧은 이름. 같은 이름의 정류장(양방향)은 단지 기준 방위로 구분한다.
export function tabNames(list: Station[]): Map<number, string> {
  const short = (n: string) => n.replace(/^\(임시\)/, "").replace("광명자이더샵포레나", "포레나 ").trim();
  const count = new Map<string, number>();
  for (const s of list) count.set(short(s.name), (count.get(short(s.name)) ?? 0) + 1);
  return new Map(list.map((s) => {
    const n = short(s.name);
    return [s.stationId, (count.get(n) ?? 0) > 1 ? `${n} (${directionFromComplex(s.latitude, s.longitude)})` : n];
  }));
}