"use client";

import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, Treemap, XAxis, YAxis,
} from "recharts";

export const ISSUE_PALETTE = ["#2f7a5b", "#d9622b", "#c9a227", "#4b6a88", "#58927a", "#7a7467", "#8b4a6b", "#3f8fa8"];
export type TrendRow = { week: string; total?: number; [issue: string]: string | number | undefined };
export type SentimentSlice = { name: string; value: number; color: string };

const axis = { fontSize: 12, fill: "#a39c8c" };
const eok = (v: number) => `${(v / 10000).toFixed(1)}억`;

type PricePoint = { month: string; 매매: number | null; 전세: number | null };
type VolumePoint = { month: string; 거래량: number };

export function PriceLineChart({ data, height = 280 }: { data: PricePoint[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid stroke="#ece7dc" vertical={false} />
        <XAxis dataKey="month" tick={axis} tickLine={false} axisLine={false} />
        <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={eok} domain={["dataMin - 5000", "dataMax + 5000"]} />
        <Tooltip formatter={(v: number) => `${(v / 10000).toFixed(2)}억`} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <Line type="monotone" dataKey="매매" stroke="#2f7a5b" strokeWidth={2.5} dot={data.length < 4} connectNulls />
        <Line type="monotone" dataKey="전세" stroke="#d9622b" strokeWidth={2.5} dot={data.length < 4} connectNulls />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function MiniPriceArea({ data }: { data: PricePoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={120}>
      <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2f7a5b" stopOpacity={0.25} />
            <stop offset="100%" stopColor="#2f7a5b" stopOpacity={0} />
          </linearGradient>
        </defs>
        <XAxis dataKey="month" hide />
        <YAxis hide domain={["dataMin - 3000", "dataMax + 1000"]} />
        <Tooltip formatter={(v: number) => `${(v / 10000).toFixed(2)}억`} />
        <Area type="monotone" dataKey="매매" stroke="#2f7a5b" strokeWidth={2} fill="url(#g)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function VolumeBarChart({ data }: { data: VolumePoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
        <CartesianGrid stroke="#ece7dc" vertical={false} />
        <XAxis dataKey="month" tick={axis} tickLine={false} axisLine={false} />
        <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip formatter={(v: number) => `${v}건`} />
        <Bar dataKey="거래량" fill="#9cc4ad" radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function IssueTrendChart({
  data,
  keys,
  colorMap,
}: {
  data: TrendRow[];
  keys: string[];
  colorMap?: Record<string, string>;
}) {
  if (!data.length || !keys.length) {
    return (
      <div className="flex h-[260px] items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">
        이 기간에 주간 추이 데이터가 없습니다.
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={270}>
      <BarChart data={data} margin={{ top: 22, right: 8, left: -20, bottom: 0 }} barSize={34}>
        <CartesianGrid stroke="#f0ece3" vertical={false} />
        <XAxis dataKey="week" tick={axis} tickLine={false} axisLine={false} />
        <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip
          cursor={{ fill: "#f8f6f1" }}
          content={({ active, payload, label }) => {
            if (!active || !payload?.length) return null;
            const row = payload[0]?.payload as TrendRow | undefined;
            const weekTotal = row?.total ?? payload.reduce((s, p) => s + Number(p.value ?? 0), 0);
            return (
              <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lift">
                <div className="mb-1.5 flex items-center justify-between gap-4 border-b border-slate-100 pb-1.5 font-semibold text-slate-900">
                  <span>{label} 주간</span>
                  <span className="text-brand-700">총 {weekTotal}건</span>
                </div>
                <ul className="space-y-1">
                  {payload.map((p) => (
                    <li key={String(p.dataKey)} className="flex items-center justify-between gap-4">
                      <span className="flex items-center gap-1.5 text-slate-600">
                        <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
                        {String(p.name)}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900">{p.value}건</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          }}
        />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {keys.map((k, idx) => {
          const fill = colorMap?.[k] ?? ISSUE_PALETTE[idx % ISSUE_PALETTE.length];
          const isLast = idx === keys.length - 1;
          return (
            <Bar key={k} dataKey={k} stackId="a" fill={fill} radius={isLast ? [6, 6, 0, 0] : [0, 0, 0, 0]}>
              {isLast && (
                <LabelList
                  dataKey="total"
                  position="top"
                  offset={6}
                  formatter={(v: unknown) => `${v}건`}
                  className="fill-slate-500 text-[11px] font-semibold"
                />
              )}
            </Bar>
          );
        })}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function SentimentBar({
  data,
  total,
}: {
  data: { name: string; count: number; pct: number; color: string }[];
  total: number;
}) {
  if (!total) {
    return (
      <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">
        분석된 여론 데이터가 없습니다.
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex h-9 w-full overflow-hidden rounded-xl bg-slate-100 p-0.5">
        {data.map((s) => {
          if (s.count === 0) return null;
          const widthPct = (s.count / total) * 100;
          return (
            <div
              key={s.name}
              title={`${s.name}: ${s.pct}% (${s.count}건)`}
              style={{ width: `${widthPct}%`, backgroundColor: s.color }}
              className="flex items-center justify-center text-xs font-semibold text-white transition-all duration-300 first:rounded-l-lg last:rounded-r-lg"
            >
              {widthPct >= 14 ? `${s.pct}%` : ""}
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {data.map((s) => (
          <div key={s.name} className="rounded-xl bg-slate-50 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
              <span>{s.name}</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-base font-bold tabular-nums text-slate-900">{s.pct}%</span>
              <span className="text-[11px] tabular-nums text-slate-400">{s.count}건</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export type TreemapItem = { name: string; count: number; color: string };

function TreemapNode(props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  name?: string;
  count?: number;
  color?: string;
  selected?: string | null;
  onSelect?: (name: string) => void;
}) {
  const { x = 0, y = 0, width = 0, height = 0, name, count, color, selected, onSelect } = props;
  if (!name || width <= 4 || height <= 4) return null;
  const isSelected = selected === name;
  const showFull = width >= 84 && height >= 52;
  const showCompact = !showFull && width >= 54 && height >= 36;
  const maxChars = Math.max(3, Math.floor((width - 16) / 11));
  const label = name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;

  return (
    <g onClick={() => onSelect?.(name)} style={{ cursor: "pointer" }}>
      <rect
        x={x + 2}
        y={y + 2}
        width={Math.max(0, width - 4)}
        height={Math.max(0, height - 4)}
        rx={10}
        ry={10}
        fill={color ?? "#2f7a5b"}
        fillOpacity={isSelected ? 1 : 0.86}
        stroke={isSelected ? "#1b1a16" : "#fffdf9"}
        strokeWidth={isSelected ? 2.5 : 2}
      />
      {showFull && (
        <>
          <text x={x + 12} y={y + 24} fill="#ffffff" fontSize={width >= 140 ? 13 : 12} fontWeight={700}>
            {label}
          </text>
          <text x={x + 12} y={y + 42} fill="rgba(255,255,255,0.88)" fontSize={11} fontWeight={600}>
            {count}건
          </text>
        </>
      )}
      {showCompact && (
        <text x={x + width / 2} y={y + height / 2 + 4} textAnchor="middle" fill="#ffffff" fontSize={11} fontWeight={700}>
          {count}건
        </text>
      )}
    </g>
  );
}

export function IssueTreemap({
  items,
  total,
  selected,
  onSelect,
}: {
  items: TreemapItem[];
  total: number;
  selected: string | null;
  onSelect: (name: string) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="h-[290px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <Treemap
          data={items}
          dataKey="count"
          nameKey="name"
          isAnimationActive={false}
          content={<TreemapNode selected={selected} onSelect={onSelect} />}
        >
          <Tooltip
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as TreemapItem | undefined;
              if (!active || !d) return null;
              const pct = total > 0 ? Math.round((d.count / total) * 100) : 0;
              return (
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lift">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    {d.name}
                  </div>
                  <div className="mt-1 text-slate-600">
                    게시글 <span className="font-semibold text-slate-900">{d.count}건</span> ({pct}%)
                  </div>
                </div>
              );
            }}
          />
        </Treemap>
      </ResponsiveContainer>
    </div>
  );
}

export function SentimentDonut({ data: sentimentShare }: { data: SentimentSlice[] }) {
  return (
    <div className="flex items-center gap-4">
      <div className="h-40 w-40 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={sentimentShare} dataKey="value" innerRadius={44} outerRadius={70} paddingAngle={2} stroke="none">
              {sentimentShare.map((s) => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Pie>
            <Tooltip formatter={(v: number) => `${v}%`} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-2 text-sm">
        {sentimentShare.map((s) => (
          <li key={s.name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
            <span className="text-slate-600">{s.name}</span>
            <span className="font-semibold text-slate-900">{s.value}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
