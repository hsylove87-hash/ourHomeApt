"use client";

import { useMemo, useState } from "react";
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, ZAxis, Tooltip, Cell, LabelList } from "recharts";
import { TrendingUp } from "lucide-react";
import type { CommunityBoard } from "@/lib/data";

const COLORS = ["#2f7a5b", "#d9622b", "#c9a227", "#4b6a88", "#8b4a6b", "#58927a", "#b8860b", "#7a7467", "#3f8fa8", "#8a9a3c", "#d9622b"];
const SENT_STYLE: Record<string, string> = { 긍정: "bg-brand-50 text-brand-700", 중립: "bg-slate-100 text-slate-600", 부정: "bg-ember-50 text-ember-700" };

export function IssueBoard({ board }: { board: CommunityBoard }) {
  const [period, setPeriod] = useState<"7" | "30">("30");
  const [picked, setPicked] = useState<string | null>(null);
  const cur = board[period];

  const colorOf = useMemo(() => {
    const m = new Map<string, string>();
    board["30"].issues.forEach((i, idx) => m.set(i.name, COLORS[idx % COLORS.length]));
    return m;
  }, [board]);

  // 버블을 격자 형태로 배치 (크기 = 언급량)
  const cols = Math.min(4, Math.max(1, cur.issues.length));
  const points = cur.issues.map((i, idx) => ({
    name: i.name, count: i.count, x: (idx % cols) + 1, y: -Math.floor(idx / cols),
  }));
  const rows = Math.ceil(cur.issues.length / cols);
  const selected = cur.issues.find((i) => i.name === picked) ?? cur.issues[0];
  const maxKw = cur.keywords[0]?.count ?? 1;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900">주요 이슈 버블 차트</h2>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-sm">
          {(["7", "30"] as const).map((p) => (
            <button
              key={p}
              onClick={() => { setPeriod(p); setPicked(null); }}
              className={`rounded-lg px-3 py-1.5 font-medium ${period === p ? "bg-white text-brand-700 shadow-sm" : "text-slate-500"}`}
            >
              최근 {p}일
            </button>
          ))}
        </div>
      </div>

      {cur.issues.length === 0 ? (
        <p className="card p-8 text-center text-sm text-slate-400">이 기간에 분석된 글이 없습니다.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="card p-4 lg:col-span-3">
            <div style={{ height: Math.max(260, rows * 130) }}>
              <ResponsiveContainer>
                <ScatterChart margin={{ top: 20, right: 30, bottom: 20, left: 30 }}>
                  <XAxis type="number" dataKey="x" domain={[0.4, cols + 0.6]} hide />
                  <YAxis type="number" dataKey="y" domain={[-rows + 0.4, 0.6]} hide />
                  <ZAxis type="number" dataKey="count" range={[500, 7000]} />
                  <Tooltip
                    cursor={false}
                    content={({ payload }) => {
                      const d = payload?.[0]?.payload as { name: string; count: number } | undefined;
                      return d ? <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow">{d.name} · 글 {d.count}건</div> : null;
                    }}
                  />
                  <Scatter data={points} onClick={(d: { name?: string }) => d?.name && setPicked(d.name)} cursor="pointer">
                    {points.map((p) => (
                      <Cell
                        key={p.name}
                        fill={colorOf.get(p.name)}
                        fillOpacity={selected?.name === p.name ? 0.95 : 0.65}
                        stroke={selected?.name === p.name ? "#1b1a16" : "none"}
                        strokeWidth={2}
                      />
                    ))}
                    <LabelList dataKey="name" position="bottom" offset={18} className="fill-slate-600 text-[11px]" />
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            <p className="text-center text-xs text-slate-400">버블이 클수록 언급량(글 수)이 많습니다. 버블을 눌러 관련 글을 확인하세요.</p>
          </div>

          <div className="card p-5 lg:col-span-2">
            {selected && (
              <>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ background: colorOf.get(selected.name) }} />
                  <h3 className="text-base font-semibold text-slate-900">{selected.name}</h3>
                  <span className="ml-auto text-xs text-slate-400">글 {selected.count}건</span>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                  <TrendingUp className="h-3.5 w-3.5" />
                  {selected.growth === null ? "이전 기간 데이터 없음" : `이전 ${period}일 대비 ${selected.growth > 0 ? "+" : ""}${selected.growth}% (${selected.prev}건 → ${selected.count}건)`}
                </div>
                {selected.description && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-600">{selected.description}</p>}
                <ul className="mt-3 max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {selected.posts.map((p) => (
                    <li key={p.id} className="py-2.5">
                      <div className="flex items-center gap-2">
                        <span className={`chip ${SENT_STYLE[p.sentiment] ?? SENT_STYLE["중립"]}`}>{p.sentiment}</span>
                        <span className="text-xs text-slate-400">{p.date.slice(5).replace("-", ".")}</span>
                      </div>
                      <div className="mt-1 text-sm font-medium text-slate-900">{p.title}</div>
                      {p.summary && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{p.summary}</p>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}

      <div className="card p-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">자주 언급되는 키워드 · 최근 {period}일</h3>
        {cur.keywords.length === 0 ? (
          <p className="text-sm text-slate-400">반복해서 언급된 키워드가 아직 없습니다.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {cur.keywords.map((k) => (
              <li key={k.word} className="flex items-center gap-3 text-sm">
                <span className="w-20 shrink-0 truncate text-slate-700">{k.word}</span>
                <div className="h-2 flex-1 rounded-full bg-slate-100">
                  <div className="h-2 rounded-full bg-brand-500" style={{ width: `${(k.count / maxKw) * 100}%` }} />
                </div>
                <span className="w-8 text-right text-xs text-slate-400">{k.count}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
