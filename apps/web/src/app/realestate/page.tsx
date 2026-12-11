import { Delta, PageTitle, SectionCard } from "@/components/ui";
import { PriceLineChart, VolumeBarChart } from "@/components/charts";
import { getRealEstate } from "@/lib/data";

const typeStyle: Record<string, string> = {
  매매: "bg-blue-50 text-blue-700",
  전세: "bg-teal-50 text-teal-700",
  월세: "bg-amber-50 text-amber-700",
};

export default async function RealEstatePage() {
  const { summary: priceSummary, trades, priceTrend, volumeTrend, sample } = await getRealEstate();
  return (
    <div className="space-y-6">
      <PageTitle title="부동산 시세 분석" desc={sample ? "국토교통부 실거래가 기반 시세 (현재 샘플 데이터)" : "국토교통부 실거래가 기반 시세"} sample={sample} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {priceSummary.map((p) => (
          <div key={p.label} className="card p-4">
            <div className="text-xs text-slate-500">{p.label}</div>
            <div className="mt-1.5 text-lg font-bold text-slate-900 sm:text-xl">{p.value}</div>
            <div className="mt-1 flex items-center gap-1.5">
              <Delta value={p.delta} unit={p.unit} />
              <span className="text-[11px] text-slate-400">{p.note}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <SectionCard title="매매·전세 평균 가격 추이" className="lg:col-span-2">
          <PriceLineChart data={priceTrend} />
        </SectionCard>
        <SectionCard title="월별 거래량">
          <VolumeBarChart data={volumeTrend} />
        </SectionCard>
      </div>

      <SectionCard title="최근 실거래 내역">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs text-slate-400">
                <th className="pb-2 font-medium">계약일</th>
                <th className="pb-2 font-medium">구분</th>
                <th className="pb-2 font-medium">전용면적</th>
                <th className="pb-2 font-medium">층</th>
                <th className="pb-2 text-right font-medium">금액(만원)</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.id} className="border-b border-slate-50 last:border-0">
                  <td className="py-3 text-slate-600">{t.date}</td>
                  <td className="py-3">
                    <span className={`chip ${typeStyle[t.type]}`}>{t.type}</span>
                  </td>
                  <td className="py-3 text-slate-600">{t.area}㎡</td>
                  <td className="py-3 text-slate-600">{t.floor}층</td>
                  <td className="py-3 text-right font-semibold text-slate-900">{t.price}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
