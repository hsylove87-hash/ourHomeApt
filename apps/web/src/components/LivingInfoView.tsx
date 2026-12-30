"use client";

import { useState } from "react";
import {
  Armchair, Baby, BookOpenCheck, Building2, CalendarClock, Car, ChevronDown, Clock, Coffee,
  Dumbbell, MapPin, Package, Phone, Recycle, ShieldAlert, Trash2, Utensils,
} from "lucide-react";
import type { HolidayFacilityKind, LivingInfoData, WasteItemKind } from "@/data/living-info";

const WASTE_ICON: Record<WasteItemKind, { icon: typeof Trash2; style: string }> = {
  food: { icon: Utensils, style: "bg-ember-50 text-ember-600" },
  general: { icon: Trash2, style: "bg-slate-100 text-slate-600" },
  glass: { icon: Package, style: "bg-amber-50 text-amber-700" },
  bulky: { icon: Armchair, style: "bg-slate-100 text-slate-700" },
  recycle: { icon: Recycle, style: "bg-brand-50 text-brand-700" },
};

const HOLIDAY_ICON: Record<HolidayFacilityKind, typeof Dumbbell> = {
  gym: Dumbbell,
  study: BookOpenCheck,
  bookcafe: Coffee,
  kidscafe: Baby,
};

function telHref(phone: string) {
  return `tel:${phone.replace(/[^0-9+]/g, "")}`;
}

