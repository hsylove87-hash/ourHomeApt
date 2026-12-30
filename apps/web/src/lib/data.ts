import "server-only";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient, hasAccess } from "@/lib/supabase/data-client";
import {
  issues as mockIssues, notices as mockNotices, type Issue, type Notice, type Trade,
} from "@/lib/mock";
import { summarizeAreaTrades, type AreaSummary, type Tx, type TxType } from "@/lib/realestate";

export type Profile = { display_name: string | null; dong: string | null; ho: string | null; role: string; verified: boolean };

const TYPE_LABEL = { sale: "매매", jeonse: "전세", monthly: "월세", presale: "분양권전매" } as const;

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
    .from("notices").select("id,title,content,category,published_at,headline,brief")
    .order("published_at", { ascending: false }).limit(limit);
  if (!data?.length) return { items: mockNotices, sample: true };
  const items: Notice[] = data.map((n) => ({
    id: n.id, title: n.headline || n.title, category: n.category,
    summary: n.brief || noticeFallbackSummary(n.content),
    date: String(n.published_at).slice(0, 10),
  }));
  return { items, sample: false };
}

// 요약이 아직 없을 때: OCR 잡음 줄을 빼고 첫 문장만 사용
function noticeFallbackSummary(content: string) {
  const body = content.split("[이미지 글자(OCR)]")[0].replace(/\s+/g, " ").trim();
  return body.slice(0, 80);
}

export async function getIssues() {
  const supabase = createClient();
  const { data } = await supabase
    .from("community_topics").select("id,topic_name,description,mention_count,comment_count,positive,neutral,negative,period_end")
    .order("period_end", { ascending: false }).order("mention_count", { ascending: false }).limit(8);
  if (!data?.length) return { items: mockIssues, sample: true };
  const items: Issue[] = data.map((t) => {
    const pos = t.positive ?? 0, neu = t.neutral ?? 0, neg = t.negative ?? 0;
    return {
      id: t.id, title: t.topic_name, summary: t.description ?? "", tag: "이슈",
      sentiment: neg > pos && neg >= neu ? "부정" : pos > neg && pos >= neu ? "긍정" : "중립",
      posts: t.mention_count, comments: t.comment_count ?? 0,
    };
  });
  return { items, sample: false };
}

const WORK_RE = /작업|공사|점검|소독|방역|단수|정전|세척|교체|보수|청소|도장|누수|저수조/;

export type HeaderInfo = {
  work: { count: number; id: string; title: string } | null;
  updatedAt: string | null;
};

// 상단 바: 이번 주 작업·점검 공지 배지 + 데이터 마지막 갱신 시각
export async function getHeaderInfo(): Promise<HeaderInfo> {
  const supabase = createClient();
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));

  const [recent, lastN, lastP] = await Promise.all([
    supabase.from("notices").select("id,title,headline,published_at")
      .gte("published_at", monday.toISOString()).order("published_at", { ascending: false }).limit(50),
    supabase.from("notices").select("collected_at").order("collected_at", { ascending: false }).limit(1),
    supabase.from("community_posts").select("collected_at").order("collected_at", { ascending: false }).limit(1),
  ]);
  const works = (recent.data ?? []).filter((n) => WORK_RE.test(n.headline || n.title));
  const stamps = [lastN.data?.[0]?.collected_at, lastP.data?.[0]?.collected_at].filter(Boolean) as string[];
  const updatedAt = stamps.length ? stamps.sort().at(-1)! : null;
  return {
    work: works.length ? { count: works.length, id: works[0].id, title: works[0].headline || works[0].title } : null,
    updatedAt,
  };
}

