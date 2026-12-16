"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { fmtMan, type AreaSummary } from "@/lib/realestate";

export function HomeRealEstateCard({
  areas,
  defaultArea,
}: {
  areas: AreaSummary[];
  defaultArea: string | null;
}) {
  const [selected, setSelected] = useState<string>(defaultArea ?? areas[0]?.area ?? "");
  const cur = areas.find((a) => a.area === selected) ?? areas[0] ?? null;

  return (
    <section className="card p-5 sm:p-6">
      {/* 헤더: 왼쪽 제목, 오른쪽 평형 선택 버튼 (모바일에서는 자연스럽게 줄바꿈) */}
      <div className="mb-4 flex flex-col gap-3 border-b border-slate-100 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[15px] font-bold text-slate-900">
            <span className="h-3.5 w-1 rounded-full bg-ember-500" />
            부동산 시세 요약
          </h2>
          <Link
            href="/realestate"
            className="flex items-center text-xs font-semibold text-brand-600 hover:text-brand-800 sm:hidden"
          >
            더보기 <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {areas.map((a) => {
            const active = a.area === cur?.area;
            return (
              <button
                key={a.area}
                type="button"
                aria-pressed={active}
                onClick={() => setSelected(a.area)}
                className={`h-8 min-w-[3.25rem] rounded-lg px-2.5 text-xs font-semibold transition ${
                  active
                    ? "bg-brand-600 text-white shadow-sm ring-1 ring-brand-600"
                    : "bg-slate-50 text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {a.area}㎡
              </button>
            );
          })}
          <Link
            href="/realestate"
            className="ml-1 hidden items-center text-xs font-semibold text-brand-600 hover:text-brand-800 sm:inline-flex"
          >
            더보기 <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {!cur ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-400">
          수집된 매매 실거래 데이터가 아직 없습니다.
        </div>
      ) : (
        <>
          {/* 2열 × 2행 지표 카드 */}
          <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
            {/* ① 최근 매매 실거래가 */}
            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="flex items-center justify-between gap-1 text-xs text-slate-500">
                <span>최근 매매 실거래가</span>
                {cur.latestType === "presale" && (
                  <span className="rounded bg-ember-50 px-1.5 py-0.5 text-[10px] font-semibold text-ember-700">분양권</span>
                )}
              </div>
              <div className="mt-1.5 font-serif text-lg font-bold tabular-nums text-slate-900 sm:text-xl">
                {cur.latestPrice != null ? fmtMan(cur.latestPrice) : "데이터 부족"}
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-slate-400">
                {cur.latestDate ? `${cur.latestDate.replace(/-/g, ".")} 계약` : "거래 이력 없음"}
              </div>
            </div>

            {/* ② 최근 3개월 가격 변동률 (중위값 기준) */}
            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="text-xs text-slate-500">최근 3개월 변동률</div>
              {cur.changePct != null ? (
                <div
                  className={`mt-1.5 font-serif text-lg font-bold tabular-nums sm:text-xl ${
                    cur.changePct > 0 ? "text-red-600" : cur.changePct < 0 ? "text-sky-700" : "text-slate-800"
                  }`}
                >
                  {cur.changePct > 0 ? "▲" : cur.changePct < 0 ? "▼" : ""} {Math.abs(cur.changePct)}%
                </div>
              ) : (
                <div className="mt-1.5 text-base font-bold text-slate-400 sm:text-lg">데이터 부족</div>
              )}
              <div className="mt-1 text-[11px] text-slate-400">
                {cur.changePct != null ? "중위값 · 직전 3개월 대비" : "비교할 3개월 거래 부족"}
              </div>
            </div>

            {/* ③ 최근 3개월 거래량 */}
            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="text-xs text-slate-500">최근 3개월 거래량</div>
              <div className="mt-1.5 font-serif text-lg font-bold tabular-nums text-slate-900 sm:text-xl">
                {cur.recent3mCount > 0 ? `${cur.recent3mCount}건` : "거래 없음"}
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-slate-400">
                직전 3개월 {cur.prev3mCount}건
                {cur.recent3mCount !== cur.prev3mCount && (
                  <span
                    className={`ml-1.5 font-semibold ${
                      cur.recent3mCount > cur.prev3mCount ? "text-brand-700" : "text-slate-500"
                    }`}
                  >
                    ({cur.recent3mCount > cur.prev3mCount ? "+" : ""}
                    {cur.recent3mCount - cur.prev3mCount}건)
                  </span>
                )}
              </div>
            </div>

            {/* ④ 최근 6개월 최고 실거래가 */}
            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="text-xs text-slate-500">최근 6개월 최고가</div>
              <div className="mt-1.5 font-serif text-lg font-bold tabular-nums text-slate-900 sm:text-xl">
                {cur.max6mPrice != null ? fmtMan(cur.max6mPrice) : "데이터 부족"}
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-slate-400">
                {cur.max6mDate ? `${cur.max6mDate.replace(/-/g, ".")} 계약` : "최근 6개월 거래 없음"}
              </div>
            </div>
          </div>

          <p className="mt-3 text-[11px] text-slate-400">
            전용 {cur.area}㎡ 기준 · 누적 {cur.totalCount}건{cur.hasPresale ? " (분양권전매 포함)" : ""}
          </p>
        </>
      )}
    </section>
  );
}
