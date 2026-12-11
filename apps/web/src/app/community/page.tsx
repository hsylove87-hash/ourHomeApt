import { PageTitle, SectionCard, SentimentChip } from "@/components/ui";
import { IssueTrendChart, SentimentDonut } from "@/components/charts";
import { keywords } from "@/lib/mock";
import { getIssues } from "@/lib/data";
import { Sparkles } from "lucide-react";

export default async function CommunityPage() {
  const { items: issues, sample } = await getIssues();
  const max = keywords[0].count;
  return (
    <div className="space-y-6">
      <PageTitle title="도란도란 이슈 분석" desc="입주민 커뮤니티 글을 AI가 모아 핵심 이슈와 분위기를 정리했어요." sample={sample} />

      <section className="card border-brand-200 bg-brand-50/60 p-5">
        <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-brand-700">
          <Sparkles className="h-4 w-4" /> 이번 주 AI 요약
        </div>
        <p className="text-sm leading-relaxed text-slate-700">
          지하주차장 이중주차 관련 글이 지난주보다 26% 늘며 가장 큰 관심사입니다. 헬스장 운영시간 연장과 통학로 신호등 설치처럼 건설적인 제안도 공감을 얻고 있어요. 전체 분위기는 긍정 38%, 중립 34%, 부정 28%입니다.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <SectionCard title="주제별 글 추이" className="lg:col-span-2">
          <IssueTrendChart />
        </SectionCard>
        <SectionCard title="여론 분위기">
          <SentimentDonut />
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-3 text-sm font-semibold text-slate-900">인기 키워드</div>
            <ul className="space-y-2">
              {keywords.slice(0, 5).map((k) => (
                <li key={k.word} className="flex items-center gap-3 text-sm">
                  <span className="w-16 shrink-0 text-slate-600">{k.word}</span>
                  <div className="h-2 flex-1 rounded-full bg-slate-100">
                    <div className="h-2 rounded-full bg-brand-500" style={{ width: `${(k.count / max) * 100}%` }} />
                  </div>
                  <span className="w-8 text-right text-xs text-slate-400">{k.count}</span>
                </li>
              ))}
            </ul>
          </div>
        </SectionCard>
      </div>

      <SectionCard title="주요 이슈">
        <div className="grid gap-4 md:grid-cols-2">
          {issues.map((i) => (
            <article key={i.id} className="rounded-xl border border-slate-200 p-4">
              <div className="mb-2 flex items-center gap-2">
                <span className="chip bg-slate-100 text-slate-600">#{i.tag}</span>
                <SentimentChip s={i.sentiment} />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">{i.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{i.summary}</p>
              <div className="mt-3 text-xs text-slate-400">{i.comments ? `게시글 ${i.posts}건 · 댓글 ${i.comments}개` : `언급 ${i.posts}회`}</div>
            </article>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
