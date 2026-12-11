import { NextResponse } from "next/server";
import { judgeLocation } from "@/lib/geofence";
import { GEO_COOKIE, GEO_PASS_TTL_S, issueGeoPass } from "@/lib/geopass";

const MAX_ACCURACY_M = Number(process.env.NEXT_PUBLIC_GPS_MAX_ACCURACY_M ?? 100);

// 서버에서 다시 단지 내부 여부를 판정하고, 통과하면 서명된 출입증(쿠키)을 발급한다. 좌표는 저장하지 않는다.
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const { latitude, longitude, accuracy } = b ?? {};
  if (![latitude, longitude, accuracy].every((v) => typeof v === "number")) {
    return NextResponse.json({ verdict: "invalid" }, { status: 400 });
  }
  if (accuracy > MAX_ACCURACY_M) return NextResponse.json({ verdict: "uncertain" }, { status: 403 });

  const j = judgeLocation(latitude, longitude, accuracy);
  if (j.verdict !== "inside") return NextResponse.json({ verdict: j.verdict }, { status: j.verdict === "invalid" ? 400 : 403 });

  const pass = issueGeoPass();
  if (!pass) return NextResponse.json({ verdict: "invalid" }, { status: 500 });

  const res = NextResponse.json({ verdict: "inside", pass });
  res.cookies.set(GEO_COOKIE, pass, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: GEO_PASS_TTL_S });
  return res;
}
