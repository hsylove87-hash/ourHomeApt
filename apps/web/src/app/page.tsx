import { hasAccess } from "@/lib/supabase/data-client";
import Link from "next/link";
import { Megaphone, MessagesSquare, TrendingUp, Wrench } from "lucide-react";
import { SectionCard, SentimentChip } from "@/components/ui";
import { HomeRealEstateCard } from "@/components/HomeRealEstateCard";
import { BriefingHero } from "@/components/BriefingHero";
import { BusSection } from "@/components/BusSection";
import { getBriefing, getIssues, getRealEstate } from "@/lib/data";

const GREETINGS = [
  "오늘도 수고 많으셨어요. 포근한 하루 보내세요.",
  "오늘도 화이팅! 우리 단지가 든든하게 응원합니다.",
  "함께 가꾸는 우리 단지, 이웃 여러분 감사합니다.",
  "작은 인사 한마디가 우리 동네를 따뜻하게 해요.",
  "오늘 하루도 편안한 집에서 충전하세요.",
  "이웃이 있어 더 든든한 우리 집, 감사합니다.",
  "고단한 하루 끝, 집에서 푹 쉬시길 바랍니다.",
];
// 한국 시간 기준 날짜별로 하루 한 문구
const dayIndex = () => Math.floor((Date.now() + 9 * 3600000) / 86400000);

export default async function HomePage() {
  if (!hasAccess()) return null;
  const [issues, re, brief] = await Promise.all([getIssues(), getRealEstate(), getBriefing()]);
  const sale = re.summary[0];
  const maxPosts = Math.max(1, ...issues.items.slice(0, 3).map((i) => i.posts));
  const hasSale = sale && sale.value !== "-" && !re.sample;
  const greeting = GREETINGS[dayIndex() % GREETINGS.length];

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* 오늘의 브리핑 */}
      <section className="overflow-hidden rounded-3xl bg-brand-900 text-white">
        <div className="grid lg:grid-cols-[1.1fr_2fr]">
          <BriefingHero message={greeting} />
          <ul className="divide-y divide-white/10">
            {brief.notice && (
              <li>
                <Link href={`/notices/${brief.notice.id}`} className="flex gap-4 p-5 transition-colors hover:bg-white/5 sm:px-8">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10">
                    {brief.isWork ? <Wrench className="h-[18px] w-[18px] text-ember-100" /> : <Megaphone className="h-[18px] w-[18px] text-ember-100" />}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold tracking-wide text-brand-200">
                      {brief.isWork ? "이번 주 주요 공고" : "최근 공지"} · {brief.notice.date.slice(5).replace("-", "/")}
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

      <BusSection />

      <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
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

        <HomeRealEstateCard areas={re.areaSummaries} defaultArea={re.defaultArea} />
      </div>
    </div>
  );
}
