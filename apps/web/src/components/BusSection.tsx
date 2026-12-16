"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ChevronUp, MapPin, RefreshCw } from "lucide-react";
import { SectionCard } from "@/components/ui";
import { CompactRow, hhmmss } from "@/components/BusParts";
import { sortByAlias, stationLabel, tabNames } from "@/lib/bus/label";
import type { BusTabResponse, Station, StationArrivals } from "@/lib/bus/types";

const REFRESH_MS = 60 * 1000; // 선택한 정류장만 60초 간격으로 갱신
const STORE_KEY = "bus:station";
const ROUTES_COLLAPSED = 6;

export function BusSection() {
  const [ready, setReady] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [list, setList] = useState<Station[]>([]);
  const [byId, setById] = useState<Record<number, StationArrivals>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const lastFetch = useRef<Record<number, number>>({});
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const v = Number(localStorage.getItem(STORE_KEY));
      if (Number.isFinite(v) && v > 0) setSel(v);
    } catch { /* 저장소 사용 불가 시 가장 가까운 정류장 */ }
    setReady(true);
  }, []);

  const load = useCallback(async (id: number | null, force: boolean, signal?: AbortSignal) => {
    // 최근 60초 이내 조회한 정류장은 다시 호출하지 않는다(탭 전환 시 중복 호출 방지)
    if (!force && id != null && Date.now() - (lastFetch.current[id] ?? 0) < REFRESH_MS) { setLoading(false); return; }
    try {
      const res = await fetch(`/api/bus?tab=1${id != null ? `&station=${id}` : ""}`, { cache: "no-store", signal });
      if (!res.ok) throw new Error(String(res.status));
      const d = (await res.json()) as BusTabResponse;
      setList(d.list);
      setNotice(d.notice);
      setFailed(false);
      if (d.selected) {
        const sid = d.selected.station.stationId;
        lastFetch.current[sid] = Date.now();
        setById((m) => ({ ...m, [sid]: d.selected as StationArrivals }));
        setSel((cur) => (cur === sid ? cur : sid)); // 저장된 정류장이 없어지면 가장 가까운 정류장
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setFailed(true); // 오류 시 마지막 정상 데이터 유지
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    void load(sel, false, ctrl.signal);
    // 탭이 숨겨진 동안에는 호출을 쉰다
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(sel, true); }, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void load(sel, false); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { ctrl.abort(); clearInterval(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [ready, sel, load]);

  useEffect(() => {
    tabsRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [sel, list.length]);

  function choose(id: number) {
    setSel(id);
    setShowAll(false);
    try { localStorage.setItem(STORE_KEY, String(id)); } catch { /* 무시 */ }
  }

  const names = tabNames(list);
  const cur = sel != null ? byId[sel] : undefined;
  const updatedAt = cur?.fetchedAt ?? null;
  const routes = cur ? (showAll ? cur.routes : cur.routes.slice(0, ROUTES_COLLAPSED)) : [];
  const label = cur ? stationLabel(cur.station) : null;
  const message = failed
    ? (cur ? "실시간 정보를 갱신하지 못해 마지막 정상 데이터를 표시합니다." : "버스 정보를 잠시 불러올 수 없습니다. 잠시 후 다시 시도됩니다.")
    : notice;

  return (
    <SectionCard title="우리 아파트 버스">
      <div className="-mt-1 mb-3 flex items-center justify-between gap-2 text-xs text-slate-400">
        <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> 단지 경계 100m 이내</span>
        <span className="flex items-center gap-1 tabular-nums"><RefreshCw className="h-3 w-3" />{updatedAt ? `${hhmmss(updatedAt)} 기준` : "-"}</span>
      </div>

      {loading && !list.length ? (
        <div className="animate-pulse space-y-3" aria-busy="true" aria-label="버스 정보 불러오는 중">
          <div className="flex gap-2">{[0, 1, 2].map((i) => <div key={i} className="h-8 w-24 rounded-full bg-slate-100" />)}</div>
          {[0, 1, 2, 3].map((j) => <div key={j} className="h-11 rounded-lg bg-slate-100" />)}
        </div>
      ) : (
        <>
          {list.length > 0 && (
            <div ref={tabsRef} role="tablist" aria-label="주변 정류장" className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {sortByAlias(list, (s) => s).map((s) => {
                const on = s.stationId === sel;
                return (
                  <button key={s.stationId} role="tab" aria-selected={on} onClick={() => choose(s.stationId)}
                    className={`max-w-[11rem] shrink-0 truncate whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                    {names.get(s.stationId)}
                  </button>
                );
              })}
            </div>
          )}

          {message && <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">{message}</div>}

          {cur && label && (
            <>
              <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
                <h3 className="text-sm font-bold text-slate-900">{label.title}</h3>
                <span className="text-xs text-slate-400">{label.hint}{cur.station.mobileNo && ` · ${cur.station.mobileNo}`}</span>
              </div>
              {cur.error ? (
                <p className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-400">이 정류장의 도착정보를 불러오지 못했습니다.</p>
              ) : routes.length ? (
                <ul className="space-y-1.5">{routes.map((r) => <CompactRow key={r.routeId} r={r} />)}</ul>
              ) : (
                <p className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-400">운행 중인 버스 정보가 없습니다.</p>
              )}
              {cur.routes.length > ROUTES_COLLAPSED && (
                <button onClick={() => setShowAll((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800">
                  {showAll ? <>접기 <ChevronUp className="h-3.5 w-3.5" /></> : <>노선 {cur.routes.length - ROUTES_COLLAPSED}개 더보기 <ChevronDown className="h-3.5 w-3.5" /></>}
                </button>
              )}
            </>
          )}
        </>
      )}

      <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[11px] leading-snug text-slate-400">출처: 경기도 버스도착정보 · 약 1분 간격 갱신</p>
        <Link href="/bus" className="inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold text-brand-700 hover:text-brand-600">
          주변 정류장 전체보기 <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </SectionCard>
  );
}