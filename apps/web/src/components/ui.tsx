import Link from "next/link";
import { ChevronRight } from "lucide-react";

export function SampleBadge() {
  return <span className="chip bg-slate-100 text-slate-500">샘플 데이터</span>;
}

export function PageTitle({ title, desc, sample }: { title: string; desc?: string; sample?: boolean }) {
  return (
    <div className="mb-6">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{title}</h1>
        {sample && <SampleBadge />}
      </div>
      {desc && <p className="mt-1 text-sm text-slate-500">{desc}</p>}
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
    <section className={`card p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          {title}
          {sample && <SampleBadge />}
        </h2>
        {href && (
          <Link href={href} className="flex items-center text-xs font-medium text-brand-600 hover:underline">
            더보기 <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

const sentimentStyle: Record<string, string> = {
  긍정: "bg-blue-50 text-blue-700",
  부정: "bg-orange-50 text-orange-700",
  중립: "bg-slate-100 text-slate-600",
};
export function SentimentChip({ s }: { s: string }) {
  return <span className={`chip ${sentimentStyle[s]}`}>{s}</span>;
}

export function Delta({ value, unit = "%" }: { value: number; unit?: string }) {
  const up = value >= 0;
  return (
    <span className={`text-xs font-semibold ${up ? "text-red-500" : "text-blue-600"}`}>
      {up ? "▲" : "▼"} {Math.abs(value)}
      {unit}
    </span>
  );
}
