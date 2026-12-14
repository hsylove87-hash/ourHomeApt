import { Bus } from "lucide-react";
import { stationLabel } from "@/lib/bus/label";
import {
  CROWDED_LABEL, arrivalText, statusText, urgencyOf,
  type ArrivalSlot, type RouteArrival, type StationArrivals,
} from "@/lib/bus/types";

const ROUTES_COLLAPSED = 5;

export const hhmmss = (iso: string) =>
  new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(iso));
export function StationBlock({ s, all }: { s: StationArrivals; all: boolean }) {
  const routes = all ? s.routes : s.routes.slice(0, ROUTES_COLLAPSED);
  const label = stationLabel(s.station);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
        <Bus className="h-4 w-4 shrink-0 self-center text-brand-600" />
        <h3 className="text-sm font-bold text-slate-900">{label.title}</h3>
        <span className="text-xs text-slate-400">{label.hint}{s.station.mobileNo && ` · ${s.station.mobileNo}`}</span>
      </div>
      {s.error ? (
        <p className="rounded-xl bg-slate-50 px-3 py-3 text-xs text-slate-400">이 정류장의 도착정보를 불러오지 못했습니다.</p>
      ) : routes.length ? (
        <ul className="space-y-1.5">{routes.map((r) => <RouteRow key={r.routeId} r={r} />)}</ul>
      ) : (
        <p className="rounded-xl bg-slate-50 px-3 py-3 text-xs text-slate-400">운행 중인 버스 정보가 없습니다.</p>
      )}
      {!all && s.routes.length > ROUTES_COLLAPSED && (
        <p className="mt-1.5 text-[11px] text-slate-400">외 {s.routes.length - ROUTES_COLLAPSED}개 노선 · 정류장 더보기로 전체 확인</p>
      )}
    </div>
  );
}

function RouteRow({ r }: { r: RouteArrival }) {
  const status = statusText(r.status);
  const imminent = r.status === "running" && urgencyOf(r.first?.seconds ?? null) === "imminent";
  return (
    <li className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${imminent ? "border-ember-500 bg-ember-50" : "border-slate-100 bg-white"}`}>
      <span className={`inline-flex min-w-[3.25rem] justify-center rounded-lg px-2 py-1 text-sm font-bold text-white ${r.status === "ended" ? "bg-slate-400" : "bg-brand-600"}`}>
        {r.routeName}
      </span>
      <div className="min-w-0 flex-1">
        {status ? (
          <div className="text-sm font-medium text-slate-400">{status}</div>
        ) : (
          <>
            <Slot slot={r.first} primary />
            {r.second && <Slot slot={r.second} />}
          </>
        )}
        {r.destName && <div className="truncate text-[11px] text-slate-400">{r.destName} 방면</div>}
      </div>
    </li>
  );
}

function Slot({ slot, primary }: { slot: ArrivalSlot | null; primary?: boolean }) {
  if (!slot) return null;
  const imminent = urgencyOf(slot.seconds) === "imminent";
  const crowd = slot.crowded ? CROWDED_LABEL[slot.crowded] : null;
  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 ${primary ? "" : "mt-0.5"}`}>
      <span className={imminent ? "text-[15px] font-extrabold text-ember-700" : primary ? "text-[15px] font-semibold text-slate-900" : "text-xs text-slate-500"}>
        {arrivalText(slot.seconds)}
      </span>
      {imminent && <span className="rounded-md bg-ember-500 px-1.5 py-0.5 text-[11px] font-bold text-white">곧 도착</span>}
      {slot.stops != null && <span className="text-xs text-slate-500">{slot.stops}정류장 전</span>}
      {crowd && <span className="text-[11px] text-slate-400">{crowd}</span>}
      {slot.locationName && primary && <span className="truncate text-[11px] text-slate-400">현재 {slot.locationName}</span>}
    </div>
  );
}

// 메인 탭 화면용 한 줄 요약: 노선 · 행선지 · 남은 정류장 · 도착 예정시간
export function CompactRow({ r }: { r: RouteArrival }) {
  const status = statusText(r.status);
  const slot = r.first;
  const imminent = r.status === "running" && urgencyOf(slot?.seconds ?? null) === "imminent";
  return (
    <li className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 ${imminent ? "border-ember-500 bg-ember-50" : "border-slate-100 bg-white"}`}>
      <span className={`inline-flex min-w-[3.25rem] shrink-0 justify-center rounded-md px-1.5 py-1 text-[13px] font-bold text-white ${r.status === "ended" ? "bg-slate-400" : "bg-brand-600"}`}>
        {r.routeName}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{r.destName ? `${r.destName} 방면` : ""}</span>
      {status || !slot ? (
        <span className="shrink-0 text-xs font-medium text-slate-400">{status ?? "도착 정보 없음"}</span>
      ) : (
        <span className="flex shrink-0 flex-col items-end whitespace-nowrap leading-tight">
          <span className="flex items-center gap-1.5">
            {imminent && <span className="rounded-md bg-ember-500 px-1.5 py-0.5 text-[11px] font-bold text-white">곧 도착</span>}
            <span className={`tabular-nums ${imminent ? "text-[15px] font-extrabold text-ember-700" : "text-sm font-semibold text-slate-900"}`}>{arrivalText(slot.seconds)}</span>
          </span>
          {slot.stops != null && <span className="mt-0.5 text-[11px] text-slate-400">{slot.stops}정류장 전</span>}
        </span>
      )}
    </li>
  );
}