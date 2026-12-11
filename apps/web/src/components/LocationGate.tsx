"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Building2, Loader2, MapPin, MapPinOff, RefreshCw, TimerOff, Crosshair } from "lucide-react";
import { MAX_ACCURACY_M, requestLocation, type Fix, type LocationStatus } from "@/lib/location";
import { judgeLocation } from "@/lib/geofence";

const FixContext = createContext<Fix | null>(null);
const PassContext = createContext<string | null>(null);
// 챗봇 등 FastAPI 호출 시 X-Geo-Pass 헤더로 보내는 위치 출입증
export const useGeoPass = () => useContext(PassContext);
// 위치 확인이 끝난 뒤 다른 컴포넌트가 최근 좌표를 읽을 때 사용
export const useLocationFix = () => useContext(FixContext);

const VIEW: Record<Exclude<LocationStatus, "checking" | "success">, { icon: typeof MapPin; title: string; body: string }> = {
  denied: {
    icon: MapPinOff,
    title: "서비스 이용을 위해 위치정보 접근 권한을 허용해 주세요.",
    body: "브라우저 주소창 왼쪽의 자물쇠(사이트 설정) → 위치 → '허용'으로 바꾼 뒤 '다시 시도'를 눌러 주세요. 모바일은 기기 설정 → 브라우저 앱 → 위치 권한도 확인해 주세요.",
  },
  outside: {
    icon: MapPinOff,
    title: "우리 아파트 AI는 광명자이더샵포레나 단지 내부에서만 이용할 수 있습니다.",
    body: "현재 위치가 서비스 이용 가능 영역을 벗어났습니다.",
  },
  unavailable: {
    icon: MapPinOff,
    title: "현재 위치를 확인할 수 없습니다. 다시 시도해 주세요.",
    body: "기기의 위치 서비스(GPS)가 켜져 있는지, 보안 연결(https)로 접속했는지 확인해 주세요.",
  },
  timeout: {
    icon: TimerOff,
    title: "위치 확인 시간이 초과되었습니다.",
    body: "창가나 실외에서 다시 시도하면 더 빨리 측정됩니다.",
  },
  inaccurate: {
    icon: Crosshair,
    title: "위치 정확도가 낮아 다시 측정이 필요합니다.",
    body: `위치 오차가 허용 범위(약 ${MAX_ACCURACY_M}m)보다 크거나 단지 경계와 가까워 판정이 불확실합니다. 위치 서비스를 켜고 창가나 실외에서 다시 측정해 주세요.`,
  },
};

export default function LocationGate({ children, bypass = false, allowed = true }: { children: React.ReactNode; bypass?: boolean; allowed?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [pass, setPass] = useState<string | null>(null);
  // 로그인 화면과 관리자 계정은 GPS 확인을 거치지 않는다.
  const exempt = bypass || pathname.startsWith("/login");
  const [status, setStatus] = useState<LocationStatus>("checking");
  const [fix, setFix] = useState<Fix | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const running = useRef(false);

  const check = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setStatus("checking");
    const r = await requestLocation();
    let next: LocationStatus = r.status;
    let issued: string | null = null;
    if (r.status === "success") {
      // 단지 내부 판정과 출입증 발급은 서버가 다시 수행한다.
      try {
        const res = await fetch("/api/location/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ latitude: r.fix.latitude, longitude: r.fix.longitude, accuracy: r.fix.accuracy }),
        });
        const j = (await res.json().catch(() => ({}))) as { verdict?: string; pass?: string };
        next = j.verdict === "inside" && j.pass ? "success" : j.verdict === "outside" ? "outside" : j.verdict === "uncertain" ? "inaccurate" : "unavailable";
        issued = next === "success" ? j.pass! : null;
      } catch {
        next = "unavailable";
      }
    }
    setAccuracy(r.fix ? Math.round(r.fix.accuracy) : null);
    setFix(next === "success" && r.fix ? r.fix : null);
    setPass(issued);
    setStatus(next);
    // 출입증 쿠키가 생겼으므로 서버 컴포넌트 데이터를 다시 불러온다.
    if (next === "success") startTransition(() => router.refresh());
    running.current = false;
  }, [router]);
  useEffect(() => {
    if (exempt) return;
    check();
    // 뒤로/앞으로 가기로 캐시(bfcache)에서 복원될 때도 다시 확인
    const onShow = (e: PageTransitionEvent) => e.persisted && check();
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [check, exempt]);

  // 출입증이 만료되어 서버가 콘텐츠를 보내지 않으면 다시 위치를 확인한다.
  useEffect(() => {
    if (!exempt && !allowed && status === "success" && !refreshing) check();
  }, [exempt, allowed, status, refreshing, check]);

  if (exempt || (status === "success" && !refreshing && allowed))
    return (<PassContext.Provider value={pass}><FixContext.Provider value={fix}>{children}</FixContext.Provider></PassContext.Provider>);

  const busy = status === "checking" || status === "success";
  const v = busy ? null : VIEW[status as keyof typeof VIEW];
  const Icon = v?.icon ?? MapPin;

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-900 px-5 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ember-500 text-white">
            <Building2 className="h-5 w-5" />
          </span>
          <span className="font-serif text-lg font-bold text-white">우리 아파트 AI</span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-[#fffdf9] p-7 text-center shadow-lift" role="status" aria-live="polite">
          <div className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full ${busy ? "bg-brand-50 text-brand-600" : "bg-ember-50 text-ember-600"}`}>
            {busy ? <Loader2 className="h-7 w-7 animate-spin" /> : <Icon className="h-7 w-7" />}
          </div>

          {busy ? (
            <>
              <h1 className="font-serif text-lg font-bold text-slate-900">현재 위치를 확인하고 있습니다.</h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">브라우저가 위치 권한을 물어보면 &lsquo;허용&rsquo;을 눌러 주세요.</p>
            </>
          ) : (
            <>
              <h1 className="font-serif text-lg font-bold leading-snug text-slate-900">{v!.title}</h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">{v!.body}</p>
              {status === "inaccurate" && accuracy !== null && (
                <p className="mt-3 inline-block rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-600">측정된 오차 약 {accuracy}m</p>
              )}
              <button
                onClick={check}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-700"
              >
                <RefreshCw className="h-4 w-4" /> 다시 시도
              </button>
            </>
          )}
        </div>
        <p className="mt-5 text-center text-xs leading-relaxed text-brand-200/70">
          입주민 전용 서비스입니다. 위치 정보는 단지 내부 여부를 확인하는 목적으로만 사용되며, 서버에 저장하거나 기록하지 않습니다. 위치 확인은 일반 사용자의 단지 외부 접속을 제한하기 위한 기능이며 위치를 증명하는 보안 수단은 아닙니다.
        </p>
        <p className="mt-3 text-center text-xs text-brand-200/80">
          계정이 있으신가요?{" "}
          <a href="/login" className="font-semibold text-white underline underline-offset-2">로그인</a>
        </p>
      </div>
    </main>
  );
}
