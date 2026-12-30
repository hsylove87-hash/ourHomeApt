import { hasAccess } from "@/lib/supabase/data-client";
import { SectionCard, SentimentChip } from "@/components/ui";
import { HomeRealEstateCard } from "@/components/HomeRealEstateCard";
import { BriefingHero } from "@/components/BriefingHero";
import { BusSection } from "@/components/BusSection";
import { UpcomingScheduleTimeline } from "@/components/UpcomingScheduleTimeline";
import { getIssues, getRealEstate, getUpcomingSchedules } from "@/lib/data";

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
  const [issues, re, schedules] = await Promise.all([getIssues(), getRealEstate(), getUpcomingSchedules(10)]);
  const maxPosts = Math.max(1, ...issues.items.slice(0, 3).map((i) => i.posts));
  const greeting = GREETINGS[dayIndex() % GREETINGS.length];

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* 오늘의 브리핑 + 다가오는 주요 일정 */}
      <section className="overflow-hidden rounded-3xl bg-brand-900 text-white">
        <div className="grid lg:grid-cols-[1.05fr_1.95fr]">
          <BriefingHero message={greeting} />
          <UpcomingScheduleTimeline schedules={schedules} />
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
