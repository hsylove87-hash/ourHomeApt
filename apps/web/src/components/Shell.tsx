"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, Home, MessageSquareText, Users, TrendingUp, Settings, Menu, X, Bell, LogOut } from "lucide-react";
import { APT_NAME } from "@/lib/mock";
import { createClient } from "@/lib/supabase/client";

const nav = [
  { href: "/", label: "홈", icon: Home },
  { href: "/chat", label: "아파트 소식 AI", icon: MessageSquareText },
  { href: "/community", label: "도란도란 이슈 분석", icon: Users },
  { href: "/realestate", label: "부동산 시세 분석", icon: TrendingUp },
  { href: "/settings", label: "설정", icon: Settings },
];

function Today() {
  const [text, setText] = useState("");
  useEffect(() => {
    setText(new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(new Date()));
  }, []);
  return <span suppressHydrationWarning>{text}</span>;
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {nav.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
              active ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Icon className="h-[18px] w-[18px]" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
        <Building2 className="h-5 w-5" />
      </span>
      <span className="text-[17px] font-bold tracking-tight text-slate-900">우리 아파트 AI</span>
    </Link>
  );
}

export default function Shell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: { email: string | null; name: string; verified: boolean } | null;
}) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const router = useRouter();
  useEffect(() => setOpen(false), [path]);

  if (path.startsWith("/login")) return <>{children}</>;

  async function logout() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }
  const initial = (user?.name || user?.email || "입").slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white px-4 py-6 lg:flex">
        <div className="px-2 pb-8">
          <Brand />
        </div>
        <NavList />
        <div className="mt-auto rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">
          입주민 전용 서비스입니다.
          <br />
          현재 샘플 데이터로 표시됩니다.
        </div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 flex h-full w-72 flex-col bg-white px-4 py-6 shadow-xl">
            <div className="flex items-center justify-between px-2 pb-8">
              <Brand />
              <button aria-label="메뉴 닫기" onClick={() => setOpen(false)} className="rounded-lg p-1.5 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavList onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur sm:px-6 lg:px-8">
          <button aria-label="메뉴 열기" onClick={() => setOpen(true)} className="rounded-lg p-1.5 hover:bg-slate-100 lg:hidden">
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="truncate text-base font-bold text-slate-900 sm:text-lg">{APT_NAME}</div>
            <div className="text-xs text-slate-500">
              <Today />
            </div>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <button aria-label="알림" className="relative rounded-full p-2 text-slate-500 hover:bg-slate-100">
              <Bell className="h-5 w-5" />
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-orange-500" />
            </button>
            <div title={user?.email ?? ""} className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">{initial}</div>
            <button aria-label="로그아웃" title="로그아웃" onClick={logout} className="rounded-full p-2 text-slate-500 hover:bg-slate-100">
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </header>
        {user && !user.verified && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-sm text-amber-800">
            입주민 인증 대기 중입니다. 관리자 승인 후 공지·커뮤니티 정보를 볼 수 있어요. 아래는 샘플 화면입니다.
          </div>
        )}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
