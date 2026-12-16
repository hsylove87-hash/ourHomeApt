// 실거래/호가 분석 (순수 함수, 서버·클라이언트 공용). 수집된 값만 사용하며 보간·추정을 하지 않는다.
export type TxType = "sale" | "jeonse" | "monthly" | "presale";

export type Tx = {
  id: string; transaction_type: TxType; area_type: string; exclusive_area: number;
  price: number | null; deposit: number | null; monthly_rent: number | null;
  contract_date: string; floor: number | null; source: string;
};

export const TYPE_LABEL: Record<TxType, string> = { sale: "매매", jeonse: "전세", monthly: "월세", presale: "분양권전매" };
export type MonthlyMode = "rent" | "deposit";

// 비교에 쓰는 대표 값 (만원). 월세는 mode 에 따라 월세금 또는 보증금
export function txValue(t: Tx, mode: MonthlyMode = "rent"): number | null {
  if (t.transaction_type === "sale" || t.transaction_type === "presale") return t.price;
  if (t.transaction_type === "jeonse") return t.deposit;
  return mode === "rent" ? t.monthly_rent : t.deposit;
}

export const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
export const pct = (cur: number | null, base: number | null) =>
  cur != null && base ? Math.round(((cur - base) / base) * 1000) / 10 : null;

export const monthOf = (d: string) => d.slice(0, 7);

// 전용면적이 1㎡ 이내로 이어지는 거래를 같은 평형으로 묶고, 그룹의 가장 작은 면적을 반올림한 값을 평형명으로 쓴다.
export function groupAreaTypes(txs: Tx[]): Tx[] {
  const sorted = [...txs].sort((a, b) => a.exclusive_area - b.exclusive_area);
  const groups: Tx[][] = [];
  for (const t of sorted) {
    const g = groups[groups.length - 1];
    if (g && t.exclusive_area - g[g.length - 1].exclusive_area <= 1) g.push(t);
    else groups.push([t]);
  }
  const label = new Map<Tx, string>();
  for (const g of groups) {
    for (const t of g) label.set(t, String(Math.round(g[0].exclusive_area)));
  }
  return txs.map((t) => ({ ...t, area_type: label.get(t) ?? t.area_type }));
}

export function areaTypes(txs: Tx[]): string[] {
  return [...new Set(txs.map((t) => t.area_type))].sort((a, b) => Number(a) - Number(b));
}

export function inPeriod(date: string, months: number | null, today = new Date()): boolean {
  if (!months) return true;
  const from = new Date(today.getFullYear(), today.getMonth() - months + 1, 1);
  return new Date(date) >= from;
}

export type Stats = {
  count: number; latest: Tx | null; latestValue: number | null; avg: number | null;
  max: Tx | null; min: Tx | null; changePct: number | null; changeNote: string;
};

// 변동률: 거래가 있었던 가장 최근 두 달의 평균가를 비교 (거래 없는 달은 건너뛰지 않고 '실제 거래월'만 사용)
export function stats(rows: Tx[], mode: MonthlyMode = "rent"): Stats {
  const valid = rows.filter((t) => txValue(t, mode) != null);
  if (!valid.length) return { count: 0, latest: null, latestValue: null, avg: null, max: null, min: null, changePct: null, changeNote: "" };
  const byDate = [...valid].sort((a, b) => b.contract_date.localeCompare(a.contract_date));
  const v = (t: Tx) => txValue(t, mode)!;
  const months = new Map<string, number[]>();
  for (const t of valid) months.set(monthOf(t.contract_date), [...(months.get(monthOf(t.contract_date)) ?? []), v(t)]);
  const keys = [...months.keys()].sort();
  let changePct: number | null = null;
  let changeNote = "비교할 이전 거래월 없음";
  if (keys.length >= 2) {
    const [pm, cm] = [keys[keys.length - 2], keys[keys.length - 1]];
    changePct = pct(avg(months.get(cm)!), avg(months.get(pm)!));
    changeNote = `${pm} → ${cm} 평균 기준`;
  }
  return {
    count: valid.length, latest: byDate[0], latestValue: v(byDate[0]), avg: avg(valid.map(v)),
    max: valid.reduce((a, b) => (v(b) > v(a) ? b : a)), min: valid.reduce((a, b) => (v(b) < v(a) ? b : a)),
    changePct, changeNote,
  };
}