export function LivingInfoView({ info }: { info: LivingInfoData }) {
  const [wasteOpen, setWasteOpen] = useState(true);
  const [communityOpen, setCommunityOpen] = useState(true);
  const [parkingOpen, setParkingOpen] = useState(true);

  return (
    <div className="space-y-6">
      {/* 1. 관리사무소 안내 (최상단 강조 카드) */}
      <section aria-labelledby="office-heading" className="overflow-hidden rounded-3xl bg-brand-900 p-5 text-white sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold tracking-wide text-brand-100">
                <Building2 className="h-3.5 w-3.5 text-ember-100" />
                주요 연락처
              </span>
            </div>
            <h2 id="office-heading" className="font-serif text-xl font-bold tracking-tight sm:text-2xl">
              {info.office.title}
            </h2>
            <dl className="space-y-2 text-sm text-brand-100">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ember-100" />
                <div>
                  <dt className="sr-only">위치</dt>
                  <dd>{info.office.location}</dd>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 shrink-0 text-ember-100" />
                <div>
                  <dt className="sr-only">운영시간</dt>
                  <dd>{info.office.hours}</dd>
                </div>
              </div>
            </dl>
          </div>

          <a
            href={telHref(info.office.phone)}
            className="inline-flex shrink-0 items-center justify-center gap-2.5 rounded-2xl bg-ember-500 px-5 py-3.5 text-base font-bold text-white shadow-lift transition hover:bg-ember-600"
          >
            <Phone className="h-4 w-4" />
            <span className="tabular-nums">{info.office.phone}</span>
          </a>
        </div>
      </section>

      {/* 2. 쓰레기 배출 안내 */}
      <section aria-labelledby="waste-heading" className="card p-5 sm:p-6">
        <button
          type="button"
          onClick={() => setWasteOpen((v) => !v)}
          aria-expanded={wasteOpen}
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Recycle className="h-5 w-5" />
            </span>
            <div>
              <h2 id="waste-heading" className="text-base font-bold text-slate-900 sm:text-lg">
                {info.waste.title}
              </h2>
              <span className="mt-0.5 inline-block rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                시행일: {info.waste.effectiveFrom}
              </span>
            </div>
          </div>
          <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${wasteOpen ? "rotate-180" : ""}`} />
        </button>

        {wasteOpen && (
          <div className="mt-5 space-y-5 border-t border-slate-100 pt-5">
            {/* 4-1. 배출 요일 및 시간 */}
            <div>
              <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <CalendarClock className="h-3.5 w-3.5 text-brand-600" />
                배출 요일 및 시간
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {info.waste.schedules.map((s) => (
                  <div key={s.dayLabel} className="rounded-xl border border-brand-100 bg-brand-50/50 p-4">
                    <div className="text-xs font-bold text-brand-700">{s.dayLabel}</div>
                    <div className="mt-1 text-sm font-bold tabular-nums text-slate-900 sm:text-base">{s.timeLabel}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* 4-2. 배출 품목별 방법 */}
            <div>
              <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wide text-slate-500">품목별 배출 방법</h3>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-white">
                {info.waste.methods.map((m) => {
                  const { icon: Icon, style } = WASTE_ICON[m.kind];
                  return (
                    <li key={m.item} className="flex items-start gap-3 px-4 py-3 sm:items-center">
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${style}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
                        <div className="text-sm font-semibold text-slate-900">{m.item}</div>
                        <div className="mt-0.5 text-xs font-medium text-slate-600 sm:mt-0 sm:text-right sm:text-sm">
                          {m.method}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* 3. 커뮤니티 시설 안내 */}
      <section aria-labelledby="community-heading" className="card p-5 sm:p-6">
        <button
          type="button"
          onClick={() => setCommunityOpen((v) => !v)}
          aria-expanded={communityOpen}
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Dumbbell className="h-5 w-5" />
            </span>
            <h2 id="community-heading" className="text-base font-bold text-slate-900 sm:text-lg">
              {info.community.title}
            </h2>
          </div>
          <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${communityOpen ? "rotate-180" : ""}`} />
        </button>

        {communityOpen && (
          <div className="mt-5 space-y-5 border-t border-slate-100 pt-5">
            {/* 5-1. 단지별 연락처 */}
            <div className="grid gap-3 sm:grid-cols-2">
              {info.community.contacts.map((c) => (
                <a
                  key={c.complex}
                  href={telHref(c.phone)}
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3 transition hover:border-brand-300 hover:bg-brand-50/40"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-500">{c.complex} 커뮤니티</div>
                    <div className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">{c.phone}</div>
                  </div>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-brand-700 shadow-card">
                    <Phone className="h-4 w-4" />
                  </span>
                </a>
              ))}
            </div>

            {/* 5-2 & 5-3. 일반 운영시간 vs 시설별 운영시간 */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-4">
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Clock className="h-3.5 w-3.5 text-brand-600" />
                  일반 운영시간
                </h3>
                <dl className="space-y-1.5 text-sm">
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-500">평일</dt>
                    <dd className="font-semibold tabular-nums text-slate-900">{info.community.generalHours.weekday}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-500">주말</dt>
                    <dd className="font-semibold tabular-nums text-slate-900">{info.community.generalHours.weekend}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <dt className="text-slate-500">정기 휴무</dt>
                    <dd className="font-semibold text-ember-700">{info.community.generalHours.holiday}</dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl bg-slate-50 p-4">
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Clock className="h-3.5 w-3.5 text-brand-600" />
                  시설별 운영시간
                </h3>
                <dl className="space-y-2 text-sm">
                  {info.community.facilityHours.map((f) => (
                    <div key={f.name} className="flex items-center justify-between">
                      <dt className="font-medium text-slate-700">{f.name}</dt>
                      <dd className="font-semibold tabular-nums text-slate-900">{f.hours}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            {/* 5-4. 공휴일 운영 시설 (강조 영역) */}
            <div className="rounded-2xl border border-brand-200 bg-brand-50/60 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-brand-800 sm:text-sm">공휴일 운영 시설</h3>
                <span className="chip bg-white text-brand-700">공휴일 이용 가능</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {info.community.holidayFacilities.map((hf) => {
                  const Icon = HOLIDAY_ICON[hf.kind];
                  return (
                    <div key={hf.name} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 shadow-card">
                      <Icon className="h-4 w-4 shrink-0 text-brand-600" />
                      <span>{hf.name}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. 주차 안내 */}
      <section aria-labelledby="parking-heading" className="card p-5 sm:p-6">
        <button
          type="button"
          onClick={() => setParkingOpen((v) => !v)}
          aria-expanded={parkingOpen}
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Car className="h-5 w-5" />
            </span>
            <h2 id="parking-heading" className="text-base font-bold text-slate-900 sm:text-lg">
              {info.parking.title}
            </h2>
          </div>
          <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${parkingOpen ? "rotate-180" : ""}`} />
        </button>

        {parkingOpen && (
          <div className="mt-5 space-y-5 border-t border-slate-100 pt-5">
            {/* 6-1. 방문 차량 등록 */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">방문 차량 등록</h3>

              <div className="grid gap-3 sm:grid-cols-3">
                {info.parking.registration.steps.map((step, idx) => (
                  <div key={step} className="flex items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-semibold text-slate-800">{step}</span>
                  </div>
                ))}
              </div>

              <dl className="grid gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-slate-400">등록 방법</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">{info.parking.registration.method}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">메뉴</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">{info.parking.registration.menu}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">무료 방문 가능 시간</dt>
                  <dd className="mt-0.5 font-semibold text-brand-700">{info.parking.registration.freeHours}</dd>
                  <dd className="mt-0.5 text-[11px] text-ember-700">{info.parking.registration.overtimeNote}</dd>
                </div>
              </dl>
            </div>

            {/* 6-2. 상세 주차 운영안 */}
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-ember-100 bg-ember-50/60 px-4 py-3.5 text-sm">
              <span className="inline-flex items-center gap-1 rounded-md bg-ember-500 px-2 py-0.5 text-[11px] font-bold text-white">
                <ShieldAlert className="h-3 w-3" />
                {info.parking.policyStatus.badge}
              </span>
              <span className="font-medium text-slate-700">{info.parking.policyStatus.message}</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
