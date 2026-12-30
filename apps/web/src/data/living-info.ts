export type WasteItemKind = "food" | "general" | "glass" | "bulky" | "recycle";
export type HolidayFacilityKind = "gym" | "study" | "bookcafe" | "kidscafe";

export type LivingInfoData = {
  office: {
    title: string;
    phone: string;
    location: string;
    hours: string;
  };
  waste: {
    title: string;
    effectiveFrom: string;
    schedules: { dayLabel: string; timeLabel: string }[];
    methods: { kind: WasteItemKind; item: string; method: string }[];
  };
  community: {
    title: string;
    contacts: { complex: string; phone: string }[];
    generalHours: {
      weekday: string;
      weekend: string;
      holiday: string;
    };
    facilityHours: { name: string; hours: string }[];
    holidayFacilities: { kind: HolidayFacilityKind; name: string }[];
  };
  parking: {
    title: string;
    registration: {
      method: string;
      menu: string;
      freeHours: string;
      overtimeNote: string;
      steps: string[];
    };
    policyStatus: {
      badge: string;
      message: string;
    };
  };
};

// 상시 생활정보 데이터 (관리자/DB 연동 시 이 데이터 소스만 교체하면 UI는 그대로 유지됨)
export const LIVING_INFO: LivingInfoData = {
  office: {
    title: "관리사무소",
    phone: "02-2060-6645",
    location: "2단지 커뮤니티 옆 (201동 지하 1층)",
    hours: "평일 09:00 ~ 18:00",
  },
  waste: {
    title: "쓰레기 배출 안내",
    effectiveFrom: "2026년 4월 13일부터",
    schedules: [
      { dayLabel: "일요일~월요일 배출", timeLabel: "일요일 15:00 ~ 화요일 06:00" },
      { dayLabel: "목요일 배출", timeLabel: "목요일 08:00 ~ 금요일 06:00" },
    ],
    methods: [
      { kind: "food", item: "음식물 쓰레기", method: "RFID 카드 태그 이용" },
      { kind: "general", item: "일반 쓰레기", method: "종량제 봉투에 넣어 배출" },
      { kind: "glass", item: "유리, 그릇, 화분 등", method: "산업용 마대에 넣어 배출" },
      { kind: "bulky", item: "가구, 의자, 전기장판, 카페트 등", method: "폐기물 스티커 부착 후 배출" },
      { kind: "recycle", item: "금속류, 페트병, 플라스틱, 종이(박스 등)", method: "재활용 가능 품목으로 분리 배출" },
    ],
  },
  community: {
    title: "커뮤니티 시설 안내",
    contacts: [
      { complex: "1단지", phone: "070-4122-8894" },
      { complex: "2단지", phone: "070-4161-2345" },
    ],
    generalHours: {
      weekday: "06:00 ~ 22:00",
      weekend: "06:00 ~ 22:00",
      holiday: "매주 월요일 (법정공휴일 포함)",
    },
    facilityHours: [
      { name: "스크린골프", hours: "주말 10:00 ~ 18:00" },
      { name: "독서실", hours: "24시간" },
    ],
    holidayFacilities: [
      { kind: "gym", name: "헬스장" },
      { kind: "study", name: "독서실" },
      { kind: "bookcafe", name: "북카페" },
      { kind: "kidscafe", name: "키즈카페" },
    ],
  },
  parking: {
    title: "주차 안내",
    registration: {
      method: "빌리진아이 앱 이용",
      menu: "차량출입관리",
      freeHours: "120시간 이내",
      overtimeNote: "무료 방문시간 초과 시 추가 요금 발생",
      steps: ["빌리진아이 앱 실행", "차량출입관리 메뉴 선택", "방문 차량 등록"],
    },
    policyStatus: {
      badge: "협의 중",
      message: "상세 주차 운영안은 입주자대표회의에서 협의 중입니다.",
    },
  },
};
