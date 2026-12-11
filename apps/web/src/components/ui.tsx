import Link from "next/link";
import { ChevronRight } from "lucide-react";

export function SampleBadge() {
  return <span className="chip bg-slate-100 text-slate-500">샘플 데이터</span>;
}

export function PageTitle({ title, desc, sample, eyebrow }: { title: string; desc?: string; sample?: boolean; eyebrow?: string }) {
  return (
    <div className="mb-7 border-b border-slate-200 pb-5">
      {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="display text-2xl sm:text-[28px]">{title}</h1>
        {sample && <SampleBadge />}
      </div>
      {desc && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">{desc}</p>}
    </div>
  );
}

export function SectionCard({
  title,
  href,
  children,
  className = "",
  sample,
}: {
  title: string;
  href?: string;
  children: React.ReactNode;
  className?: string;
  sample?: boolean;
}) {
  return (
    <section className={`card p-5 sm:p-6 ${className}`}>
      <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
        <h2 className="flex items-center gap-2 text-[15px] font-bold text-slate-900">
          <span className="h-3.5 w-1 rounded-full bg-ember-500" />
          {title}
          {sample && <SampleBadge />}
        </h2>
        {href && (
          <Link href={href} className="flex items-center text-xs font-semibold text-brand-600 hover:text-brand-800">
            더보기 <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

const sentimentStyle: Record<string, string> = {
  긍정: "bg-brand-50 text-brand-700",
  부정: "bg-ember-50 text-ember-700",
  중립: "bg-slate-100 text-slate-600",
};
export function SentimentChip({ s }: { s: string }) {
  return <span className={`chip ${sentimentStyle[s] ?? sentimentStyle["중립"]}`}>{s}</span>;
}

// 부동산 관례: 상승 = 빨강, 하락 = 파랑
export function Delta({ value, unit = "%" }: { value: number; unit?: string }) {
  const up = value >= 0;
  return (
    <span className={`text-xs font-semibold ${up ? "text-red-600" : "text-sky-700"}`}>
      {up ? "▲" : "▼"} {Math.abs(value)}
      {unit}
    </span>
  );
}
