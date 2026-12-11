"use client";

import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
const TREND_COLORS = ["#2f7a5b", "#d9622b", "#c9a227", "#4b6a88", "#8b4a6b"];
export type TrendRow = { week: string; [issue: string]: string | number };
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

export function IssueTrendChart({ data, keys }: { data: TrendRow[]; keys: string[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
        <CartesianGrid stroke="#ece7dc" vertical={false} />
        <XAxis dataKey="week" tick={axis} tickLine={false} axisLine={false} />
        <YAxis tick={axis} tickLine={false} axisLine={false} />
        <Tooltip />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        {keys.map((k, idx) => (
          <Bar key={k} dataKey={k} stackId="a" fill={TREND_COLORS[idx % TREND_COLORS.length]} radius={idx === keys.length - 1 ? [6, 6, 0, 0] : undefined} />
        ))}
      </BarChart>
    </ResponsiveContainer>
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
