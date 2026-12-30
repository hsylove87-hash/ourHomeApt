import { Database } from "lucide-react";

function formatCollectedAt(iso: string | null | undefined): string {
  if (!iso) return "수집 이력 없음";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "수집 이력 없음";
  const parts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}.${get("month")}.${get("day")} ${get("hour")}:${get("minute")}`;
}

export function DataCollectionInfo({
  source,
  collectedAt,
  cycle = "매주~격주 1회 (수동 수집)",
  note = "본 정보는 정기적으로 수집한 데이터이며 실시간 정보가 아닙니다.",
}: {
  source: string;
  collectedAt: string | null | undefined;
  cycle?: string;
  note?: string;
}) {
  return (
    <aside
      aria-label="데이터 수집 정보"
      className="rounded-xl border border-slate-200/90 bg-[#fffdf9] px-4 py-3 text-xs text-slate-600 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">
          <Database className="h-3 w-3" />
          수집 데이터
        </span>
        <span className="text-slate-600">{note}</span>
      </div>
      <dl className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
        <div className="flex items-center gap-1.5">
          <dt className="font-semibold text-slate-400">출처</dt>
          <dd className="font-medium text-slate-700">{source}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="font-semibold text-slate-400">최종 수집일시</dt>
          <dd className="font-medium tabular-nums text-slate-700" suppressHydrationWarning>
            {formatCollectedAt(collectedAt)}
          </dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="font-semibold text-slate-400">갱신 주기</dt>
          <dd className="font-medium text-slate-700">{cycle}</dd>
        </div>
      </dl>
    </aside>
  );
}
