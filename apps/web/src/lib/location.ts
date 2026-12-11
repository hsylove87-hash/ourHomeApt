export type LocationStatus = "checking" | "success" | "denied" | "unavailable" | "timeout" | "inaccurate" | "outside";

export type Fix = { latitude: number; longitude: number; accuracy: number; timestamp: number };

// 이 값보다 오차(m)가 크면 위치를 신뢰하지 않고 다시 측정하게 한다.
export const MAX_ACCURACY_M = Number(process.env.NEXT_PUBLIC_GPS_MAX_ACCURACY_M ?? 100);
const TIMEOUT_MS = 15000;

export type LocationResult =
  | { status: "success"; fix: Fix }
  | { status: Exclude<LocationStatus, "checking" | "success">; fix?: Fix };

export function statusFromError(code: number): "denied" | "unavailable" | "timeout" {
  if (code === 1) return "denied";
  if (code === 3) return "timeout";
  return "unavailable";
}

export function toFix(p: GeolocationPosition): Fix {
  const { latitude, longitude, accuracy } = p.coords;
  return { latitude, longitude, accuracy, timestamp: p.timestamp };
}

export function isAccurateEnough(fix: Fix, max = MAX_ACCURACY_M) {
  return Number.isFinite(fix.accuracy) && fix.accuracy <= max;
}

// 브라우저 위치를 1회 측정한다. 정확도가 낮으면 inaccurate 로 돌려준다.
export function requestLocation(): Promise<LocationResult> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation || (typeof window !== "undefined" && !window.isSecureContext)) {
      resolve({ status: "unavailable" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const fix = toFix(pos);
        if (!Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) resolve({ status: "unavailable" });
        else if (!isAccurateEnough(fix)) resolve({ status: "inaccurate", fix });
        else resolve({ status: "success", fix });
      },
      (err) => resolve({ status: statusFromError(err.code) }),
      { enableHighAccuracy: true, timeout: TIMEOUT_MS, maximumAge: 0 },
    );
  });
}
