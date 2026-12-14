export type Notice = { id: string; title: string; summary: string; category: string; date: string; pinned?: boolean };
export type Issue = { id: string; title: string; summary: string; tag: string; sentiment: "긍정" | "부정" | "중립"; posts: number; comments: number };

export const APT_NAME = "광명자이더샵포레나";

export const notices: Notice[] = [
  { id: "n1", title: "12월 승강기 정기점검 안내 (101~105동)", summary: "12/16(화) 오전 10시~오후 4시, 동별 순차 점검으로 약 30분간 운행이 중단됩니다.", category: "시설", date: "2026-12-10", pinned: true },
  { id: "n2", title: "동절기 난방 설비 점검 및 민원 접수", summary: "세대 내 난방 이상은 관리사무소로 접수해 주세요. 접수 순서대로 12/20까지 방문 점검합니다.", category: "관리", date: "2026-12-09" },
  { id: "n3", title: "11월 관리비 부과 내역 공지", summary: "전월 대비 평균 4.2% 증가했으며 난방비 증가분이 주된 원인입니다.", category: "관리비", date: "2026-12-05" },
  { id: "n4", title: "단지 내 어린이집 정원 추가 모집", summary: "12/12까지 신청 가능하며 입주민 자녀 우선 배정됩니다.", category: "생활", date: "2026-12-03" },
];

export const issues: Issue[] = [
  { id: "i1", title: "지하주차장 이중주차 민원 급증", summary: "저녁 시간대 B2 구역 이중주차로 출차 불편 호소. 주차 구획 재배정과 순찰 강화 요구가 다수입니다.", tag: "주차", sentiment: "부정", posts: 24, comments: 138 },
  { id: "i2", title: "커뮤니티센터 헬스장 운영시간 연장 제안", summary: "평일 22시까지 연장 요청에 공감 의견이 많으며, 입주자대표회의 안건 상정을 제안합니다.", tag: "커뮤니티시설", sentiment: "긍정", posts: 15, comments: 76 },
  { id: "i3", title: "택배 분실 및 무인택배함 용량 부족", summary: "연휴 전후 무인택배함이 포화되어 분실 우려가 커졌다는 의견이 이어집니다.", tag: "택배", sentiment: "중립", posts: 11, comments: 52 },
  { id: "i4", title: "단지 앞 신호등 설치 요청 서명 운동", summary: "통학로 안전을 위해 신호등 설치 서명이 진행 중이며 참여 인원이 늘고 있습니다.", tag: "안전", sentiment: "긍정", posts: 9, comments: 64 },
];

export const issueTrend = [
  { week: "11월 3주", 주차: 12, 관리비: 8, 시설: 6, 안전: 3 },
  { week: "11월 4주", 주차: 15, 관리비: 14, 시설: 7, 안전: 4 },
  { week: "12월 1주", 주차: 19, 관리비: 9, 시설: 11, 안전: 6 },
  { week: "12월 2주", 주차: 24, 관리비: 7, 시설: 12, 안전: 9 },
];

export const sentimentShare = [
  { name: "긍정", value: 38, color: "#2f7a5b" },
  { name: "중립", value: 34, color: "#a39c8c" },
  { name: "부정", value: 28, color: "#d9622b" },
];

export const keywords = [
  { word: "이중주차", count: 64 }, { word: "관리비", count: 51 }, { word: "택배", count: 43 },
  { word: "엘리베이터", count: 38 }, { word: "헬스장", count: 31 }, { word: "신호등", count: 27 },
  { word: "층간소음", count: 24 }, { word: "난방", count: 19 },
];

export const priceTrend = [
  { month: "25.12", 매매: 118000, 전세: 62000 }, { month: "26.01", 매매: 118500, 전세: 62500 },
  { month: "26.02", 매매: 119800, 전세: 63000 }, { month: "26.03", 매매: 121000, 전세: 63500 },
  { month: "26.04", 매매: 122500, 전세: 64000 }, { month: "26.05", 매매: 122000, 전세: 64500 },
  { month: "26.06", 매매: 123500, 전세: 65000 }, { month: "26.07", 매매: 124800, 전세: 65800 },
  { month: "26.08", 매매: 124000, 전세: 66000 }, { month: "26.09", 매매: 125500, 전세: 66500 },
  { month: "26.10", 매매: 126800, 전세: 67000 }, { month: "26.11", 매매: 127500, 전세: 67800 },
];

