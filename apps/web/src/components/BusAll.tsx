"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, RefreshCw } from "lucide-react";
import { StationBlock, hhmmss } from "@/components/BusParts";
import { sortByAlias } from "@/lib/bus/label";
import type { BusResponse } from "@/lib/bus/types";

const REFRESH_MS = 60 * 1000;

export function BusAll() {
  const [data, setData] = useState<BusResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/bus?limit=50", { cache: "no-store", signal });
      if (!res.ok) throw new Error(String(res.status));
      setData((await res.json()) as BusResponse);
      setFailed(false);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, REFRESH_MS);
    return () => { ctrl.abort(); clearInterval(t); };
  }, [load]);

  const message = failed
    ? (data ? "실시간 정보를 갱신하지 못해 마지막 정상 데이터를 표시합니다." : "버스 정보를 잠시 불러올 수 없습니다.")
    : data?.notice;

  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <Link href="/" className="inline-flex items-center gap-0.5 text-sm font-semibold text-brand-700 hover:text-brand-600">
          <ChevronLeft className="h-4 w-4" /> 홈으로
        </Link>
        <span className="flex items-center gap-1 text-xs tabular-nums text-slate-400">
          <RefreshCw className="h-3 w-3" />{data?.updatedAt ? `${hhmmss(data.updatedAt)} 기준` : "-"}
        </span>
      </div>
      {message && <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">{message}</div>}
      {loading && !data ? (
        <div className="animate-pulse space-y-3" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-xl bg-slate-100" />)}</div>
      ) : data?.stations.length ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {sortByAlias(data.stations, (s) => s.station).map((s) => <StationBlock key={s.station.stationId} s={s} all />)}
        </div>
      ) : !message ? (
        <p className="py-6 text-center text-sm text-slate-400">단지 경계 100m 이내 정류장 정보가 없습니다.</p>
      ) : null}
      <p className="mt-4 text-[11px] text-slate-400">출처: 경기도 버스도착정보 (공공데이터포털). 정류장별로 1분 캐시되며 실제 도착과 차이가 있을 수 있습니다.</p>
    </div>
  );
}