import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/data-client";
import { PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

const OCR_MARK = "[이미지 글자(OCR)]";
const BUCKET = "notice-attachments";

export default async function NoticeDetail({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const { data: n } = await supabase
    .from("notices").select("id,title,content,category,published_at,source_url")
    .eq("id", params.id).maybeSingle();
  if (!n) notFound();

  // 본문이 이미지였던 글은 OCR 글자 대신 저장된 원본 이미지를 보여준다.
  const { data: atts } = await supabase
    .from("notice_attachments").select("file_name,storage_path")
    .eq("notice_id", n.id).eq("extractor", "body-image").order("file_name");
  const paths = (atts ?? []).map((a) => a.storage_path as string);
  const signed = paths.length ? (await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600)).data ?? [] : [];
  const images = signed.flatMap((s) => (s.signedUrl ? [s.signedUrl] : []));

  const raw: string = n.content ?? "";
  const hasOcr = raw.includes(OCR_MARK);
  const text = raw.split(OCR_MARK)[0].trim();
  const needApp = !images.length && (hasOcr || !text);

  return (
    <div>
      <Link href="/notices" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-700">
        <ArrowLeft className="h-4 w-4" /> 공지사항 목록
      </Link>
      <PageTitle title={n.title} desc={`${n.category ?? "공지"} · 작성일 ${String(n.published_at).slice(0, 10)}`} />
      <div className="card space-y-4 p-5 text-sm leading-relaxed text-slate-700 sm:p-6">
        {text && <div className="whitespace-pre-wrap">{text}</div>}
        {images.length > 0 && (
          <div className="mx-auto max-w-[720px]">
            {images.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={src} src={src} alt={`${n.title} 본문 이미지 ${i + 1}`} loading={i ? "lazy" : "eager"} className="block h-auto w-full" />
            ))}
          </div>
        )}
        {needApp && (
          <div className="flex items-start gap-2 rounded-xl bg-slate-50 px-4 py-3 text-slate-600">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <p>자세한 내용은 <b>빌리진아이 앱</b>에서 확인해 주세요.</p>
          </div>
        )}
      </div>
      {n.source_url && (
        <a href={n.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm text-brand-700 underline">
          원본 링크 열기
        </a>
      )}
    </div>
  );
}