"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, Home, MessageSquareText, Users, TrendingUp, Settings, User, LogOut, Wrench, CalendarCheck, RefreshCw, HardHat } from "lucide-react";
import { APT_NAME } from "@/lib/mock";
import { createClient } from "@/lib/supabase/client";
import type { HeaderInfo } from "@/lib/data";

const nav = [
  { href: "/", label: "홈", short: "홈", icon: Home },
  { href: "/chat", label: "아파트 소식 AI", short: "소식 AI", icon: MessageSquareText },
  { href: "/community", label: "도란도란 이슈 분석", short: "이슈", icon: Users },
  { href: "/realestate", label: "부동산 시세 분석", short: "시세", icon: TrendingUp },
  { href: "/settings", label: "설정", short: "설정", icon: Settings },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

function Today({ className = "" }: { className?: string }) {
  const [text, setText] = useState("");
  useEffect(() => {
    setText(new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(new Date()));
  }, []);
  return <span suppressHydrationWarning className={className}>{text}</span>;
}

function WeekBadge({ work }: { work: HeaderInfo["work"] }) {
  if (!work) {
    return (
      <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-500 md:inline-flex">
        <CalendarCheck className="h-3.5 w-3.5" /> 이번 주 작업 공지 없음
      </span>
    );
  }
  return (
    <Link href={`/notices/${work.id}`} title={work.title} className="inline-flex min-w-0 max-w-[11rem] items-center gap-1.5 rounded-full bg-ember-50 px-2.5 py-1 text-xs font-semibold text-ember-700 ring-1 ring-ember-100 hover:bg-ember-100 sm:max-w-[16rem]">
      <Wrench className="h-3.5 w-3.5 shrink-0" />
      <span className="shrink-0">이번 주 작업 {work.count}건</span>
      <span className="hidden truncate font-normal xl:inline">· {work.title}</span>
    </Link>
  );
}

function Updated({ at }: { at: string | null }) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!at) return;
    setText(new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(at)));
  }, [at]);
  if (!text) return null;
  return (
    <span title="데이터 마지막 갱신" className="hidden shrink-0 items-center gap-1 text-[11px] text-slate-400 md:inline-flex">
      <RefreshCw className="h-3 w-3" /> {text} 갱신
    </span>
  );
}

function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ember-500 text-white">
        <Building2 className="h-5 w-5" />
      </span>
      <span className={`whitespace-nowrap font-serif text-[16px] font-bold tracking-tight sm:text-[18px] ${light ? "text-white" : "text-slate-900"}`}>우리 아파트 AI</span>
    </Link>
  );
}

function AiHelper({ enabled }: { enabled: boolean }) {
  const [open, setOpen] = useState(false);
  const icon = (
    <span className={`relative flex h-8 w-8 items-center justify-center rounded-full ${enabled ? "bg-ember-500 text-white hover:bg-ember-600" : "bg-slate-100 text-slate-400"}`}>
      <HardHat className="h-4 w-4" />
      {!enabled && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-ember-500 ring-2 ring-paper" />}
    </span>
  );
  return (
    <div className="relative shrink-0" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      {enabled ? (
        <Link href="/chat" aria-label="AI 도우미" onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}>{icon}</Link>
      ) : (
        <button type="button" aria-label="AI 도우미 (준비중)" aria-disabled="true" onClick={() => setOpen((v) => !v)} className="cursor-not-allowed">{icon}</button>
      )}
      {open && (
        <div role="tooltip" className="absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-600 shadow-lg">
          <span className="absolute -top-1.5 right-3 h-3 w-3 rotate-45 border-l border-t border-slate-200 bg-white" />
          <div className="mb-1 flex items-center gap-1.5 font-bold text-slate-900">
            AI 도우미
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${enabled ? "bg-brand-100 text-brand-700" : "bg-ember-50 text-ember-700"}`}>{enabled ? "이용 가능" : "🚧 준비중"}</span>
          </div>
          공지·이슈·시세를 AI에게 물어보세요.
          <div className="mt-1 text-slate-400">{enabled ? "눌러서 AI에게 질문해 보세요." : "현재 준비 중이며 로그인한 입주민만 먼저 이용할 수 있어요."}</div>
        </div>
      )}
    </div>
  );
}

export default function Shell({
  children,
  user,
  info,
}: {
  children: React.ReactNode;
  user: { email: string | null; name: string; verified: boolean } | null;
  info: HeaderInfo | null;
}) {
  const path = usePathname();
  const router = useRouter();

  if (path.startsWith("/login")) return <>{children}</>;

  async function logout() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen lg:flex">
      {/* PC 사이드바 */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-brand-900 px-4 py-7 text-brand-100 lg:flex">
        <div className="px-2 pb-9">
          <Brand light />
        </div>
        <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-brand-300/70">메뉴</div>
        <nav className="flex flex-col gap-0.5">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = isActive(path, href);
            return (
              <Link
                key={href}
                href={href}
                className={`group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  active ? "bg-white/10 text-white" : "text-brand-100/80 hover:bg-white/5 hover:text-white"
                }`}
              >
                {active && <span className="absolute -left-4 top-2 h-6 w-1 rounded-r bg-ember-500" />}
                <Icon className="h-[18px] w-[18px]" />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto rounded-xl border border-white/10 bg-white/5 p-3.5 text-xs leading-relaxed text-brand-100/80">
          <div className="mb-1 font-serif text-sm font-bold text-white">{APT_NAME}</div>
          입주민 전용 · 공지와 공개 자료를 AI가 정리해 드려요.
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-paper/90 px-4 py-3 backdrop-blur sm:px-6 lg:px-10">
          <div className="lg:hidden">
            <Brand />
          </div>
          <div className="hidden min-w-0 lg:block">
            <div className="truncate font-serif text-[17px] font-bold text-slate-900">{APT_NAME}</div>
            <Today className="text-xs text-slate-500" />
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <Today className="hidden text-xs text-slate-500 sm:inline lg:hidden" />
            <WeekBadge work={info?.work ?? null} />
            <Updated at={info?.updatedAt ?? null} />
            <div className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-brand-100 pl-1.5 pr-2.5 text-xs font-bold text-brand-700" title="입주민">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-700 text-white"><User className="h-3 w-3" /></span>
              <span className="hidden sm:inline">입주민</span>
            </div>
            <AiHelper enabled={!!user} />
            <button aria-label="로그아웃" title="로그아웃" onClick={logout} className="rounded-full p-2 text-slate-500 hover:bg-slate-100">
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </header>
        {user && !user.verified && (
          <div className="border-b border-ember-100 bg-ember-50 px-4 py-2.5 text-center text-sm text-ember-700">
            입주민 인증 대기 중입니다. 관리자 승인 후 공지·커뮤니티 정보를 볼 수 있어요. 아래는 샘플 화면입니다.
          </div>
        )}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">{children}</main>
      </div>

      {/* 모바일 하단 탭 */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-[#fffdf9]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <ul className="grid grid-cols-5">
          {nav.map(({ href, short, icon: Icon }) => {
            const active = isActive(path, href);
            return (
              <li key={href}>
                <Link href={href} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${active ? "text-brand-700" : "text-slate-400"}`}>
                  <span className={`flex h-7 w-12 items-center justify-center rounded-full ${active ? "bg-brand-100" : ""}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  {short}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
