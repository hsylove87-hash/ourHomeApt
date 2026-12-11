import "server-only";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { createClient as createSessionClient } from "@/lib/supabase/server";
import { hasGeoPass } from "@/lib/geopass";

const hasSessionCookie = () => cookies().getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));

// 로그인 세션 또는 유효한 위치 출입증이 없으면 페이지가 콘텐츠(샘플 포함)를 만들지 않도록 한다.
export function hasAccess() {
  return hasSessionCookie() || hasGeoPass();
}

// 로그인 세션이 있으면 사용자 권한(RLS)으로, 없고 유효한 위치 출입증이 있으면 서버 전용 키로 읽기 전용 조회한다.
// 둘 다 없으면 DB를 호출하지 않는다(Fail-Closed).
export function createClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (hasSessionCookie()) return createSessionClient();
  if (key && hasGeoPass()) {
    return createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return denyAll();
}

function denyAll() {
  const result = { data: null, error: { message: "access denied" }, count: null };
  const chain: unknown = new Proxy(() => chain, {
    get: (_t, prop) => (prop === "then" ? (resolve: (v: unknown) => unknown) => resolve(result) : chain),
    apply: () => chain,
  });
  return {
    from: () => chain,
    rpc: () => chain,
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
  } as unknown as ReturnType<typeof createSessionClient>;
}
