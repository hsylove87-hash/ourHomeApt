import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/data-client";
import { PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function NoticeDetail({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const { data: n } = await supabase
    .from("notices").select("id,title,content,category,published_at,source_url")
    .eq("id", params.id).maybeSingle();
  if (!n) notFound();

  return (
    <div>
      <Link href="/notices" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-700">
        <ArrowLeft className="h-4 w-4" /> 공지사항 목록
      </Link>
      <PageTitle title={n.title} desc={`${n.category ?? "공지"} · 작성일 ${String(n.published_at).slice(0, 10)}`} />
      <div className="card whitespace-pre-wrap p-5 text-sm leading-relaxed text-slate-700 sm:p-6">{n.content}</div>
      {n.source_url && (
        <a href={n.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm text-brand-700 underline">
          원본 링크 열기
        </a>
      )}
    </div>
  );
}
