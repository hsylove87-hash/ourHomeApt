"use client";

import { useMemo, useState } from "react";
import { FileText, Hash, Layers, MessageSquareWarning, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { ISSUE_PALETTE, IssueTreemap, IssueTrendChart, SentimentBar } from "@/components/charts";
import type { CommunityBoard } from "@/lib/data";

const SENT_STYLE: Record<string, string> = {
  긍정: "bg-brand-50 text-brand-700",
  중립: "bg-slate-100 text-slate-600",
  부정: "bg-ember-50 text-ember-700",
};

export function IssueBoard({ board }: { board: CommunityBoard | null }) {
  const [period, setPeriod] = useState<"7" | "30">("30");
  const [picked, setPicked] = useState<string | null>(null);
  const [showAllRanks, setShowAllRanks] = useState(false);

  const colorMap = useMemo(() => {
    const m: Record<string, string> = {};
    if (!board) return m;
    board["30"].issues.forEach((i, idx) => {
      m[i.name] = ISSUE_PALETTE[idx % ISSUE_PALETTE.length];
    });
    board["7"].issues.forEach((i, idx) => {
      if (!m[i.name]) m[i.name] = ISSUE_PALETTE[(board["30"].issues.length + idx) % ISSUE_PALETTE.length];
    });
    return m;
  }, [board]);

  if (!board) {
    return (
      <div className="card p-10 text-center">
        <p className="text-base font-semibold text-slate-800">아직 분석된 도란도란 이슈 데이터가 없습니다.</p>
        <p className="mt-1.5 text-sm text-slate-500">커뮤니티 게시글 수집 및 AI 분석이 완료되면 이곳에 시각화 결과가 표시됩니다.</p>
      </div>
    );
  }

  const cur = board[period];
  const top = cur.issues[0];
  const maxIssueCount = Math.max(1, top?.count ?? 1);
  const pos = cur.sentiment.find((s) => s.name === "긍정");
  const neu = cur.sentiment.find((s) => s.name === "중립");
  const neg = cur.sentiment.find((s) => s.name === "부정");

  const rankedIssues = showAllRanks ? cur.issues : cur.issues.slice(0, 5);
  const treemapItems = cur.issues.map((i) => ({
    name: i.name,
    count: i.count,
    color: colorMap[i.name] ?? ISSUE_PALETTE[0],
  }));
  const selected = cur.issues.find((i) => i.name === picked) ?? top ?? null;
  const maxKw = cur.keywords[0]?.count ?? 1;

  return (
    <div className="space-y-6">
      {/* 기간 필터 바 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-medium text-slate-500">
          선택한 기간에 맞춰 상단 지표, 모든 차트, 이슈 상세가 함께 갱신됩니다.
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-sm">
          {(["7", "30"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setPeriod(p);
                setPicked(null);
              }}
              className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                period === p ? "bg-white text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              최근 {p}일
            </button>
          ))}
        </div>
      </div>

      {cur.total === 0 ? (
        <div className="card p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">최근 {period}일 동안 분석된 게시글이 없습니다.</p>
          <p className="mt-1 text-xs text-slate-400">기간을 &lsquo;최근 30일&rsquo;로 변경해 전체 이슈를 확인해 보세요.</p>
        </div>
      ) : (
        <>
          {/* 상단 요약 카드 3종 */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="card p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>분석 게시글 수</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <FileText className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums text-slate-900">{cur.total}건</span>
                <span className="text-xs text-slate-400">최근 {period}일</span>
              </div>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>주요 이슈 수</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#c9a227]/15 text-[#9a7811]">
                  <Layers className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums text-slate-900">{cur.issues.length}개</span>
                {top && <span className="truncate text-xs text-slate-500">1위 · {top.name}</span>}
              </div>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>부정 의견 비율</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ember-50 text-ember-600">
                  <MessageSquareWarning className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums text-ember-600">{neg?.pct ?? 0}%</span>
                <span className="text-xs tabular-nums text-slate-400">
                  {neg?.count ?? 0}건 / {cur.total}건
                </span>
              </div>
            </div>
          </div>

          {/* AI 기간 요약 배너 */}
          {top && (
            <section className="card border-brand-200/80 bg-brand-50/50 px-5 py-4">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold tracking-wide text-brand-700">
                <Sparkles className="h-3.5 w-3.5" /> 최근 {period}일 AI 요약
              </div>
              <p className="text-sm leading-relaxed text-slate-700">
                최근 {period}일간 분석된 {cur.total}건의 글 중{" "}
                <span className="font-semibold text-slate-900">&lsquo;{top.name}&rsquo;</span> 관련 글이{" "}
                <span className="font-semibold text-brand-700">{top.count}건</span>으로 가장 많았습니다. 전체 여론은 긍정{" "}
                {pos?.pct ?? 0}%({pos?.count ?? 0}건), 중립 {neu?.pct ?? 0}%({neu?.count ?? 0}건), 부정{" "}
                {neg?.pct ?? 0}%({neg?.count ?? 0}건)입니다.
              </p>
            </section>
          )}

          {/* 상단 차트 그리드: ① 주간 추이 + ② 여론 분위기 & ③ 이슈별 순위 */}
          <div className="grid gap-6 lg:grid-cols-12">
            <section className="card p-5 sm:p-6 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">주제별 글 추이(주간)</h2>
                  <p className="text-xs text-slate-400">상위 4개 주요 이슈 누적 및 주간 총 게시글 수</p>
                </div>
              </div>
              <IssueTrendChart data={cur.trend} keys={cur.trendKeys} colorMap={colorMap} />
            </section>

            <div className="space-y-6 lg:col-span-5">
              <section className="card p-5 sm:p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">여론 분위기</h2>
                  <span className="text-xs tabular-nums text-slate-400">총 {cur.total}건</span>
                </div>
                <SentimentBar data={cur.sentiment} total={cur.total} />
              </section>

              <section className="card p-5 sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">이슈별 글 수</h2>
                  {cur.issues.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setShowAllRanks((v) => !v)}
                      className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200"
                    >
                      {showAllRanks ? "TOP 5만 보기" : `전체 ${cur.issues.length}개 보기`}
                    </button>
                  )}
                </div>
                <ul className="space-y-2.5">
                  {rankedIssues.map((issue, idx) => {
                    const active = selected?.name === issue.name;
                    const color = colorMap[issue.name] ?? ISSUE_PALETTE[0];
                    return (
                      <li key={issue.name}>
                        <button
                          type="button"
                          onClick={() => setPicked(issue.name)}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition ${
                            active ? "bg-slate-100/90 ring-1 ring-slate-200" : "hover:bg-slate-50"
                          }`}
                        >
                          <span className="w-4 shrink-0 text-xs font-bold tabular-nums text-slate-400">{idx + 1}</span>
                          <span className="w-24 shrink-0 truncate font-medium text-slate-700">{issue.name}</span>
                          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{ width: `${(issue.count / maxIssueCount) * 100}%`, backgroundColor: color }}
                            />
                          </div>
                          <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums text-slate-700">
                            {issue.count}건
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </div>

          {/* 하단 그리드: ④ 주요 이슈 트리맵 + 이슈 상세 영역 */}
          <div className="grid gap-6 lg:grid-cols-12">
            <section className="card p-5 sm:p-6 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">주요 이슈 분포 (트리맵)</h2>
                  <p className="text-xs text-slate-400">영역 크기는 게시글 수에 비례합니다. 영역을 누르면 상세 내용을 볼 수 있어요.</p>
                </div>
              </div>
              <IssueTreemap
                items={treemapItems}
                total={cur.total}
                selected={selected?.name ?? null}
                onSelect={(name) => setPicked(name)}
              />
            </section>

            <section className="card flex flex-col p-5 sm:p-6 lg:col-span-5">
              {selected ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: colorMap[selected.name] ?? ISSUE_PALETTE[0] }}
                    />
                    <h3 className="text-lg font-bold text-slate-900">{selected.name}</h3>
                    <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
                      글 {selected.count}건
                    </span>
                  </div>

                  {/* 이전 기간 대비 증감률 */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                    {selected.growth === null ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-1 font-semibold text-brand-700">
                        <Sparkles className="h-3 w-3" /> 최근 {period}일 신규 등장 이슈
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold ${
                          selected.growth > 0
                            ? "bg-ember-50 text-ember-700"
                            : selected.growth < 0
                              ? "bg-brand-50 text-brand-700"
                              : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {selected.growth >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                        이전 {period}일 대비 {selected.growth > 0 ? "+" : ""}
                        {selected.growth}% ({selected.prev}건 → {selected.count}건)
                      </span>
                    )}
                  </div>

                  {/* 핵심 내용 요약 */}
                  {selected.description && (
                    <p className="mt-3 rounded-xl bg-slate-50 px-3.5 py-3 text-sm leading-relaxed text-slate-700">
                      {selected.description}
                    </p>
                  )}

                  {/* 대표 키워드 */}
                  {selected.keywords.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                        <Hash className="h-3 w-3" /> 대표 키워드
                      </span>
                      {selected.keywords.map((kw) => (
                        <span
                          key={kw.word}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                        >
                          #{kw.word}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* 관련 게시글 목록 */}
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <div className="mb-2 text-xs font-semibold text-slate-400">관련 게시글 ({selected.posts.length}건)</div>
                    <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto pr-1">
                      {selected.posts.map((p) => (
                        <li key={p.id} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex items-center gap-2">
                            <span className={`chip ${SENT_STYLE[p.sentiment] ?? SENT_STYLE["중립"]}`}>{p.sentiment}</span>
                            <span className="text-xs tabular-nums text-slate-400">{p.date.slice(5).replace("-", ".")}</span>
                          </div>
                          <div className="mt-1 text-sm font-medium text-slate-900">{p.title}</div>
                          {p.summary && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{p.summary}</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : null}
            </section>
          </div>

          {/* 전체 자주 언급되는 키워드 */}
          <section className="card p-5 sm:p-6">
            <h3 className="mb-4 text-sm font-bold text-slate-900">자주 언급되는 키워드 · 최근 {period}일</h3>
            {cur.keywords.length === 0 ? (
              <p className="text-sm text-slate-400">반복해서 언급된 키워드가 아직 없습니다.</p>
            ) : (
              <ul className="grid gap-x-8 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {cur.keywords.map((k) => (
                  <li key={k.word} className="flex items-center gap-3 text-sm">
                    <span className="w-20 shrink-0 truncate font-medium text-slate-700">{k.word}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-brand-500 transition-all duration-300"
                        style={{ width: `${(k.count / maxKw) * 100}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-xs font-semibold tabular-nums text-slate-500">{k.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
