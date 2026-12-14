// Open-Meteo 날씨 조회·캐시·인사말 조합 (API Key 불필요)
// 좌표는 조회 요청에만 쓰고 저장하지 않는다. 캐시에는 날씨 값만 담는다.

export const COMPLEX_COORD = { latitude: 37.42, longitude: 126.88 } as const;
export const REGION_LABEL = "광명시 철산동";

export type Coord = { latitude: number; longitude: number };
export type Weather = {
  temperature: number;
  apparent: number;
  humidity: number;
  precipitation: number;
  windSpeed: number;
  code: number;
};
export type WeatherKind = "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm";
export type WeatherInfo = { label: string; kind: WeatherKind };

const CACHE_TTL_MS = 20 * 60 * 1000;
const CACHE_KEY = "weather:v1";
const mem = new Map<string, { at: number; data: Weather }>();

type Cached = { at: number; data: Weather };

function readStore(key: string): Cached | null {
  try {
    const raw = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(`${CACHE_KEY}:${key}`) : null;
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

function writeStore(key: string, v: Cached) {
  try {
    sessionStorage.setItem(`${CACHE_KEY}:${key}`, JSON.stringify(v));
  } catch {
    /* 저장소 사용 불가 시 메모리 캐시만 사용 */
  }
}

// cacheKey 는 좌표가 아닌 "gps" | "default" 같은 구분값
export async function fetchWeather(coord: Coord, cacheKey: string, signal?: AbortSignal): Promise<Weather> {
  const hit = mem.get(cacheKey) ?? readStore(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;

  const q = new URLSearchParams({
    latitude: coord.latitude.toFixed(3),
    longitude: coord.longitude.toFixed(3),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
    timezone: "Asia/Seoul",
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal });
  if (!res.ok) throw new Error(`weather ${res.status}`);
  const c = (await res.json())?.current;
  const data: Weather = {
    temperature: Number(c?.temperature_2m),
    apparent: Number(c?.apparent_temperature),
    humidity: Number(c?.relative_humidity_2m),
    precipitation: Number(c?.precipitation),
    windSpeed: Number(c?.wind_speed_10m),
    code: Number(c?.weather_code),
  };
  if (Object.values(data).some((v) => !Number.isFinite(v))) throw new Error("weather: invalid payload");
  const entry = { at: Date.now(), data };
  mem.set(cacheKey, entry);
  writeStore(cacheKey, entry);
  return data;
}

export function weatherInfo(code: number): WeatherInfo {
  if (code === 0) return { label: "맑음", kind: "clear" };
  if (code === 1) return { label: "대체로 맑음", kind: "clear" };
  if (code === 2) return { label: "구름 조금", kind: "clear" };
  if (code === 3) return { label: "흐림", kind: "cloudy" };
  if (code === 45 || code === 48) return { label: "안개", kind: "fog" };
  if (code >= 51 && code <= 57) return { label: "이슬비", kind: "rain" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: "비", kind: "rain" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "눈", kind: "snow" };
  if (code >= 95) return { label: "뇌우", kind: "storm" };
  return { label: "흐림", kind: "cloudy" };
}

export function timeGreeting(hour: number): string {
  if (hour >= 5 && hour < 9) return "좋은 아침이에요!";
  if (hour >= 9 && hour < 12) return "활기찬 오전이에요!";
  if (hour >= 12 && hour < 14) return "맛있는 점심 드셨나요?";
  if (hour >= 14 && hour < 18) return "기분 좋은 오후예요!";
  if (hour >= 18 && hour < 21) return "오늘 하루도 수고하셨어요!";
  return "편안한 밤 보내세요!";
}

// 강수·눈이 우선, 그다음 더위/추위, 마지막으로 하늘 상태
export function weatherLine(w: Weather): string {
  const { kind } = weatherInfo(w.code);
  if (kind === "rain" || kind === "storm") return "우산 챙기셨나요? 빗길 조심하세요.";
  if (kind === "snow") return "눈길이 미끄러우니 조심하세요.";
  if (w.apparent >= 31) return "더운 날씨에 수분 섭취 잊지 마세요.";
  if (w.apparent <= 0) return "따뜻하게 챙겨 입으세요!";
  if (kind === "clear") return "햇살이 좋은 하루예요.";
  return "하늘은 흐리지만 마음은 맑게!";
}

// 밤 시간대에는 햇살 문구가 어색하므로 하늘 문구를 생략한다
export function composeGreeting(hour: number, w: Weather | null): { greeting: string; line: string | null } {
  const greeting = timeGreeting(hour);
  if (!w) return { greeting, line: null };
  const night = hour >= 21 || hour < 5;
  const { kind } = weatherInfo(w.code);
  const skySentence = (kind === "clear" || kind === "cloudy" || kind === "fog") && w.apparent > 0 && w.apparent < 31;
  return { greeting, line: night && skySentence ? null : weatherLine(w) };
}

// ── 시간대 × 날씨 조건 문장 조합 (AI 호출 없음) ─────────────────────
type Band = "am" | "pm" | "eve" | "night";
type Cond = "rain" | "snow" | "hot" | "cold" | "clear" | "cloudy" | "fog";

const OPENERS: Record<"dawn" | "forenoon" | "lunch" | "afternoon" | "evening" | "night", string[]> = {
  dawn: ["좋은 아침이에요!", "상쾌한 아침이에요!", "안녕하세요, 좋은 아침이에요!"],
  forenoon: ["활기찬 오전이에요!", "좋은 오전이에요!", "즐거운 오전 보내고 계신가요?"],
  lunch: ["맛있는 점심 드셨나요?", "점심시간이에요!", "즐거운 점심시간이에요!"],
  afternoon: ["기분 좋은 오후예요!", "좋은 오후예요!", "나른한 오후네요!"],
  evening: ["오늘 하루도 수고하셨어요!", "오늘도 고생 많으셨어요!", "퇴근길 수고하셨어요!"],
  night: ["편안한 밤이에요.", "오늘도 고생 많으셨어요.", "고요한 밤이네요."],
};

// 날씨 조건별 · 시간대별 마무리 문장. 하늘 상태는 한 번만 언급한다.
const CLOSERS: Record<Cond, Record<Band, string[]>> = {
  clear: {
    am: ["따뜻한 햇살처럼 기분 좋은 하루 시작하세요.", "햇살 가득한 하루, 힘차게 시작해 보세요."],
    pm: ["따뜻한 햇살처럼 오늘도 여유롭고 기분 좋은 하루 보내세요.", "맑은 하늘 보며 잠시 여유를 가져보세요."],
    eve: ["맑은 하늘 아래 편안한 저녁 보내세요.", "맑은 저녁, 편안하게 쉬어 가세요."],
    night: ["맑은 밤하늘 아래 푹 쉬세요.", "오늘 하루 편안하게 마무리하세요."],
  },
  cloudy: {
    am: ["하늘은 흐리지만 마음만은 맑게 하루 시작하세요.", "구름 낀 아침이지만 오늘도 힘내세요."],
    pm: ["하늘은 흐려도 오늘도 편안한 하루 보내세요.", "흐린 날엔 따뜻한 차 한 잔으로 여유를 가져보세요."],
    eve: ["흐린 저녁이지만 포근한 시간 보내세요.", "구름 낀 저녁, 편안하게 쉬어 가세요."],
    night: ["오늘 하루 편안하게 마무리하세요.", "푹 쉬고 내일 또 힘내요."],
  },
  fog: {
    am: ["안개가 짙으니 출근길 조심하시고 기분 좋은 하루 보내세요.", "안개 낀 아침, 안전하게 하루 시작하세요."],
    pm: ["안개로 시야가 흐리니 이동 시 조심하세요.", "안개 낀 날, 안전하게 다니세요."],
    eve: ["안개가 있으니 귀가길 조심하세요.", "안개 낀 저녁, 안전하게 들어가세요."],
    night: ["안개가 있으니 늦은 외출은 조심하세요.", "푹 쉬세요, 안개 낀 밤이에요."],
  },
  rain: {
    am: ["촉촉한 빗소리와 함께 차분하고 여유로운 하루 시작하세요.", "비 오는 아침, 우산 챙기시고 빗길 조심하세요."],
    pm: ["비 오는 오후, 우산 챙기시고 빗길 조심하세요.", "빗소리 들으며 잠시 여유를 가져보세요."],
    eve: ["비 오는 저녁, 우산 챙기시고 귀가길 조심하세요.", "빗소리와 함께 따뜻한 저녁 보내세요."],
    night: ["빗소리 들으며 편안하게 쉬세요.", "비 오는 밤, 따뜻하게 푹 쉬세요."],
  },
  snow: {
    am: ["눈길이 미끄러우니 조심해서 하루 시작하세요.", "눈 내리는 아침, 따뜻하게 입고 천천히 다니세요."],
    pm: ["눈길이 미끄러우니 천천히 조심해서 다니세요.", "눈 오는 오후, 따뜻하게 보내세요."],
    eve: ["눈길 조심하시고 따뜻한 저녁 보내세요.", "눈 내리는 저녁, 귀가길 미끄럼 조심하세요."],
    night: ["눈 내리는 밤, 따뜻하게 푹 쉬세요.", "눈길 조심하시고 포근한 밤 보내세요."],
  },
  hot: {
    am: ["벌써 더운 아침이에요, 수분 섭취 잊지 마세요.", "더위가 시작되니 시원하게 하루 보내세요."],
    pm: ["시원한 물 한 잔 마시며 잠시 여유를 가져보세요.", "더운 날씨에 수분 섭취 잊지 마시고 무리하지 마세요."],
    eve: ["더운 저녁, 시원하게 쉬어 가세요.", "더위에 지친 하루, 시원한 물로 마무리하세요."],
    night: ["더운 밤이니 시원하게 푹 쉬세요.", "더위에 뒤척이지 말고 시원하게 주무세요."],
  },
  cold: {
    am: ["쌀쌀한 아침, 따뜻하게 챙겨 입고 하루 시작하세요.", "추운 아침이니 따뜻하게 입고 나서세요."],
    pm: ["쌀쌀한 날씨에 따뜻한 차 한 잔으로 몸을 녹여 보세요.", "추운 오후, 따뜻하게 챙겨 입으세요."],
    eve: ["쌀쌀한 날씨에 따뜻한 저녁 보내세요.", "추운 저녁, 따뜻한 국물로 몸을 녹여 보세요."],
    night: ["추운 밤, 따뜻하게 푹 쉬세요.", "쌀쌀하니 이불 꼭 덮고 포근한 밤 보내세요."],
  },
};

function slotOf(hour: number) {
  if (hour >= 5 && hour < 9) return "dawn" as const;
  if (hour >= 9 && hour < 12) return "forenoon" as const;
  if (hour >= 12 && hour < 14) return "lunch" as const;
  if (hour >= 14 && hour < 18) return "afternoon" as const;
  if (hour >= 18 && hour < 21) return "evening" as const;
  return "night" as const;
}

const bandOf = (slot: ReturnType<typeof slotOf>): Band =>
  slot === "dawn" || slot === "forenoon" ? "am" : slot === "lunch" || slot === "afternoon" ? "pm" : slot === "evening" ? "eve" : "night";

// 강수·눈 > 더위 > 추위 > 하늘 상태 순으로 대표 조건을 고른다
function conditionOf(w: Weather): Cond {
  const { kind } = weatherInfo(w.code);
  if (kind === "rain" || kind === "storm") return "rain";
  if (kind === "snow") return "snow";
  if (w.apparent >= 31) return "hot";
  if (w.apparent <= 3) return "cold";
  return kind === "clear" ? "clear" : kind === "fog" ? "fog" : "cloudy";
}

// 시간 인사말 + 날씨를 반영한 한마디를 이어 붙인 하나의 문장. seed 로 후보를 번갈아 고른다.
export function composeBriefing(hour: number, w: Weather, seed = 0): string {
  const slot = slotOf(hour);
  const openers = OPENERS[slot];
  const closers = CLOSERS[conditionOf(w)][bandOf(slot)];
  const s = Math.abs(Math.floor(seed));
  return `${openers[s % openers.length]} ${closers[Math.floor(s / 3) % closers.length]}`;
}
export function kstParts(now = new Date()) {
  const f = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", weekday: "short",
    hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return {
    hour: Number(p.hour) % 24,
    dayNum: Math.floor((now.getTime() + 9 * 3600000) / 86400000),
    date: `${p.year}년 ${p.month} ${p.day}일 (${p.weekday})`,
    time: `${p.hour}:${p.minute}`,
  };
}
