"use client";

import { useEffect, useState } from "react";
import {
  Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, MapPin, Moon, Sparkles, Sun, Thermometer, Wind,
  type LucideIcon,
} from "lucide-react";
import { requestLocation } from "@/lib/location";
import {
  COMPLEX_COORD, REGION_LABEL, composeBriefing, composeGreeting, fetchWeather, kstParts, weatherInfo,
  type Coord, type Weather, type WeatherKind,
} from "@/lib/weather";

const GPS_WAIT_MS = 3000;

// 이미 허용된 위치 권한만 재사용한다(별도 권한 요청 없음). 실패·거부·부정확하면 단지 고정 좌표.
async function resolveCoord(): Promise<{ coord: Coord; key: string }> {
  const fallback = { coord: COMPLEX_COORD, key: "default" };
  try {
    const perm = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
    if (perm?.state !== "granted") return fallback;
    const r = await Promise.race([
      requestLocation(),
      new Promise<null>((res) => setTimeout(() => res(null), GPS_WAIT_MS)),
    ]);
    if (r && r.status === "success") return { coord: r.fix, key: "gps" };
  } catch {
    /* 기본 좌표 사용 */
  }
  return fallback;
}

const ICONS: Record<WeatherKind, LucideIcon> = {
  clear: Sun, cloudy: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, storm: CloudLightning,
};

function WeatherIcon({ w, night, className }: { w: Weather; night: boolean; className?: string }) {
  const { kind } = weatherInfo(w.code);
  let Icon = ICONS[kind];
  if (kind === "clear") Icon = night ? Moon : w.code === 2 ? CloudSun : Sun;
  return <Icon className={className} />;
}

export function BriefingHero({ message }: { message: string }) {
  const [now, setNow] = useState<ReturnType<typeof kstParts> | null>(null);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setNow(kstParts());
    const t = setInterval(() => setNow(kstParts()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    let alive = true;
    const load = async () => {
      try {
        const { coord, key } = await resolveCoord();
        const w = await fetchWeather(coord, key, ctrl.signal);
        if (alive) setWeather(w);
      } catch {
        if (alive) setWeather(null);
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    const t = setInterval(load, 20 * 60 * 1000);
    return () => { alive = false; ctrl.abort(); clearInterval(t); };
  }, []);

  const hour = now?.hour ?? 12;
  const { greeting, line } = composeGreeting(hour, weather);
  const night = hour >= 18 || hour < 6;
  const info = weather ? weatherInfo(weather.code) : null;

  const sentence = weather
    ? composeBriefing(hour, weather, now ? now.dayNum * 24 + hour : 0)
    : [greeting, line, message].filter(Boolean).join(" ");

  return (
    <div className="relative flex flex-col justify-between gap-5 border-b border-white/10 p-6 sm:p-8 lg:border-b-0 lg:border-r">
      <div>
        <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-ember-100">
          <Sparkles className="h-3.5 w-3.5" /> AI 오늘의 브리핑
        </div>
        <h1 className="font-serif text-[18px] font-bold leading-snug sm:text-[22px]">{sentence}</h1>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] sm:gap-x-2.5 sm:text-xs text-brand-100">
          <span className="flex items-center gap-1"><MapPin className="hidden h-3.5 w-3.5 sm:block" /><span className="hidden sm:inline">광명시 </span>{REGION_LABEL.replace(/^광명시 /, "")}</span>
          <span className="text-white/30">·</span>
          {now ? <span className="tabular-nums"><span className="sm:hidden">{now.date.replace(/^\d{4}년 /, "")} {now.time}</span><span className="hidden sm:inline">{now.date} {now.time}</span></span> : <span className="h-3 w-28 animate-pulse rounded bg-white/10" />}
          <span className="text-white/30">·</span>
          {loading ? (
            <span className="h-3 w-24 animate-pulse rounded bg-white/10" aria-busy="true" aria-label="날씨 불러오는 중" />
          ) : weather && info ? (
            <span className="flex items-center gap-1 font-semibold text-white">
              <WeatherIcon w={weather} night={night} className="h-4 w-4 text-ember-100" />
              <span className="tabular-nums">{Math.round(weather.temperature)}°</span>
              <span className="hidden font-normal text-brand-100 min-[380px]:inline">{info.label}</span>
            </span>
          ) : (
            <span className="text-brand-200">날씨 정보 없음</span>
          )}
        </div>

        {loading ? (
          <div className="h-12 animate-pulse rounded-lg bg-white/10" aria-hidden="true" />
        ) : weather ? (
          <dl className="grid grid-cols-4 gap-1.5 text-xs sm:gap-2">
            <Stat icon={Thermometer} label="체감" value={`${Math.round(weather.apparent)}°`} />
            <Stat icon={Droplets} label="습도" value={`${Math.round(weather.humidity)}%`} />
            <Stat icon={Wind} label="풍속" value={`${weather.windSpeed.toFixed(1)}km/h`} />
            <Stat icon={CloudRain} label="강수" value={`${weather.precipitation}mm`} />
          </dl>
        ) : null}
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5 rounded-lg bg-white/10 px-1 py-2 text-center">
      <dt className="flex items-center gap-1 text-[10px] text-brand-200"><Icon className="h-3 w-3 shrink-0 text-ember-100" />{label}</dt>
      <dd className="text-[12px] font-semibold tabular-nums sm:text-[13px]">{value}</dd>
    </div>
  );
}