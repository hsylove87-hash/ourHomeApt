import Link from "next/link";
import { Megaphone, MessagesSquare, Sparkles } from "lucide-react";
import { SectionCard, SentimentChip, Delta } from "@/components/ui";
import { MiniPriceArea } from "@/components/charts";
import { getBriefing, getIssues, getNotices, getRealEstate } from "@/lib/data";

export default async function HomePage() {
  const [notices, issues, re, brief] = await Promise.all([getNotices(), getIssues(), getRealEstate(), getBriefing()]);
  const sale = re.summary[0];
  return (
    <div className="space-y-6">
      <section className="card flex flex-col gap-4 bg-gradient-to-br from-brand-600 to-brand-900 p-6 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-brand-100">
            <Sparkles className="h-4 w-4" /> AI 오늘의 브리핑
          </div>
          <p className="max-w-xl text-[15px] leading-relaxed">
            {brief.notice && (
              <>{brief.isWork ? "이번 주 작업 공고: " : "최근 공지: "}<b>{brief.notice.title}</b>({brief.notice.date.slice(5).replace("-", "/")}). </>
            )}
            {brief.community?.topIssue && (
              <>최근 7일 커뮤니티에서는 <b>{brief.community.topIssue}</b> 이슈가 가장 많았고(글 {brief.community.topCount}건)
              {brief.community.keywords.length > 0 && <>, 자주 언급된 키워드는 <b>{brief.community.keywords.join(", ")}</b></>}입니다. </>
            )}
            {sale && sale.value !== "-" && !re.sample && (
              <>최근월 평균 매매가는 <b>{sale.value}</b>
              {sale.delta !== 0 && <>으로 전월 대비 {Math.abs(sale.delta)}% {sale.delta > 0 ? "올랐" : "내렸"}어요.</>}
              {sale.delta === 0 && <>입니다.</>}</>
            )}
          </p>
        </div>
        <Link href="/chat" className="shrink-0 rounded-xl bg-white px-4 py-2.5 text-center text-sm font-semibold text-brand-700 hover:bg-brand-50">
          AI에게 물어보기
        </Link>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="최근 공지사항 요약" href="/notices" sample={notices.sample}>
          <ul className="divide-y divide-slate-100">
            {notices.items.map((n) => (
              <li key={n.id} className="py-3 first:pt-0 last:pb-0">
                <Link href={notices.sample ? "/notices" : `/notices/${n.id}`} className="block rounded-lg hover:bg-slate-50">
                  <div className="mb-1 flex items-center gap-2">
                    <Megaphone className="h-4 w-4 text-brand-500" />
                    <span className="chip bg-brand-50 text-brand-700">{n.category}</span>
                    {n.pinned && <span className="chip bg-red-50 text-red-600">중요</span>}
                    <span className="ml-auto text-xs text-slate-400">{n.date.slice(5).replace("-", ".")}</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{n.title}</div>
                  <p className="mt-0.5 line-clamp-1 text-sm text-slate-500">{n.summary}</p>
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title="주요 커뮤니티 이슈" href="/community" sample={issues.sample}>
            <ul className="space-y-3">
              {issues.items.slice(0, 3).map((i) => (
                <li key={i.id} className="rounded-xl bg-slate-50 p-3">
                  <div className="mb-1 flex items-center gap-2">
                    <MessagesSquare className="h-4 w-4 text-slate-400" />
                    <span className="text-xs text-slate-500">#{i.tag}</span>
                    <SentimentChip s={i.sentiment} />
                    <span className="ml-auto text-xs text-slate-400">{i.comments ? `글 ${i.posts} · 댓글 ${i.comments}` : `언급 ${i.posts}회`}</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{i.title}</div>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title="최근 부동산 시세 요약" href="/realestate" sample={re.sample}>
            <div className="grid grid-cols-2 gap-3">
              {re.summary.slice(0, 2).map((p) => (
                <div key={p.label} className="rounded-xl bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">{p.label}</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">{p.value}</div>
                  <Delta value={p.delta} unit={p.unit} />
                </div>
              ))}
            </div>
            <MiniPriceArea data={re.priceTrend} />
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
