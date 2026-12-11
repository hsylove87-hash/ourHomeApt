import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  issues as mockIssues, notices as mockNotices, priceSummary as mockSummary, priceTrend as mockTrend,
  trades as mockTrades, volumeTrend as mockVolume, type Issue, type Notice, type Trade,
} from "@/lib/mock";

export type Profile = { display_name: string | null; dong: string | null; ho: string | null; role: string; verified: boolean };

const TYPE_LABEL = { sale: "매매", jeonse: "전세", monthly: "월세" } as const;

// 만원 단위 → "12억 9,000"
export function formatManwon(v: number) {
  const eok = Math.floor(v / 10000);
  const rest = v % 10000;
  if (eok === 0) return rest.toLocaleString("ko-KR");
  return rest ? `${eok}억 ${rest.toLocaleString("ko-KR")}` : `${eok}억`;
}

export async function getProfile(): Promise<{ email: string | null; profile: Profile | null }> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { email: null, profile: null };
  const { data } = await supabase.from("profiles").select("display_name,dong,ho,role,verified").eq("id", user.id).maybeSingle();
  return { email: user.email ?? null, profile: data };
}

export async function getNotices(limit = 4) {
  const supabase = createClient();
  const { data } = await supabase
    .from("notices").select("id,title,content,category,published_at")
    .order("published_at", { ascending: false }).limit(limit);
  if (!data?.length) return { items: mockNotices, sample: true };
  const items: Notice[] = data.map((n) => ({
    id: n.id, title: n.title, category: n.category,
    summary: n.content.replace(/\s+/g, " ").slice(0, 120),
    date: String(n.published_at).slice(0, 10),
  }));
  return { items, sample: false };
}

export async function getIssues() {
  const supabase = createClient();
  const { data } = await supabase
    .from("community_topics").select("id,topic_name,description,mention_count,period_end")
    .order("period_end", { ascending: false }).order("mention_count", { ascending: false }).limit(6);
  if (!data?.length) return { items: mockIssues, sample: true };
  const items: Issue[] = data.map((t) => ({
    id: t.id, title: t.topic_name, summary: t.description ?? "", tag: "이슈",
    sentiment: "중립", posts: t.mention_count, comments: 0,
  }));
  return { items, sample: false };
}

export async function getRealEstate() {
  const supabase = createClient();
  const { data } = await supabase
    .from("real_estate_transactions")
    .select("id,transaction_type,exclusive_area,price,deposit,monthly_rent,contract_date,floor")
    .order("contract_date", { ascending: false }).limit(500);
  if (!data?.length) {
    return { trades: mockTrades, priceTrend: mockTrend, volumeTrend: mockVolume, summary: mockSummary, sample: true };
  }

  const trades: Trade[] = data.slice(0, 10).map((t) => ({
    id: t.id, date: t.contract_date, type: TYPE_LABEL[t.transaction_type as keyof typeof TYPE_LABEL],
    area: Math.round(Number(t.exclusive_area)), floor: t.floor ?? 0,
    price:
      t.transaction_type === "sale" ? formatManwon(t.price ?? 0)
      : t.transaction_type === "jeonse" ? formatManwon(t.deposit ?? 0)
      : `보 ${formatManwon(t.deposit ?? 0)} / 월 ${t.monthly_rent}`,
  }));

  // 월별 평균 (매매·전세) 및 거래량
  const byMonth = new Map<string, { sale: number[]; jeonse: number[]; count: number }>();
  for (const t of data) {
    const m = String(t.contract_date).slice(2, 7).replace("-", ".");
    const e = byMonth.get(m) ?? { sale: [], jeonse: [], count: 0 };
    e.count++;
    if (t.transaction_type === "sale" && t.price) e.sale.push(t.price);
    if (t.transaction_type === "jeonse" && t.deposit) e.jeonse.push(t.deposit);
    byMonth.set(m, e);
  }
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const months = [...byMonth.keys()].sort().slice(-12);
  const priceTrend = months.map((m) => ({ month: m, 매매: avg(byMonth.get(m)!.sale), 전세: avg(byMonth.get(m)!.jeonse) }));
  const volumeTrend = months.map((m) => ({ month: m, 거래량: byMonth.get(m)!.count }));

  const last = priceTrend[priceTrend.length - 1];
  const prev = priceTrend[priceTrend.length - 2];
  const pct = (a: number | null | undefined, b: number | null | undefined) => (a && b ? Math.round(((a - b) / b) * 1000) / 10 : 0);
  const lastVol = volumeTrend[volumeTrend.length - 1]?.거래량 ?? 0;
  const prevVol = volumeTrend[volumeTrend.length - 2]?.거래량 ?? 0;
  const summary = [
    { label: "최근월 평균 매매가", value: last?.매매 ? `${formatManwon(last.매매)}만` : "-", delta: pct(last?.매매, prev?.매매), note: "전월 대비", unit: "%" },
    { label: "최근월 평균 전세가", value: last?.전세 ? `${formatManwon(last.전세)}만` : "-", delta: pct(last?.전세, prev?.전세), note: "전월 대비", unit: "%" },
    { label: "최근월 거래량", value: `${lastVol}건`, delta: pct(lastVol, prevVol), note: "전월 대비", unit: "%" },
    { label: "전세가율", value: last?.매매 && last?.전세 ? `${Math.round((last.전세 / last.매매) * 1000) / 10}%` : "-", delta: 0, note: "", unit: "%p" },
  ];
  return { trades, priceTrend, volumeTrend, summary, sample: false };
}
