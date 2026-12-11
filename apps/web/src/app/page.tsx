import Link from "next/link";
import { ArrowUpRight, Megaphone, MessagesSquare, Sparkles, TrendingUp, Wrench } from "lucide-react";
import { SectionCard, SentimentChip, Delta } from "@/components/ui";
import { MiniPriceArea } from "@/components/charts";
import { getBriefing, getIssues, getNotices, getRealEstate } from "@/lib/data";

export default async function HomePage() {
  const [notices, issues, re, brief] = await Promise.all([getNotices(), getIssues(), getRealEstate(), getBriefing()]);
  const sale = re.summary[0];
  const maxPosts = Math.max(1, ...issues.items.slice(0, 3).map((i) => i.posts));
  const hasSale = sale && sale.value !== "-" && !re.sample;

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* 오늘의 브리핑 */}
      <section className="overflow-hidden rounded-3xl bg-brand-900 text-white">
        <div className="grid lg:grid-cols-[1.1fr_2fr]">
          <div className="relative flex flex-col justify-between gap-6 border-b border-white/10 p-6 sm:p-8 lg:border-b-0 lg:border-r">
            <div>
              <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-ember-100">
                <Sparkles className="h-3.5 w-3.5" /> AI 오늘의 브리핑
              </div>
              <h1 className="font-serif text-[26px] font-bold leading-snug sm:text-[30px]">
                오늘 우리 단지,
                <br />
                이것만 챙기세요
              </h1>
            </div>
            <Link href="/chat" className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-ember-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-ember-600">
              AI에게 물어보기 <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          <ul className="divide-y divide-white/10">
            {brief.notice && (
              <li>
                <Link href={`/notices/${brief.notice.id}`} className="flex gap-4 p-5 transition-colors hover:bg-white/5 sm:px-8">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10">
                    {brief.isWork ? <Wrench className="h-[18px] w-[18px] text-ember-100" /> : <Megaphone className="h-[18px] w-[18px] text-ember-100" />}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold tracking-wide text-brand-200">
                      {brief.isWork ? "이번 주 작업 공고" : "최근 공지"} · {brief.notice.date.slice(5).replace("-", "/")}
                    </div>
                    <div className="mt-0.5 text-[15px] font-semibold leading-snug">{brief.notice.title}</div>
                  </div>
                </Link>
              </li>
            )}
            {brief.community?.topIssue && (
              <li>
                <Link href="/community" className="flex gap-4 p-5 transition-colors hover:bg-white/5 sm:px-8">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10">
                    <MessagesSquare className="h-[18px] w-[18px] text-ember-100" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold tracking-wide text-brand-200">최근 7일 가장 많은 이슈 · 글 {brief.community.topCount}건</div>
                    <div className="mt-0.5 text-[15px] font-semibold leading-snug">{brief.community.topIssue}</div>
                    {brief.community.keywords.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {brief.community.keywords.map((k) => (
                          <span key={k} className="rounded-md bg-white/10 px-2 py-0.5 text-xs text-brand-100">#{k}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </Link>
              </li>
            )}
            {hasSale && (
              <li>
                <Link href="/realestate" className="flex gap-4 p-5 transition-colors hover:bg-white/5 sm:px-8">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10">
                    <TrendingUp className="h-[18px] w-[18px] text-ember-100" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold tracking-wide text-brand-200">최근월 평균 매매가</div>
                    <div className="mt-0.5 text-[15px] font-semibold leading-snug">
                      {sale.value}
                      {sale.delta !== 0 && (
                        <span className="ml-2 text-sm font-medium text-brand-100">
                          전월 대비 {sale.delta > 0 ? "▲" : "▼"} {Math.abs(sale.delta)}%
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            )}
          </ul>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-5 lg:gap-8">
        <SectionCard title="최근 공지사항" href="/notices" sample={notices.sample} className="lg:col-span-3">
          <ul className="divide-y divide-slate-100">
            {notices.items.map((n) => (
              <li key={n.id}>
                <Link href={notices.sample ? "/notices" : `/notices/${n.id}`} className="-mx-2 block rounded-lg px-2 py-3.5 transition-colors hover:bg-slate-50">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="chip bg-brand-50 text-brand-700">{n.category}</span>
                    {n.pinned && <span className="chip bg-ember-50 text-ember-700">중요</span>}
                    <span className="ml-auto text-xs tabular-nums text-slate-400">{n.date.slice(5).replace("-", ".")}</span>
                  </div>
                  <div className="text-[15px] font-semibold text-slate-900">{n.title}</div>
                  <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-slate-500">{n.summary}</p>
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>

        <div className="space-y-6 lg:col-span-2 lg:space-y-8">
          <SectionCard title="주요 커뮤니티 이슈" href="/community" sample={issues.sample}>
            <ul className="space-y-4">
              {issues.items.slice(0, 3).map((i, idx) => (
                <li key={i.id}>
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="font-serif text-lg font-bold text-ember-500">{idx + 1}</span>
                    <span className="text-sm font-semibold text-slate-900">{i.title}</span>
                    <span className="ml-auto"><SentimentChip s={i.sentiment} /></span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100">
                    <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(i.posts / maxPosts) * 100}%` }} />
                  </div>
                  <div className="mt-1 text-xs text-slate-400">{i.comments ? `글 ${i.posts} · 댓글 ${i.comments}` : `언급 ${i.posts}회`}</div>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title="부동산 시세 요약" href="/realestate" sample={re.sample}>
            <div className="grid grid-cols-2 gap-3">
              {re.summary.slice(0, 2).map((p) => (
                <div key={p.label} className="rounded-xl bg-slate-50 p-3.5">
                  <div className="text-xs text-slate-500">{p.label}</div>
                  <div className="mt-1 font-serif text-xl font-bold text-slate-900">{p.value}</div>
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
