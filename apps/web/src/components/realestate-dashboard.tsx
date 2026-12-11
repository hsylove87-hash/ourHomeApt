"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Info } from "lucide-react";
import {
  TYPE_LABEL, areaTypes, fmtMan, inPeriod, jeonseRatio, monthlySeries, stats, txValue,
  type MonthlyMode, type Tx, type TxType,
} from "@/lib/realestate";

const COLORS = ["#2f7a5b", "#d9622b", "#c9a227", "#4b6a88", "#8b4a6b", "#7a7467"];
const axis = { fontSize: 12, fill: "#a39c8c" };
const PERIODS = [{ l: "3개월", v: 3 }, { l: "6개월", v: 6 }, { l: "12개월", v: 12 }, { l: "전체", v: 0 }];
const unit = (type: TxType, mode: MonthlyMode) => (type === "monthly" && mode === "rent" ? "월세(만원)" : type === "monthly" ? "보증금" : TYPE_LABEL[type]);

function Seg<T extends string | number>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { l: string; v: T }[] }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-sm">
      {options.map((o) => (
        <button key={String(o.v)} onClick={() => onChange(o.v)}
          className={`rounded-md px-3 py-1.5 font-medium transition ${o.v === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-200 px-4 text-center text-sm text-slate-400">{children}</div>
);

function Delta({ v }: { v: number | null }) {
  if (v == null) return <span className="text-slate-400">-</span>;
  return <span className={v > 0 ? "text-red-600" : v < 0 ? "text-blue-600" : "text-slate-500"}>{v > 0 ? "▲" : v < 0 ? "▼" : ""} {Math.abs(v)}%</span>;
}

export function Dashboard({ txs, collectedAt }: { txs: Tx[]; collectedAt: string | null }) {
  const counts = useMemo(() => {
    const c: Record<TxType, number> = { sale: 0, jeonse: 0, monthly: 0 };
    for (const t of txs) c[t.transaction_type]++;
    return c;
  }, [txs]);
  // 거래가 가장 많은 구분을 기본 선택
  const [type, setType] = useState<TxType>((Object.keys(counts) as TxType[]).sort((a, b) => counts[b] - counts[a])[0]);
  const [period, setPeriod] = useState(12);
  const [area, setArea] = useState("all");
  const [mode, setMode] = useState<MonthlyMode>("rent");

  const areas = useMemo(() => areaTypes(txs), [txs]);
  const scoped = useMemo(() => txs.filter((t) => inPeriod(t.contract_date, period || null) && (area === "all" || t.area_type === area)), [txs, period, area]);
  const rows = scoped.filter((t) => t.transaction_type === type);
  const st = stats(rows, mode);
  const ratio = jeonseRatio(scoped.filter((t) => t.transaction_type === "sale"), scoped.filter((t) => t.transaction_type === "jeonse"));
  const shownAreas = area === "all" ? areas.filter((a) => rows.some((t) => t.area_type === a)) : [area];
  const series = useMemo(() => monthlySeries(rows, shownAreas, mode), [rows, shownAreas, mode]);
  const cmpAreas = area === "all" ? areas : [area];
  const periodTx = txs.filter((t) => inPeriod(t.contract_date, period || null) && t.transaction_type === type);
  const cmp = cmpAreas.map((a) => {
    const s = stats(periodTx.filter((x) => x.area_type === a), mode);
    return { area: a, avg: s.avg, count: s.count, latest: s.latestValue, date: s.latest?.contract_date ?? null,
      max: s.max ? txValue(s.max, mode) : null, min: s.min ? txValue(s.min, mode) : null };
  });
  const recent = [...scoped].sort((a, b) => b.contract_date.localeCompare(a.contract_date)).slice(0, 15);

  if (!txs.length) {
    return (
      <div className="card p-8 text-center">
        <p className="font-semibold text-slate-800">아직 수집된 부동산 데이터가 없습니다.</p>
        <p className="mt-2 text-sm text-slate-500">관리자가 국토교통부 실거래가 수집을 실행하면 이 화면에 표시됩니다. 가상의 가격은 표시하지 않습니다.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <Seg value={type} onChange={setType} options={(["sale", "jeonse", "monthly"] as TxType[]).map((v) => ({ l: `${TYPE_LABEL[v]} ${counts[v]}건`, v }))} />
        {type === "monthly" && <Seg value={mode} onChange={setMode} options={[{ l: "월세금", v: "rent" }, { l: "보증금", v: "deposit" }]} />}
        <Seg value={period} onChange={setPeriod} options={PERIODS} />
        <select value={area} onChange={(e) => setArea(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
          <option value="all">전체 평형</option>
          {areas.map((a) => <option key={a} value={a}>전용 {a}㎡</option>)}
        </select>
      </div>

      <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          실거래가: 국토교통부 실거래가 공개시스템(공공데이터포털) 신고 자료{collectedAt ? ` · 마지막 수집 ${collectedAt.slice(0, 10)}` : ""}. 계약일 기준이며 신고 지연으로 최근 거래는 누락될 수 있습니다.
          거래가 없는 달은 보간하지 않고 비워 둡니다.
        </span>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card label={`최근 거래가 (${unit(type, mode)})`} value={fmtMan(st.latestValue)} note={st.latest ? `${st.latest.contract_date} · 전용 ${st.latest.area_type}㎡ ${st.latest.floor ?? "-"}층` : "거래 없음"} />
        <Card label="기간 평균" value={fmtMan(st.avg)} note={`${st.count}건`} />
        <Card label="최고가 / 최저가" value={`${fmtMan(st.max ? txValue(st.max, mode) : null)} / ${fmtMan(st.min ? txValue(st.min, mode) : null)}`}
          note={st.max && st.min ? `${st.max.contract_date} / ${st.min.contract_date}` : "거래 없음"} small />
        <div className="card p-4">
          <div className="text-xs text-slate-500">{TYPE_LABEL[type]} 가격 변동률</div>
          <div className="mt-1.5 text-lg font-bold sm:text-xl"><Delta v={st.changePct} /></div>
          <div className="mt-1 text-[11px] text-slate-400">{st.changeNote || "거래 없음"}</div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card p-4">
          <div className="text-xs text-slate-500">전세가율 (전세 평균 ÷ 매매 평균, 선택 기간)</div>
          <div className="mt-1.5 text-lg font-bold text-slate-900 sm:text-xl">{ratio != null ? `${ratio}%` : "-"}</div>
          <div className="mt-1 text-[11px] text-slate-400">{ratio != null ? "같은 기간 매매·전세 거래 평균 기준" : "매매·전세 거래가 모두 있어야 계산됩니다"}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">전세 가격 변동률</div>
          <div className="mt-1.5 text-lg font-bold sm:text-xl"><Delta v={stats(scoped.filter((t) => t.transaction_type === "jeonse")).changePct} /></div>
          <div className="mt-1 text-[11px] text-slate-400">{stats(scoped.filter((t) => t.transaction_type === "jeonse")).changeNote || "거래 없음"}</div>
        </div>
      </div>

      <section className="card p-5">
        <h2 className="mb-1 text-base font-semibold text-slate-900">월별 {unit(type, mode)} 실거래가 추이</h2>
        <p className="mb-3 text-xs text-slate-400">월 평균 · 선이 끊긴 구간은 해당 월 거래가 없음</p>
        {series.length ? (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={series} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
              <CartesianGrid stroke="#ece7dc" vertical={false} />
              <XAxis dataKey="month" tick={axis} tickLine={false} axisLine={false} />
              <YAxis tick={axis} tickLine={false} axisLine={false} domain={["auto", "auto"]} tickFormatter={(v) => (v >= 10000 ? `${(v / 10000).toFixed(1)}억` : String(v))} />
              <Tooltip formatter={(v: number) => fmtMan(v)} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v) => `${v}㎡`} />
              {shownAreas.map((a, i) => <Line key={a} dataKey={a} name={a} stroke={COLORS[i % COLORS.length]} strokeWidth={2.5} dot connectNulls={false} />)}
            </LineChart>
          </ResponsiveContainer>
        ) : <Empty>선택한 조건의 실거래 내역이 없습니다.</Empty>}
      </section>

      <section className="card p-5">
        <h2 className="mb-1 text-base font-semibold text-slate-900">평형별 {unit(type, mode)} 실거래가 비교</h2>
        <p className="mb-3 text-xs text-slate-400">선택 기간의 평형별 평균 실거래가</p>
        {cmp.some((c) => c.avg != null) ? (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={cmp.map((c) => ({ name: `${c.area}㎡`, 평균: c.avg }))} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
              <CartesianGrid stroke="#ece7dc" vertical={false} />
              <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} />
              <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => (v >= 10000 ? `${(v / 10000).toFixed(1)}억` : String(v))} />
              <Tooltip formatter={(v: number) => fmtMan(v)} />
              <Bar dataKey="평균" name="평균 실거래가" fill="#2f7a5b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : <Empty>비교할 데이터가 없습니다.</Empty>}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead><tr className="border-b border-slate-100 text-left text-xs text-slate-500">
              <th className="py-2">평형</th><th>평균 (건수)</th><th>최근 거래</th><th>최고가</th><th>최저가</th>
            </tr></thead>
            <tbody>
              {cmp.map((c) => (
                <tr key={c.area} className="border-b border-slate-50">
                  <td className="py-2 font-medium">{c.area}㎡</td>
                  <td>{fmtMan(c.avg)} <span className="text-slate-400">({c.count})</span></td>
                  <td>{fmtMan(c.latest)} <span className="text-slate-400">{c.date ?? ""}</span></td>
                  <td>{fmtMan(c.max)}</td><td>{fmtMan(c.min)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>      </section>

      <section className="card p-5">
        <h2 className="mb-3 text-base font-semibold text-slate-900">최근 실거래 내역</h2>
        {recent.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                <th className="py-2">계약일</th><th>구분</th><th>전용면적</th><th>층</th><th className="text-right">거래금액</th>
              </tr></thead>
              <tbody>
                {recent.map((t) => (
                  <tr key={t.id} className="border-b border-slate-50">
                    <td className="py-2">{t.contract_date}</td><td>{TYPE_LABEL[t.transaction_type]}</td>
                    <td>{Number(t.exclusive_area).toFixed(2)}㎡</td><td>{t.floor ?? "-"}</td>
                    <td className="text-right font-medium">
                      {t.transaction_type === "monthly" ? `보증금 ${fmtMan(t.deposit)} / 월 ${t.monthly_rent?.toLocaleString("ko-KR")}만` : fmtMan(txValue(t))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>선택한 조건의 거래가 없습니다.</Empty>}
        <p className="mt-3 text-[11px] text-slate-400">출처: 국토교통부 실거래가 (공공데이터포털). 가격 단위 만원.</p>
      </section>
    </div>
  );
}

function Card({ label, value, note, small }: { label: string; value: string; note: string; small?: boolean }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`mt-1.5 font-bold text-slate-900 ${small ? "text-base sm:text-lg" : "text-lg sm:text-xl"}`}>{value}</div>
      <div className="mt-1 text-[11px] text-slate-400">{note}</div>
    </div>
  );
}