// 메인 브리핑: 이번 주 작업공고(없으면 최근 공지) + 최근 7일 커뮤니티 키워드·최다 이슈
export async function getBriefing() {
  const supabase = createClient();
  const now = new Date();
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));

  const { data: nt } = await supabase
    .from("notices").select("id,title,headline,published_at")
    .order("published_at", { ascending: false }).limit(60);
  const rows = (nt ?? []).map((n) => ({
    id: n.id as string, title: (n.headline || n.title) as string,
    date: String(n.published_at).slice(0, 10), at: new Date(n.published_at),
  }));
  const work = rows.find((n) => n.at >= monday && WORK_RE.test(n.title));
  const notice = work ?? rows[0] ?? null;

  const since = new Date(now.getTime() - 7 * 86400000).toISOString();
  const { data: ps } = await supabase
    .from("community_posts").select("title,issue_name")
    .gte("published_at", since).limit(1000);
  let community: { total: number; topIssue: string | null; topCount: number; keywords: string[] } | null = null;
  if (ps?.length) {
    const issues = new Map<string, number>();
    const words = new Map<string, number>();
    const STOP = new Set(["안녕하세요", "문의", "질문", "관련", "확인", "혹시", "있나요", "궁금", "공유", "부탁", "드립니다", "입니다", "합니다"]);
    for (const p of ps) {
      if (p.issue_name) issues.set(p.issue_name, (issues.get(p.issue_name) ?? 0) + 1);
      const seen = new Set<string>();
      for (const raw of String(p.title ?? "").match(/[가-힣A-Za-z0-9]{2,}/g) ?? []) {
        const w = raw.replace(/(은|는|이|가|을|를|에|의|도|로|과|와|에서|으로)$/, "");
        if (w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w)) seen.add(w);
      }
      seen.forEach((w) => words.set(w, (words.get(w) ?? 0) + 1));
    }
    const top = [...issues.entries()].sort((a, b) => b[1] - a[1])[0];
    const keywords = [...words.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w);
    community = { total: ps.length, topIssue: top?.[0] ?? null, topCount: top?.[1] ?? 0, keywords };
  }
  return { notice, isWork: !!work, community };
}
export type BoardPost = { id: string; title: string; summary: string; sentiment: string; date: string };
export type BoardIssue = {
  name: string;
  count: number;
  prev: number;
  growth: number | null;
  description: string;
  keywords: BoardKeyword[];
  posts: BoardPost[];
};
export type BoardKeyword = { word: string; count: number };
export type BoardSentiment = { name: "긍정" | "중립" | "부정"; count: number; pct: number; color: string };
export type BoardTrendRow = { week: string; total: number; [issue: string]: string | number };
export type BoardPeriod = {
  total: number;
  issues: BoardIssue[];
  keywords: BoardKeyword[];
  sentiment: BoardSentiment[];
  trend: BoardTrendRow[];
  trendKeys: string[];
};
export type CommunityBoard = Record<"7" | "30", BoardPeriod>;

const KW_STOP = new Set(["안녕하세요", "문의", "질문", "관련", "확인", "혹시", "있나요", "궁금", "공유", "부탁", "드립니다", "입니다", "합니다", "있어요", "있습니다"]);

function keywordsOf(title: string) {
  const out = new Set<string>();
  for (const raw of title.match(/[가-힣A-Za-z0-9]{2,}/g) ?? []) {
    const w = raw.replace(/(은|는|이|가|을|를|에|의|도|로|과|와|에서|으로)$/, "");
    if (w.length >= 2 && !KW_STOP.has(w) && !/^\d+$/.test(w)) out.add(w);
  }
  return out;
}

