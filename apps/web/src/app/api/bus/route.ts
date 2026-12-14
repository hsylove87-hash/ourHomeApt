import { NextResponse } from "next/server";
import { hasAccess } from "@/lib/supabase/data-client";
import { getBusArrivals, getBusTab } from "@/lib/bus/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 보호 대상 API: 로그인 세션 또는 유효한 위치 출입증이 없으면 데이터를 반환하지 않는다.
export async function GET(req: Request) {
  if (!hasAccess()) return NextResponse.json({ error: "access denied" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  // ?tab=1&station=ID : 정류장 탭 화면(선택한 정류장만 조회)
  if (sp.get("tab")) {
    const id = Number(sp.get("station"));
    return NextResponse.json(await getBusTab(Number.isFinite(id) && id > 0 ? id : null), { headers: { "Cache-Control": "no-store" } });
  }
  const n = Number(sp.get("limit"));
  const limit = Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 50) : 3;
  return NextResponse.json(await getBusArrivals(limit), { headers: { "Cache-Control": "no-store" } });
}
