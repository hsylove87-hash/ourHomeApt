import { hasAccess } from "@/lib/supabase/data-client";
import { PageTitle, SectionCard, SentimentChip } from "@/components/ui";
import { IssueTrendChart, SentimentDonut } from "@/components/charts";
import { IssueBoard } from "@/components/issue-board";
import { getCommunityBoard, getCommunityStats, getIssues } from "@/lib/data";
import { Sparkles } from "lucide-react";

export default async function CommunityPage() {
  if (!hasAccess()) return null;
  const [{ sample }, stats, board] = await Promise.all([getIssues(), getCommunityStats(), getCommunityBoard()]);
  const top = stats?.ranked[0];
  const max = top?.[1] ?? 1;
  const neg = stats?.sentiment.find((s) => s.name === "부정")?.value ?? 0;
  const pos = stats?.sentiment.find((s) => s.name === "긍정")?.value ?? 0;
  return (
    <div className="space-y-6">
      <PageTitle eyebrow="COMMUNITY · 도란도란" title="도란도란 이슈 분석" desc="입주민 커뮤니티 글을 AI가 모아 핵심 이슈와 분위기를 정리했어요." sample={sample} />

      {stats && top && (
        <section className="card border-brand-200 bg-brand-50/60 p-5">
          <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-brand-700">
            <Sparkles className="h-4 w-4" /> 최근 30일 AI 요약
          </div>
          <p className="text-sm leading-relaxed text-slate-700">
            최근 30일간 {stats.total}건의 글 중 &lsquo;{top[0]}&rsquo; 관련 글이 {top[1]}건으로 가장 많았습니다. 전체 분위기는 긍정 {pos}%, 중립 {stats.sentiment.find((s) => s.name === "중립")?.value ?? 0}%, 부정 {neg}%입니다.
          </p>
        </section>
      )}

      {stats && (
        <div className="grid gap-6 lg:grid-cols-3">
          <SectionCard title="주제별 글 추이(주간)" className="lg:col-span-2">
            <IssueTrendChart data={stats.trend} keys={stats.keys} />
          </SectionCard>
          <SectionCard title="여론 분위기">
            <SentimentDonut data={stats.sentiment} />
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="mb-3 text-sm font-semibold text-slate-900">이슈별 글 수</div>
              <ul className="space-y-2">
                {stats.ranked.slice(0, 5).map(([name, n]) => (
                  <li key={name} className="flex items-center gap-3 text-sm">
                    <span className="w-24 shrink-0 truncate text-slate-600">{name}</span>
                    <div className="h-2 flex-1 rounded-full bg-slate-100">
                      <div className="h-2 rounded-full bg-brand-500" style={{ width: `${(n / max) * 100}%` }} />
                    </div>
                    <span className="w-8 text-right text-xs text-slate-400">{n}</span>
                  </li>
                ))}
              </ul>
            </div>
          </SectionCard>
        </div>
      )}
      {board && <IssueBoard board={board} />}

    </div>
  );
}
