import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/react";
import "./globals.css";
import Shell from "@/components/Shell";
import LocationGate from "@/components/LocationGate";
import { getProfile, getHeaderInfo } from "@/lib/data";
import { hasGeoPass } from "@/lib/geopass";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: "우리 아파트 AI",
  description: "광명자이더샵포레나 입주민 전용 정보 플랫폼",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#112e22" };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { email, profile } = await getProfile();
  const user = email ? { email, name: profile?.display_name ?? email, verified: !!profile?.verified } : null;
  const bypass = !!user && (profile?.verified === true || profile?.role === "admin");
  // 서버에서 접근 허용 여부를 판단해, 허용 전에는 페이지 콘텐츠를 응답에 포함하지 않는다.
  const allowed = bypass || (headers().get("x-pathname") ?? "").startsWith("/login") || hasGeoPass();
  const info = allowed ? await getHeaderInfo() : null;
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@600;700;900&display=swap"
        />
      </head>
      <body className="font-sans">
        <LocationGate bypass={bypass} allowed={allowed}>
          {allowed ? <Shell user={user} info={info}>{children}</Shell> : null}
        </LocationGate>
        {/* Vercel Web Analytics: 운영 배포에서만 페이지뷰를 서버로 전송(개발 모드는 콘솔 로그만). 개인정보·위치 좌표 수집 없음. */}
        <Analytics />
      </body>
    </html>
  );
}
