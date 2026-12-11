import type { Config } from "tailwindcss";

// 디자인 방향: "로비 게시판" — 따뜻한 종이 바탕 + 숲 초록(브랜드) + 단풍 주황(강조)
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // 기존 slate 클래스가 그대로 따뜻한 중립색이 되도록 재정의
        slate: {
          50: "#f8f6f1", 100: "#f0ece3", 200: "#e3ddd0", 300: "#cfc8b8", 400: "#a39c8c",
          500: "#7a7467", 600: "#5c574b", 700: "#443f36", 800: "#2b2923", 900: "#1b1a16",
        },
        brand: {
          50: "#eef4ef", 100: "#d9e8de", 200: "#b6d2c1", 300: "#8bb7a0", 400: "#58927a", 500: "#2f7a5b",
          600: "#25644a", 700: "#1d4f3b", 800: "#173f2f", 900: "#112e22",
        },
        ember: { 50: "#fdf1ea", 100: "#fadfd0", 500: "#d9622b", 600: "#bd5121", 700: "#97401a" },
        paper: "#f5f2ec",
      },
      fontFamily: {
        sans: ["Pretendard", "-apple-system", "BlinkMacSystemFont", "Apple SD Gothic Neo", "Malgun Gothic", "sans-serif"],
        serif: ["'Noto Serif KR'", "'Nanum Myeongjo'", "serif"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(43,41,35,.04)",
        lift: "0 8px 24px -12px rgba(43,41,35,.25)",
      },
    },
  },
  plugins: [],
};
export default config;
