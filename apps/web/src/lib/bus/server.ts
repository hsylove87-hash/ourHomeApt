import "server-only";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { booleanPointInPolygon } from "@turf/boolean-point-in-polygon";
import { point, polygon } from "@turf/helpers";
import { distanceToBoundaryM, loadBoundary } from "@/lib/geofence";
import { BusApiError, mergeStations, parseArrivals, unwrap } from "./parse";
import type { BusResponse, BusTabResponse, RouteArrival, Station, StationArrivals } from "./types";

const BASE = "https://apis.data.go.kr/6410000";
// 광명자이더샵포레나 단지 경계(apartment-boundary.geojson) 중심점. 사용자 GPS 는 검색 기준으로 쓰지 않는다.
export const COMPLEX_CENTER = { latitude: 37.4889, longitude: 126.8641 } as const;
const RADIUS_M = 100; // 아파트 경계(geojson)로부터의 최대 거리
const SEARCH_OFFSET_M = 300; // 주변정류소 API 검색 범위 보완용 보조 검색 지점 거리

const STATION_TTL_MS = 7 * 24 * 3600 * 1000;
const ARRIVAL_TTL_MS = 60 * 1000; // 같은 정류장은 60초 안에 재호출하지 않는다
const DAILY_LIMIT = Number(process.env.BUS_DAILY_CALL_LIMIT ?? 900); // 개발계정 일일 한도(1,000건 가정) 여유분
const FILE_CACHE = path.join(os.tmpdir(), "our-apt-bus-stations-v2.json");

const serviceKey = () => {
  const k = process.env.DATA_GO_KR_SERVICE_KEY ?? "";
  return /%[0-9A-Fa-f]{2}/.test(k) ? decodeURIComponent(k) : k;
};

// ── 일일 호출 예산 ─────────────────────────────────────────────
const kstDay = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const budget = { day: kstDay(), used: 0 };
function spend(): boolean {
  if (budget.day !== kstDay()) { budget.day = kstDay(); budget.used = 0; }
  if (budget.used >= DAILY_LIMIT) return false;
  budget.used++;
  return true;
}

