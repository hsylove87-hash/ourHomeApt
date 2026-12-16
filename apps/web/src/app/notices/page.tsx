import { hasAccess } from "@/lib/supabase/data-client";
import Link from "next/link";
import { Megaphone, Info } from "lucide-react";
import { createClient } from "@/lib/supabase/data-client";
import { PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function NoticesPage() {
  if (!hasAccess()) return null;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("notices").select("id,title,headline,brief,category,published_at")
    .order("published_at", { ascending: false }).limit(300);
  const items = data ?? [];

  return (
    <div>
      <PageTitle eyebrow="NOTICE · 공지" title="공지사항" desc={`수집된 아파트 소식 ${items.length}건 · 최신순`} />
      <p className="mb-3 flex items-start gap-1.5 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        이 페이지는 수집된 데이터를 기반으로 하며, 수집 데이터는 최대 일주일마다 갱신됩니다.
      </p>
      {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">공지사항을 불러오지 못했습니다: {error.message}</p>}
      {!items.length && !error ? (
        <div className="card p-8 text-center text-sm text-slate-500">수집된 공지사항이 아직 없습니다.</div>
      ) : (
        <ul className="card divide-y divide-slate-100">
          {items.map((n) => (
            <li key={n.id}>
              <Link href={`/notices/${n.id}`} className="block p-4 hover:bg-slate-50 sm:px-5">
                <div className="mb-1 flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-brand-500" />
                  <span className="chip bg-brand-50 text-brand-700">{n.category}</span>
                  <span className="ml-auto text-xs text-slate-400">{String(n.published_at).slice(0, 10)}</span>
                </div>
                <div className="text-sm font-semibold text-slate-900">{n.headline || n.title}</div>
                {n.brief && <p className="mt-0.5 text-sm text-slate-500">{n.brief}</p>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
