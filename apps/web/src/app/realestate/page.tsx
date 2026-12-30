import { hasAccess } from "@/lib/supabase/data-client";
import { PageTitle } from "@/components/ui";
import { Dashboard } from "@/components/realestate-dashboard";
import { createClient } from "@/lib/supabase/data-client";
import { groupAreaTypes, type Tx } from "@/lib/realestate";

export const dynamic = "force-dynamic";

export default async function RealEstatePage() {
  if (!hasAccess()) return null;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("real_estate_transactions")
    .select("id,transaction_type,area_type,exclusive_area,price,deposit,monthly_rent,contract_date,floor,source,created_at")
    .order("contract_date", { ascending: false })
    .limit(5000);
  const rows = (data ?? []) as (Tx & { created_at: string })[];
  const molitRows = rows.filter((r) => r.source === "molit");
  const latestOf = (pred: (r: Tx) => boolean) =>
    molitRows.filter(pred).map((r) => r.created_at).sort().pop() ?? null;
  const collectedAt = latestOf(() => true);
  const collectedByType = {
    sale: latestOf((r) => r.transaction_type === "sale"),
    presale: latestOf((r) => r.transaction_type === "presale"),
    rent: latestOf((r) => r.transaction_type === "jeonse" || r.transaction_type === "monthly"),
  };
  const base: Tx[] = rows.map((r) => ({ ...r, exclusive_area: Number(r.exclusive_area) }));
  const txs = groupAreaTypes(base);

  return (
    <div className="space-y-6">
      <PageTitle eyebrow="MARKET · 실거래가" title="부동산 시세 분석" desc="광명자이더샵포레나 · 국토교통부 실거래가 기반" />
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">데이터를 불러오지 못했습니다: {error.message}</p>}
      <Dashboard txs={txs} collectedAt={collectedAt} collectedByType={collectedByType} />
    </div>
  );
}
