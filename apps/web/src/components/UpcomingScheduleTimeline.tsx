import Link from "next/link";
import {
  ArrowUpDown, Building2, CalendarDays, ChevronRight, Clock, Info, MapPin, SprayCan, Users, Wrench,
} from "lucide-react";
import type { ScheduleCategory, UpcomingSchedule } from "@/lib/data";

const CATEGORY_ICON: Record<ScheduleCategory, typeof CalendarDays> = {
  elevator: ArrowUpDown,
  disinfection: SprayCan,
  facility: Wrench,
  meeting: Users,
  community: Building2,
  general: CalendarDays,
};

function dDayStyle(dDay: number) {
  if (dDay === 0) return "bg-ember-500 text-white shadow-sm";
  if (dDay === 1) return "bg-ember-500/90 text-white";
  if (dDay <= 3) return "bg-brand-600 text-white";
  return "bg-white/15 text-white";
}

export function UpcomingScheduleTimeline({ schedules }: { schedules: UpcomingSchedule[] }) {
  return (
    <div className="flex flex-col justify-between p-5 sm:p-7">
      {/* 상단 헤더 */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-brand-100">
            <CalendarDays className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-white">다가오는 주요 일정</h2>
            <p className="text-xs text-brand-200/80">예정된 단지 일정 · 가까운 일정순</p>
          </div>
        </div>
        <Link
          href="/notices"
          className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
        >
          전체 일정 보기 <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* 타임라인 본문 */}
      {!schedules.length ? (
        <div className="flex min-h-[180px] items-center justify-center rounded-2xl border border-white/10 bg-white/5 px-4 py-8 text-center text-sm text-brand-100/80">
          예정된 주요 일정이 없습니다.
        </div>
      ) : (
        <div className="relative max-h-[340px] space-y-3 overflow-y-auto pr-1">
          {schedules.map((item, idx) => {
            const Icon = CATEGORY_ICON[item.category] ?? CalendarDays;
            const meta = [item.location, item.target].filter(Boolean).join(" · ");
            const isLast = idx === schedules.length - 1;
            return (
              <div key={item.id} className="relative flex items-stretch gap-3 sm:gap-4">
                {/* 왼쪽 D-Day & 날짜 배지 */}
                <div className="flex w-[4.5rem] shrink-0 flex-col items-center justify-center sm:w-20">
                  <div className={`w-full rounded-xl px-2 py-2 text-center ${dDayStyle(item.dDay)}`}>
                    <div className="text-sm font-bold leading-none tabular-nums">
                      {item.dDay === 0 ? "D-DAY" : `D-${item.dDay}`}
                    </div>
                    <div className="mt-1 text-[10px] font-medium opacity-90 tabular-nums">{item.dateLabel}</div>
                  </div>
                </div>

                {/* 세로 연결선 + 노드 */}
                <div className="relative hidden flex-col items-center sm:flex">
                  <span className="mt-5 h-3 w-3 shrink-0 rounded-full border-2 border-brand-200 bg-brand-400" />
                  {!isLast && <span className="mt-1 w-0.5 flex-1 bg-white/20" />}
                </div>

                {/* 오른쪽 일정 카드 */}
                <Link
                  href={`/notices/${item.noticeId}`}
                  className="group flex min-w-0 flex-1 items-center gap-3 rounded-2xl bg-white px-4 py-3 text-slate-900 shadow-card transition hover:bg-brand-50"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 group-hover:bg-white">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold text-slate-900">{item.title}</div>
                    {(item.time || meta) && (
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500">
                        {item.time && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            {item.time}
                          </span>
                        )}
                        {meta && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-slate-400" />
                            {meta}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:text-brand-600" />
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {/* 하단 안내 문구 */}
      <p className="mt-4 flex items-center gap-1.5 border-t border-white/10 pt-3 text-[11px] text-brand-200/80">
        <Info className="h-3.5 w-3.5 shrink-0" />
        일정은 공지사항을 기반으로 하며, 실제 일정과 다를 수 있습니다.
      </p>
    </div>
  );
}
