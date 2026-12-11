import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export const GEO_COOKIE = "geo_pass";
export const GEO_PASS_TTL_S = 60 * 60; // 1시간

const secret = () => process.env.GEO_PASS_SECRET ?? "";
const sign = (exp: string) => createHmac("sha256", secret()).update(`geo:${exp}`).digest("hex");

// 좌표는 담지 않고 만료 시각만 서명한다. 비밀키가 없으면 발급하지 않는다(Fail-Closed).
export function issueGeoPass(): string | null {
  if (secret().length < 16) return null;
  const exp = String(Math.floor(Date.now() / 1000) + GEO_PASS_TTL_S);
  return `${exp}.${sign(exp)}`;
}

export function verifyGeoPass(token: string | undefined | null): boolean {
  if (!token || secret().length < 16) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(exp));
  return a.length === b.length && timingSafeEqual(a, b);
}

export const hasGeoPass = () => verifyGeoPass(cookies().get(GEO_COOKIE)?.value);
