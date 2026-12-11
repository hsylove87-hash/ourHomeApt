import type { Metadata, Viewport } from "next";
import "./globals.css";
import Shell from "@/components/Shell";
import { getProfile } from "@/lib/data";

export const metadata: Metadata = {
  title: "우리 아파트 AI",
  description: "광명자이더샵포레나 입주민 전용 정보 플랫폼",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { email, profile } = await getProfile();
  const user = email ? { email, name: profile?.display_name ?? email, verified: !!profile?.verified } : null;
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="font-sans">
        <Shell user={user}>{children}</Shell>
      </body>
    </html>
  );
}