export const volumeTrend = priceTrend.map((p, i) => ({ month: p.month, 거래량: [4, 5, 3, 7, 8, 6, 9, 7, 5, 8, 10, 7][i] }));

export type Trade = { id: string; date: string; type: "매매" | "전세" | "월세" | "분양권전매"; area: number; floor: number; price: string };
export const trades: Trade[] = [
  { id: "t1", date: "2026-11-28", type: "매매", area: 84, floor: 15, price: "12억 9,000" },
  { id: "t2", date: "2026-11-24", type: "전세", area: 84, floor: 9, price: "6억 8,000" },
  { id: "t3", date: "2026-11-19", type: "매매", area: 59, floor: 21, price: "9억 6,500" },
  { id: "t4", date: "2026-11-15", type: "월세", area: 59, floor: 6, price: "보 1억 / 월 130" },
  { id: "t5", date: "2026-11-09", type: "매매", area: 84, floor: 4, price: "12억 2,000" },
  { id: "t6", date: "2026-11-02", type: "전세", area: 59, floor: 12, price: "5억 3,000" },
];

export const priceSummary = [
  { label: "84㎡ 평균 매매가", value: "12억 7,500만", delta: 0.6, note: "전월 대비" },
  { label: "84㎡ 평균 전세가", value: "6억 7,800만", delta: 1.2, note: "전월 대비" },
  { label: "이번 달 거래량", value: "7건", delta: -30, note: "전월 대비", unit: "%" },
  { label: "전세가율", value: "53.2%", delta: 0.3, note: "전월 대비", unit: "%p" },
];

export const quickQuestions = [
  "이번 주 승강기 점검 일정 알려줘",
  "11월 관리비가 왜 올랐어?",
  "주차 관련 최근 공지 요약해줘",
  "커뮤니티센터 이용 방법은?",
];

export type Source = { title: string; date: string };
export type ChatMsg = { id: string; role: "user" | "assistant"; content: string; sources?: Source[] };

export const initialChat: ChatMsg[] = [
  { id: "m0", role: "assistant", content: "안녕하세요! 광명자이더샵포레나 입주민을 위한 AI 도우미입니다. 공지사항, 관리비, 시설 이용 등 궁금한 점을 물어보세요." },
];

export function mockAnswer(q: string): ChatMsg {
  const answers: { key: RegExp; content: string; sources: Source[] }[] = [
    { key: /승강기|엘리베이터/, content: "12월 승강기 정기점검은 **12/16(화) 오전 10시~오후 4시**에 101~105동 순서로 진행됩니다. 동별 약 30분간 운행이 중단되니 이 시간대 이동은 미리 계획해 주세요.", sources: [{ title: "12월 승강기 정기점검 안내", date: "2026-12-10" }] },
    { key: /관리비/, content: "11월 관리비는 전월 대비 평균 **4.2% 증가**했습니다. 공지에 따르면 주된 원인은 난방비 증가이며, 세대별 상세 내역은 관리비 고지서에서 확인할 수 있습니다.", sources: [{ title: "11월 관리비 부과 내역 공지", date: "2026-12-05" }] },
    { key: /주차/, content: "최근 주차 관련으로는 지하 B2 구역 이중주차 민원이 늘고 있습니다. 관리사무소에서 순찰 강화와 구획 재배정을 검토 중이라는 의견이 커뮤니티에 올라와 있습니다.", sources: [{ title: "지하주차장 이중주차 민원 (커뮤니티 이슈)", date: "2026-12-08" }] },
  ];
  const hit = answers.find((a) => a.key.test(q));
  return {
    id: crypto.randomUUID(),
    role: "assistant",
    content: hit?.content ?? "관련된 공지를 찾지 못했어요. 질문을 조금 더 구체적으로 알려 주시거나 관리사무소에 문의해 주세요. (현재는 샘플 데이터 기반 데모입니다)",
    sources: hit?.sources,
  };
}