async function call(service: string, op: string, params: Record<string, string | number>): Promise<unknown> {
  const key = serviceKey();
  if (!key) throw new BusApiError("버스 API 인증키가 설정되지 않았습니다.", null);
  if (!spend()) throw new BusApiError("오늘의 버스 API 호출 한도에 도달했습니다.", -1);
  const q = new URLSearchParams({ serviceKey: key, format: "json", ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) });
  const res = await fetch(`${BASE}/${service}/v2/${op}?${q}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new BusApiError(`버스 API HTTP ${res.status}`, res.status);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    // 인증 실패 등은 XML/텍스트로 내려오는 경우가 있다
    throw new BusApiError("버스 API 응답을 해석할 수 없습니다. 인증키 승인 상태를 확인하세요.", null);
  }
}

// ── 정류장 목록: 중심 + 동서남북 보조 지점으로 검색해 합치고 장기 캐싱 ──────────
let stationCache: { at: number; list: Station[] } | null = null;
let stationInflight: Promise<Station[]> | null = null;

function offset(dNorthM: number, dEastM: number) {
  const lat = COMPLEX_CENTER.latitude + dNorthM / 111320;
  const lon = COMPLEX_CENTER.longitude + dEastM / (111320 * Math.cos((COMPLEX_CENTER.latitude * Math.PI) / 180));
  return { x: lon.toFixed(6), y: lat.toFixed(6) };
}

async function searchStations(): Promise<Station[]> {
  const o = SEARCH_OFFSET_M;
  const points = [offset(0, 0), offset(o, 0), offset(-o, 0), offset(0, o), offset(0, -o), offset(o, o), offset(o, -o), offset(-o, o), offset(-o, -o)];
  const lists = await Promise.all(points.map(async (p) => unwrap(await call("busstationservice", "getBusStationAroundListv2", p), "busStationAroundList")));
  const rings = loadBoundary();
  if (!rings) throw new BusApiError("아파트 경계 데이터를 읽을 수 없습니다.", null);
  // 경계 안쪽은 0m, 바깥쪽은 경계선까지의 최단거리
  const fromBoundary = (lat: number, lon: number) =>
    rings.some((r) => booleanPointInPolygon(point([lon, lat]), polygon([r]))) ? 0 : distanceToBoundaryM(lon, lat, rings);
  return mergeStations(lists, fromBoundary, RADIUS_M);
}

export async function getStations(): Promise<Station[]> {
  if (stationCache && Date.now() - stationCache.at < STATION_TTL_MS) return stationCache.list;
  if (!stationCache) {
    try {
      const f = JSON.parse(fs.readFileSync(FILE_CACHE, "utf8")) as { at: number; list: Station[] };
      if (Array.isArray(f.list) && f.list.length) stationCache = f;
      if (stationCache && Date.now() - stationCache.at < STATION_TTL_MS) return stationCache.list;
    } catch { /* 파일 캐시 없음 */ }
  }
  stationInflight ??= searchStations().finally(() => { stationInflight = null; });
  try {
    const list = await stationInflight;
    if (list.length) {
      stationCache = { at: Date.now(), list };
      try { fs.writeFileSync(FILE_CACHE, JSON.stringify(stationCache)); } catch { /* 캐시 파일 저장 실패 무시 */ }
    }
    return list;
  } catch (e) {
    if (stationCache) return stationCache.list; // 만료됐더라도 갱신 실패 시 이전 목록 사용
    throw e;
  }
}

// ── 도착정보: 정류장별 60초 캐시 + 진행 중 요청 공유 + 실패 시 마지막 정상 데이터 ─────────
type ArrivalEntry = { at: number; routes: RouteArrival[] };
const arrivalCache = new Map<number, ArrivalEntry>();
const arrivalInflight = new Map<number, Promise<void>>();
const arrivalError = new Map<number, string>();

function refresh(stationId: number): Promise<void> {
  let p = arrivalInflight.get(stationId);
  if (!p) {
    p = call("busarrivalservice", "getBusArrivalListv2", { stationId })
      .then((json) => { arrivalCache.set(stationId, { at: Date.now(), routes: parseArrivals(json) }); arrivalError.delete(stationId); })
      .catch((e: unknown) => { arrivalError.set(stationId, e instanceof Error ? e.message : "버스 도착정보 조회 실패"); })
      .finally(() => { arrivalInflight.delete(stationId); });
    arrivalInflight.set(stationId, p);
  }
  return p;
}

async function stationArrivals(station: Station): Promise<StationArrivals> {
  const hit = arrivalCache.get(station.stationId);
  if (!hit || Date.now() - hit.at >= ARRIVAL_TTL_MS) await refresh(station.stationId);
  const cur = arrivalCache.get(station.stationId);
  const error = arrivalError.get(station.stationId) ?? null;
  return {
    station,
    routes: cur?.routes ?? [],
    fetchedAt: cur ? new Date(cur.at).toISOString() : null,
    stale: !!cur && !!error,
    error: cur ? null : error,
  };
}

export async function getBusArrivals(limit: number): Promise<BusResponse> {
  let all: Station[];
  try {
    all = await getStations();
  } catch (e) {
    return { stations: [], totalStations: 0, updatedAt: null, notice: e instanceof Error ? e.message : "정류장 정보를 불러오지 못했습니다." };
  }
  const shown = all.slice(0, Math.max(1, Math.min(limit, all.length)));
  const stations = await Promise.all(shown.map(stationArrivals));
  const times = stations.map((s) => s.fetchedAt).filter((t): t is string => !!t).sort();
  const failed = stations.filter((s) => s.error);
  const notice = !all.length
    ? "단지 경계 100m 이내 정류장이 없습니다."
    : failed.length === stations.length
      ? failed[0].error
      : stations.some((s) => s.stale) ? "일부 정류장은 최신 조회에 실패해 마지막 정상 데이터를 표시합니다." : null;
  return { stations, totalStations: all.length, updatedAt: times[0] ?? null, notice };
}

// 탭 선택용: 목록은 캐시된 정류장 정보, 도착정보는 선택한 정류장 1곳만 조회(서버 60초 캐시 공유)
export async function getBusTab(stationId: number | null): Promise<BusTabResponse> {
  let list: Station[];
  try {
    list = await getStations();
  } catch (e) {
    return { list: [], selected: null, updatedAt: null, notice: e instanceof Error ? e.message : "정류장 정보를 불러오지 못했습니다." };
  }
  if (!list.length) return { list, selected: null, updatedAt: null, notice: "단지 경계 100m 이내 정류장이 없습니다." };
  const target = list.find((s) => s.stationId === stationId) ?? list[0];
  const selected = await stationArrivals(target);
  const notice = selected.error ?? (selected.stale ? "최신 조회에 실패해 마지막 정상 데이터를 표시합니다." : null);
  return { list, selected, updatedAt: selected.fetchedAt, notice };
}

export const busBudget = () => ({ ...budget, limit: DAILY_LIMIT });