// 전세가율 = 전세 평균 보증금 / 매매 평균가 (같은 평형·기간에 두 종류 모두 있을 때만)
export function jeonseRatio(sale: Tx[], jeonse: Tx[]): number | null {
  const s = avg(sale.map((t) => t.price!).filter(Boolean));
  const j = avg(jeonse.map((t) => t.deposit!).filter(Boolean));
  return s && j ? Math.round((j / s) * 1000) / 10 : null;
}

// 월별 평균. 거래가 없는 달은 null 로 남겨 선이 이어지지 않게 한다 (보간 금지)
export function monthlySeries(rows: Tx[], keys: string[], mode: MonthlyMode = "rent") {
  const all = rows.map((t) => monthOf(t.contract_date)).sort();
  if (!all.length) return [] as Record<string, string | number | null>[];
  const [first, last] = [all[0], all[all.length - 1]];
  const out: Record<string, string | number | null>[] = [];
  let [y, m] = first.split("-").map(Number);
  while (`${y}-${String(m).padStart(2, "0")}` <= last) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    const row: Record<string, string | number | null> = { month: ym };
    for (const k of keys) {
      const vals = rows.filter((t) => monthOf(t.contract_date) === ym && t.area_type === k)
        .map((t) => txValue(t, mode)).filter((x): x is number => x != null);
      row[k] = avg(vals);
    }
    out.push(row);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}


export function fmtMan(v: number | null | undefined): string {
  if (v == null) return "-";
  const eok = Math.floor(v / 10000), rest = v % 10000;
  if (!eok) return `${rest.toLocaleString("ko-KR")}만`;
  return rest ? `${eok}억 ${rest.toLocaleString("ko-KR")}만` : `${eok}억`;
}

export function median(a: number[]): number | null {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export type AreaSummary = {
  area: string;
  totalCount: number;
  latestPrice: number | null;
  latestDate: string | null;
  latestType: TxType | null;
  recent3mCount: number;
  prev3mCount: number;
  changePct: number | null;
  max6mPrice: number | null;
  max6mDate: string | null;
  hasPresale: boolean;
};

// 메인 화면 '부동산 시세 요약'용 평형별 지표 계산 (동일 전용면적 기준, 중위값 변동률, 보간·추정 금지)
export function summarizeAreaTrades(txs: Tx[], today = new Date()): AreaSummary[] {
  const grouped = groupAreaTypes(txs);
  const sales = grouped.filter((t) => (t.transaction_type === "sale" || t.transaction_type === "presale") && t.price != null);
  if (!sales.length) return [];

  const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-01`;
  const start3mDate = new Date(today.getFullYear(), today.getMonth() - 2, 1);
  const prev3mDate = new Date(today.getFullYear(), today.getMonth() - 5, 1);
  const start6mDate = new Date(today.getFullYear(), today.getMonth() - 5, 1);
  const start3m = ym(start3mDate.getFullYear(), start3mDate.getMonth() + 1);
  const prev3m = ym(prev3mDate.getFullYear(), prev3mDate.getMonth() + 1);
  const start6m = ym(start6mDate.getFullYear(), start6mDate.getMonth() + 1);

  const byArea = new Map<string, Tx[]>();
  for (const t of sales) {
    const list = byArea.get(t.area_type) ?? [];
    list.push(t);
    byArea.set(t.area_type, list);
  }

  return [...byArea.entries()]
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([area, rows]) => {
      const sorted = [...rows].sort((a, b) => b.contract_date.localeCompare(a.contract_date));
      const latest = sorted[0];
      const r3 = sorted.filter((t) => t.contract_date >= start3m);
      const p3 = sorted.filter((t) => t.contract_date >= prev3m && t.contract_date < start3m);
      const r6 = sorted.filter((t) => t.contract_date >= start6m);

      const medR3 = median(r3.map((t) => t.price!));
      const medP3 = median(p3.map((t) => t.price!));
      const changePct = pct(medR3, medP3);
      const max6m = r6.length ? r6.reduce((a, b) => (b.price! > a.price! ? b : a)) : null;

      return {
        area,
        totalCount: sorted.length,
        latestPrice: latest?.price ?? null,
        latestDate: latest?.contract_date ?? null,
        latestType: latest?.transaction_type ?? null,
        recent3mCount: r3.length,
        prev3mCount: p3.length,
        changePct,
        max6mPrice: max6m?.price ?? null,
        max6mDate: max6m?.contract_date ?? null,
        hasPresale: sorted.some((t) => t.transaction_type === "presale"),
      };
    });
}