// 도란도란 이슈 보드: 최근 7일/30일 기준 이슈·키워드·추이·여론·게시글 그룹, 직전 동일 기간 대비 증감
export async function getCommunityBoard(): Promise<CommunityBoard | null> {
  const supabase = createClient();
  const DAY = 86400000;
  const now = Date.now();
  const { data } = await supabase
    .from("community_posts").select("id,title,issue_name,post_summary,sentiment,published_at")
    .not("issue_name", "is", null).gte("published_at", new Date(now - 60 * DAY).toISOString())
    .order("published_at", { ascending: false }).limit(2000);
  if (!data?.length) return null;
  const { data: topics } = await supabase.from("community_topics").select("topic_name,description");
  const desc = new Map((topics ?? []).map((t) => [t.topic_name as string, (t.description as string) ?? ""]));

  const build = (days: number): BoardPeriod => {
    const cur = data.filter((p) => now - new Date(p.published_at).getTime() <= days * DAY);
    const prevRows = data.filter((p) => {
      const age = now - new Date(p.published_at).getTime();
      return age > days * DAY && age <= 2 * days * DAY;
    });
    const prevCount = new Map<string, number>();
    prevRows.forEach((p) => prevCount.set(p.issue_name!, (prevCount.get(p.issue_name!) ?? 0) + 1));
    const groups = new Map<string, BoardPost[]>();
    const issueWords = new Map<string, Map<string, number>>();
    const words = new Map<string, number>();
    for (const p of cur) {
      const issue = p.issue_name!;
      const g = groups.get(issue) ?? [];
      g.push({ id: p.id, title: p.title, summary: p.post_summary ?? "", sentiment: p.sentiment ?? "중립", date: String(p.published_at).slice(0, 10) });
      groups.set(issue, g);
      const kwMap = issueWords.get(issue) ?? new Map<string, number>();
      keywordsOf(String(p.title ?? "")).forEach((w) => {
        words.set(w, (words.get(w) ?? 0) + 1);
        kwMap.set(w, (kwMap.get(w) ?? 0) + 1);
      });
      issueWords.set(issue, kwMap);
    }
    const issues: BoardIssue[] = [...groups.entries()].map(([name, posts]) => {
      const prev = prevCount.get(name) ?? 0;
      const kwMap = issueWords.get(name) ?? new Map<string, number>();
      const kws = [...kwMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([word, count]) => ({ word, count }));
      return {
        name,
        count: posts.length,
        prev,
        growth: prev > 0 ? Math.round(((posts.length - prev) / prev) * 100) : null,
        description: desc.get(name) ?? "",
        keywords: kws,
        posts,
      };
    }).sort((a, b) => b.count - a.count);

    const keywords = [...words.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([word, count]) => ({ word, count }));

    // 여론 분위기 (실제 건수 + 비율)
    const total = cur.length;
    const sentCounts = {
      긍정: cur.filter((p) => p.sentiment === "긍정").length,
      중립: cur.filter((p) => p.sentiment === "중립").length,
      부정: cur.filter((p) => p.sentiment === "부정").length,
    };
    const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
    const sentiment: BoardSentiment[] = [
      { name: "긍정", count: sentCounts.긍정, pct: pct(sentCounts.긍정), color: "#2f7a5b" },
      { name: "중립", count: sentCounts.중립, pct: pct(sentCounts.중립), color: "#a39c8c" },
      { name: "부정", count: sentCounts.부정, pct: pct(sentCounts.부정), color: "#d9622b" },
    ];

    // 주간 추이 (상위 4개 이슈 + 주간 총 게시글 수)
    const trendKeys = issues.slice(0, 4).map((i) => i.name);
    const weeks = new Map<string, { sortKey: number; total: number; counts: Record<string, number> }>();
    for (const p of cur) {
      const d = new Date(p.published_at);
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const weekLabel = `${d.getMonth() + 1}/${d.getDate()}`;
      const sortKey = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
      const entry = weeks.get(weekLabel) ?? { sortKey, total: 0, counts: {} };
      entry.total += 1;
      const issue = p.issue_name!;
      if (trendKeys.includes(issue)) entry.counts[issue] = (entry.counts[issue] ?? 0) + 1;
      weeks.set(weekLabel, entry);
    }
    const trend: BoardTrendRow[] = [...weeks.entries()]
      .sort((a, b) => a[1].sortKey - b[1].sortKey)
      .map(([week, entry]) => ({
        week,
        total: entry.total,
        ...Object.fromEntries(trendKeys.map((k) => [k, entry.counts[k] ?? 0])),
      }));

    return { total, issues, keywords, sentiment, trend, trendKeys };
  };
  return { "7": build(7), "30": build(30) };
}
// 도란도란 분석 화면용: 주차별 이슈 추이, 분위기 비율, 이슈별 글 수
export async function getCommunityStats() {
  const supabase = createClient();
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data } = await supabase
    .from("community_posts").select("published_at,issue_name,sentiment")
    .not("issue_name", "is", null).gte("published_at", since).limit(2000);
  if (!data?.length) return null;
  const byIssue = new Map<string, number>();
  data.forEach((p) => byIssue.set(p.issue_name!, (byIssue.get(p.issue_name!) ?? 0) + 1));
  const ranked = [...byIssue.entries()].sort((a, b) => b[1] - a[1]);
  const keys = ranked.slice(0, 4).map(([k]) => k);
  const weeks = new Map<string, Record<string, number>>();
  data.forEach((p) => {
    const d = new Date(p.published_at);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // 해당 주 월요일
    const key = `${d.getMonth() + 1}/${d.getDate()}`;
    const row = weeks.get(key) ?? {};
    const issue = keys.includes(p.issue_name!) ? p.issue_name! : null;
    if (issue) row[issue] = (row[issue] ?? 0) + 1;
    weeks.set(key, row);
  });
  const trend = [...weeks.entries()].sort((a, b) => {
    const f = (s: string) => { const [m, d] = s.split("/").map(Number); return m * 100 + d; };
    return f(a[0]) - f(b[0]);
  }).map(([week, row]) => ({ week, ...Object.fromEntries(keys.map((k) => [k, row[k] ?? 0])) }));
  const total = data.length;
  const cnt = (s: string) => data.filter((p) => p.sentiment === s).length;
  const pct = (n: number) => Math.round((n / total) * 100);
  const sentiment = [
    { name: "긍정", value: pct(cnt("긍정")), color: "#2f7a5b" },
    { name: "중립", value: pct(cnt("중립")), color: "#a39c8c" },
    { name: "부정", value: pct(cnt("부정")), color: "#d9622b" },
  ];
  return { trend, keys, sentiment, ranked: ranked.slice(0, 6), total };
}
export async function getRealEstate() {
  const supabase = createClient();
  const { data } = await supabase
    .from("real_estate_transactions")
    .select("id,transaction_type,area_type,exclusive_area,price,deposit,monthly_rent,contract_date,floor,source")
    .order("contract_date", { ascending: false }).limit(500);
  if (!data?.length) {
    // 수집된 실거래가가 없으면 가상 데이터 대신 빈 상태를 반환
    const empty = (label: string) => ({ label, value: "-", delta: 0, note: "수집된 거래 없음", unit: "%" });
    return {
      trades: [] as Trade[], priceTrend: [] as { month: string; 매매: number | null; 전세: number | null }[],
      volumeTrend: [] as { month: string; 거래량: number }[],
      summary: [empty("최근월 평균 매매가"), empty("최근월 평균 전세가")], sample: false,
      areaSummaries: [] as AreaSummary[], defaultArea: null as string | null,
    };
  }

  const trades: Trade[] = data.slice(0, 10).map((t) => ({
    id: t.id, date: t.contract_date, type: TYPE_LABEL[t.transaction_type as keyof typeof TYPE_LABEL],
    area: Math.round(Number(t.exclusive_area)), floor: t.floor ?? 0,
    price:
      (t.transaction_type === "sale" || t.transaction_type === "presale") ? formatManwon(t.price ?? 0)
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
  const txList: Tx[] = data.map((t) => ({
    id: t.id as string,
    transaction_type: t.transaction_type as TxType,
    area_type: String((t as { area_type?: string }).area_type ?? Math.round(Number(t.exclusive_area))),
    exclusive_area: Number(t.exclusive_area),
    price: t.price ?? null,
    deposit: t.deposit ?? null,
    monthly_rent: t.monthly_rent ?? null,
    contract_date: String(t.contract_date),
    floor: t.floor ?? null,
    source: String((t as { source?: string }).source ?? "molit"),
  }));
  const areaSummaries = summarizeAreaTrades(txList);
  const defaultArea = areaSummaries.length
    ? [...areaSummaries].sort((a, b) => b.totalCount - a.totalCount)[0].area
    : null;

  return { trades, priceTrend, volumeTrend, summary, sample: false, areaSummaries, defaultArea };
}

export async function getLastCollectedAt(board: "notice" | "community"): Promise<string | null> {
  if (!hasAccess()) return null;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (key && url) {
    const admin = createAdminClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data } = await admin
      .from("collection_runs")
      .select("finished_at")
      .eq("board", board)
      .eq("status", "success")
      .not("finished_at", "is", null)
      .order("finished_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data?.finished_at) return String(data.finished_at);
  }
  const supabase = createClient();
  const table = board === "notice" ? "notices" : "community_posts";
  const { data } = await supabase.from(table).select("collected_at").order("collected_at", { ascending: false }).limit(1).maybeSingle();
  return data?.collected_at ? String(data.collected_at) : null;
}

export type ScheduleCategory = "elevator" | "disinfection" | "facility" | "meeting" | "community" | "general";
export type UpcomingSchedule = {
  id: string;
  noticeId: string;
  date: string;
  endDate: string | null;
  dateLabel: string;
  dDay: number;
  title: string;
  time: string | null;
  location: string | null;
  target: string | null;
  category: ScheduleCategory;
};

type RawScheduleItem = {
  date?: string;
  end_date?: string | null;
  title?: string;
  time?: string | null;
  location?: string | null;
  target?: string | null;
  category?: string;
};

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function kstTodayStr(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
}

function diffDays(fromYmd: string, toYmd: string): number {
  const [fy, fm, fd] = fromYmd.split("-").map(Number);
  const [ty, tm, td] = toYmd.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

function formatScheduleDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${String(m).padStart(2, "0")}.${String(d).padStart(2, "0")} (${wd})`;
}

export async function getUpcomingSchedules(limit = 10): Promise<UpcomingSchedule[]> {
  if (!hasAccess()) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("notices")
    .select("id,title,headline,schedules")
    .not("schedules", "is", null)
    .order("published_at", { ascending: false })
    .limit(100);
  if (error || !data?.length) return [];

  const today = kstTodayStr();
  const out: UpcomingSchedule[] = [];
  for (const n of data) {
    const items = Array.isArray(n.schedules) ? (n.schedules as RawScheduleItem[]) : [];
    items.forEach((it, idx) => {
      const d = String(it.date ?? "").trim();
      const title = String(it.title ?? "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !title) return;
      const endDate = it.end_date && /^\d{4}-\d{2}-\d{2}$/.test(it.end_date) ? it.end_date : null;
      if ((endDate ?? d) < today) return;
      const rawDiff = diffDays(today, d);
      const dDay = rawDiff <= 0 ? 0 : rawDiff;
      const cat = (["elevator", "disinfection", "facility", "meeting", "community", "general"].includes(String(it.category)) ? it.category : "general") as ScheduleCategory;
      out.push({
        id: `${n.id}-${idx}`,
        noticeId: n.id as string,
        date: d,
        endDate,
        dateLabel: formatScheduleDate(d),
        dDay,
        title,
        time: it.time ? String(it.time) : null,
        location: it.location ? String(it.location) : null,
        target: it.target ? String(it.target) : null,
        category: cat,
      });
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
}
