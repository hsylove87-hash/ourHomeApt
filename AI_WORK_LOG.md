# AI_WORK_LOG — 우리 아파트 AI 공통 인수인계 문서

> 작성 기준: 실제 소스 코드·마이그레이션·빌드 로그를 직접 읽어 확인한 내용만 기재한다.
> 확인되지 않은 사항은 "추가 검증 필요"로 명시하고 완료 처리하지 않는다.
> 기준 커밋: `0f5ec8e`(main, origin/main과 동일).
> 각 AI Agent(Copilot / Kiro / Antigravity)는 작업 완료 후 이 문서의 해당 섹션을 갱신한다.

---

## 1. 프로젝트 개요

- 서비스: 광명자이더샵포레나 입주민 전용 웹사이트 "우리 아파트 AI"
- 목적: 아파트 소식(공지)·커뮤니티 이슈·부동산 실거래가·생활정보를 수집·요약하고, AI 챗봇으로 공지 질의응답을 제공
- 접근 정책: 단지 내부 GPS 확인(또는 로그인+입주민 인증)을 통과한 사용자만 콘텐츠 조회 가능(Fail-Closed)

### 기술 스택 (실 코드 기준)

| 영역 | 구성 |
|---|---|
| 웹 `apps/web` | Next.js `^14.2.35` App Router, React `^18.3.1`, TypeScript `^5.6.3`, Tailwind CSS 3(자체 디자인 토큰 brand/ember/paper), lucide-react, recharts, @turf/boolean-point-in-polygon·helpers, @supabase/ssr·supabase-js, @vercel/analytics `^2.0.1` |
| API `apps/api` | Python 3.11+ FastAPI(httpx, python-dotenv). Gemini는 REST 직접 호출(generateContent JSON 스키마 / batchEmbedContents) |
| 수집기 `apps/collector` | Python 패키지 `collector`. ADB+UIAutomator 기반 앱 화면 읽기(읽기 전용), 형식별 첨부 추출기(pdf/docx/xlsx/hwp/text/이미지 OCR 선택), Supabase REST 싱크 |
| DB/Storage | Supabase Postgres(+pgvector, pg_trgm), private 버킷 `notice-attachments` |
| 외부 API | 경기도 버스 도착/주변정류소(apis.data.go.kr/6410000), 국토부 실거래가 3종(매매/전월세/분양권전매, apis.data.go.kr/1613000), Open-Meteo 날씨(키 불필요) |
| 배포 | Vercel(웹). 저장소에 `vercel.json`·CI 워크플로 없음. Vercel 프로젝트의 Root Directory가 `apps/web`이라는 점은 **추가 검증 필요**(대시보드 설정 확인) |
| AI | Google Gemini(챗: gemini-2.5-flash + 폴백 모델, 임베딩: gemini-embedding-001, 768차원) |

### 디렉터리 구조

```
ourHomeApt/
├─ AI_WORK_LOG.md / AI_AGENT_GUIDE.md   # 공통 인수인계 문서(본 파일)
├─ docs/ARCHITECTURE.md                # 초기 설계서(STEP 0). 실구현과 일부 불일치(3장 참고)
├─ supabase/
│  ├─ migrations/ (17개)               # extensions→코어 테이블→인덱스→함수/트리거→RLS→storage→grants
│  │                                   # →collector→storage_usage→ai_chat→real_estate→notice_brief
│  │                                   # →community_comments→community_analysis→anon 폐기→presale→schedules
│  └─ tests/                           # PGlite 인메모리 Postgres로 마이그레이션+RLS 검증(run.mjs)
└─ apps/
   ├─ web/src/
   │  ├─ app/                          # page.tsx(홈), login, bus, chat, community, life, notices,
   │  │                                # notices/[id], realestate, settings, api/bus, api/location/verify
   │  ├─ components/                   # Shell(PC 사이드바+모바일 하단탭), LocationGate, BriefingHero,
   │  │                                # BusSection/BusAll/BusParts, issue-board, realestate-dashboard,
   │  │                                # HomeRealEstateCard, UpcomingScheduleTimeline, LivingInfoView 등
   │  ├─ lib/                          # data.ts(조회·집계), weather.ts, bus/*, geofence.ts, geopass.ts,
   │  │                                # location.ts, realestate.ts, mock.ts(샘플 폴백), supabase/*
   │  └─ data/                         # apartment-boundary.geojson(단지 경계), living-info.ts
   ├─ api/app/                         # main.py, config, auth, store(PostgREST), gemini, rag, chunking,
   │                                   # indexer, summarizer, community_analyzer, verify + tests/
   └─ collector/collector/             # cli, pipeline, molit, adb_probe, ocr, imaging, retention, models, retry
                                       # + sources(fixture/http_api/appium/adb_ui), extractors/, sinks/ + tests/, fixtures/, data/
```

### 주요 Supabase 테이블

`profiles`(role/dong/ho/verified), `notices`(external_id·content_hash 유니크, headline/brief/schedules), `notice_attachments`(sha256, extracted_text, storage_path), `community_posts`(author_hash, issue_name, post_summary, sentiment, analyzed_hash), `community_comments`, `community_topics`(30일 집계), `collection_runs`(수집 이력 통계), `document_embeddings`(vector 768 + HNSW), `real_estate_transactions`(sale/jeonse/monthly/presale), `notice_summaries`, `ai_answer_cache`, `ai_usage_log`. 미사용: `real_estate_listings`(3장 참고).

### 환경변수 파일 (이름만 기재, 값 비밀 유지)

- `apps/web/.env(.local/.example)`: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_API_BASE_URL, GEO_PASS_SECRET, SUPABASE_SERVICE_ROLE_KEY(서버 전용), NEXT_PUBLIC_GPS_MAX_ACCURACY_M, DATA_GO_KR_SERVICE_KEY, BUS_DAILY_CALL_LIMIT
- `apps/api/.env`: APP_ENV, CORS_ORIGINS, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_*(KEY/CHAT_MODEL/FALLBACKS/EMBED_MODEL/MAX_OUTPUT_TOKENS/THINKING_BUDGET), EMBED_DIM, RAG_*, CHUNK_*, MAX_CONTEXT_CHARS, STALE_NOTICE_DAYS, CHAT_RATE_LIMIT_PER_MIN, DAILY_CHAT_LIMIT_PER_USER, REQUIRE_VERIFIED, INTERNAL_API_TOKEN, GEO_PASS_SECRET(웹과 동일 값), MOLIT_API_KEY, MOLIT_LAWD_CD
- `apps/collector/.env`: SUPABASE_*, SUPABASE_STORAGE_BUCKET, AUTHOR_HASH_SALT, COLLECTOR_*(재시도/지연/데이터 폴더), COLLECT_ATTACHMENTS, MAX_UPLOAD_MB, ADB_SERIAL/DELAY/RESUME_HERE, COLLECT_OCR, COLLECT_BODY_IMAGE_FROM, MOLIT_*, MAX_LIVE_DB_MB/MAX_STORAGE_MB

### 실행·검증 명령 (Windows PowerShell 환경)

- 웹: `apps\web`에서 `node node_modules\next\dist\bin\next dev`(npx.ps1 실행정책 차단 우회), 빌드는 동일 경로 `next build`, 타입검사 `node node_modules\typescript\bin\tsc --noEmit`(= `npm run lint`)
- API: `apps\api` 가상환경 `.venv` 사용. 문서상 구동은 `uvicorn app.main:app`(런타임 구동은 별도 확인 필요, 아래 3장)
- 배치(순서): 수집 `python -m collector run --source adb_ui --board all` → 공지 요약/일정 `python -m app.summarizer` → 이슈 분석 `python -m app.community_analyzer` → 임베딩 `python -m app.indexer` → 실거래가 `python -m collector molit --months N`
- 테스트: `apps/api`·`apps/collector` 각각 pytest(`.venv\Scripts\python -m pytest -q`), `supabase/tests`는 PGlite 기반(`run.mjs`, 실행 스크립트 세부는 `tests/package.json` 확인 필요)

---

## 2. 기능별 구현 현황

상태 구분: **구현 완료 / 구현 중 / 미구현 / 추가 검증 필요**

| 기능 | 상태 | 근거·비고 |
|---|---|---|
| 홈 브리핑 및 날씨 | 구현 완료 | `lib/weather.ts`의 시간대×날씨 규칙 기반 문장 조합(`composeBriefing`) + Open-Meteo 현재날씨(20분 캐시). "AI 브리핑"은 문구이며 Gemini 호출 없음. GPS 좌표는 캐시 키(gps/default)로만 사용 |
| 버스 도착정보 | 구현 완료 | `lib/bus/server.ts` + `/api/bus`. 단지 경계(geojson) 100m 내 정류장만 노출, 정류장 목록 7일/도착 60초 캐시, 일일 호출 예산(기본 900), 실패 시 마지막 정상 데이터 표시 |
| 공지사항 및 첨부파일 수집 | 구현 완료 | `collector/sources/adb_ui_source.py`(본인 기기 앱 화면 읽기 전용, 제목+날짜 해시 external_id), `pipeline.py`(content_hash 중복 방지, sha256 첨부 중복 방지), 본문 이미지 저장(extractor=body-image → Storage). 실기기 배치 런타임은 **추가 검증 필요**(3장) |
| 공지사항 AI 요약 | 구현 완료 | 배치 `app/summarizer.py`(headline/brief/schedules를 Gemini 스키마로 생성해 `notices` 컬럼 저장) + API `GET /api/v1/notices/{id}/summary`(캐시 `notice_summaries`). 목록/상세 화면은 headline·brief 표시, 이미지 공지는 Storage signed URL로 원본 표시 |
| AI 상담/RAG 챗봇 | 구현 완료(운영 배포 확인 필요) | 웹 `/chat` + `POST /api/v1/chat`. pgvector 검색(`match_documents`)→공지 단위 문맥→Gemini JSON 답변→출처 카드·`verify.find_unverified` 수치 대조 안내. 답변 캐시(`ai_answer_cache`), 질문 임베딩 LRU, 분당/일일 한도, 429 Retry-After 처리. FastAPI 서버의 운영 호스팅·기동 방식은 미확정 |
| 도란도란 게시판 및 AI 이슈 분석 | 구현 완료 | 수집은 공지와 동일 ADB 소스(댓글 포함, 작성자는 솔트 해시). 분석 배치 `app/community_analyzer.py`(이슈 분류·한 줄 요약·감정 → `community_posts` 갱신 → `community_topics` 30일 재구성). 화면 `/community`의 `IssueBoard`가 7일/30일 이슈·키워드·감정·주간 추이·증감 시각화 |
| 부동산 실거래가 | 구현 완료(수집은 수동 배치) | `collector/molit.py`(매매/전월세/분양권전매 API, 해제 거래 제외, 월 단위 삭제 후 재삽입, 단지 키워드 필터) → `real_estate_transactions`. 화면 `/realestate` 대시보드 + 홈 `HomeRealEstateCard`(평형 그룹화, 최근가·중위값 변동률·최고가·전세가율). 데이터 없으면 빈 상태(가상 데이터 미사용) |
| GPS 기반 단지 접근 제한 | 구현 완료 | 브라우저 측정(`lib/location.ts`)→서버 재판정(`judgeLocation` + turf, 오차와 경계 거리 비교)→`POST /api/location/verify`가 HMAC 서명 `geo_pass` 쿠키(1시간) 발급. 레이아웃/페이지/버스 API가 `hasAccess()` 없으면 콘텐츠 미생성(Fail-Closed). FastAPI도 `X-Geo-Pass`를 동일 비밀키로 검증. 좌표 미저장 |
| 생활정보 | 구현 완료 | `/life` 페이지 + `src/data/living-info.ts` 정적 데이터(`LivingInfoView`) |
| Web Analytics | 추가 검증 필요(코드 반영은 완료) | `@vercel/analytics@2.0.1` 설치 + 루트 레이아웃 `<Analytics />`(App Router 전 라우트 자동 페이지뷰). tsc 통과, `next build` 2회 성공. 빌드 청크 내 계측 코드 포함은 기계적 미확증, 운영 도메인 최종 확인 필요(3장) |
| 로그인 화면 | 구현 완료 | `/login`(Supabase 이메일/비밀번호), 미들웨어 세션 갱신·리다이렉트 |
| 회원가입·동·호수 프로필 수정·관리자 승인 화면 | 미구현 | 관리자 전용 API(`POST /api/v1/admin/index`)만 존재 |
| 알림 설정 | 미구현 | `/settings`의 토글은 UI 미리보기. 프로필 표시(이메일·동호·인증상태)만 실데이터 |
| PWA·푸시 알림 | 미구현 | 설계 문서에만 존재 |

---

## 3. 주요 미완료 및 주의사항

1. **입주민 인증·관리자 화면 미구현**: 회원가입 화면, 동·호수 수정, 관리자 승인 화면, 관리자 모니터링 대시보드(수집 이력·AI 사용량 열람) 없음. `docs/ARCHITECTURE.md`의 resident_verifications/jobs/audit_logs 테이블도 마이그레이션에 없음.
2. **알림 토글은 UI 미리보기 수준**: 실제 알림 발송 없음.
3. **`run_scheduled.bat`이 구소스(http_api) 참조**: 실사용 소스는 `adb_ui`이므로 배치 파일 수정·정리 필요.
4. **AI 도우미 접근 정책 불일치**: 상단 헤더는 로그인 사용자만 활성화하지만 `/chat` 직접 접근은 위치 출입증 사용자에게도 열려 있고 API도 `X-Geo-Pass`를 허용함. 정책 확정 후 정리 필요.
5. **`real_estate_listings` 테이블은 마이그레이션에만 존재**: 가능한 소비처(`lib/data.ts`, `lib/realestate.ts`, `api/store.py`, `collector/molit.py`, `collector/sinks/supabase.py`)에서 참조 0건 확인. 유지/삭제 결정 필요.
6. **`docs/ARCHITECTURE.md`에 미구현 설계 내용 잔존**: collectors/ 경로, jobs 큐, 하이브리드 검색(FTS+RRF) 등 실구현과 불일치. 실구현 RAG는 pgvector 유사도 검색(+최근 공지 주입). 문서를 실구현에 맞춰 갱신할 것.
7. **빌드 산출물의 Git 추적 확인 결과**: Git 추적 중인 빌드 산출물은 `.pyc` 파일 15건과 `apps/web/tsconfig.tsbuildinfo` 1건이다. 이 중 현재 수정 상태인 파일은 `auth.cpython-313.pyc`, `config.cpython-313.pyc`, `main.cpython-313.pyc`, `summarizer.cpython-313.pyc`, `apps/web/tsconfig.tsbuildinfo`이다. 무시 규칙 추가·`git rm --cached` 처리는 사용자 확인 후 진행. 임의 삭제·롤백 금지.
8. **Web Analytics 운영 도메인 최종 검증 필요**: Vercel 프로젝트 → Analytics 탭 활성화 여부, 배포 후 운영 도메인에서 `insights` 스크립트/뷰 이벤트 요청 확인, Top Pages·Visitors 집계 확인이 남음. 개발 모드는 서버 전송 없음(통계 혼입 없음).
9. **비인가 요청의 200 응답은 실제 페이지 로직 검증을 의미하지 않음**: 레이아웃이 Shell/페이지 본문을 렌더하지 않고 게이트 HTML을 200으로 반환하므로, 존재하지 않는 `/notices/[id]`도 200으로 나타남. 페이지 본문 검증은 로그인 세션 또는 유효한 geo_pass 상태에서 수행할 것.
10. **공지 수집 배치의 실제 런타임 동작은 별도 검증 필요**: adb_ui 소스의 실기기 동작(기기 연결·앱 화면 상태·OCR·본문 이미지 저장), summarizer/community_analyzer/indexer 배치의 최근 실행 결과, molit 월별 수집 결과는 이번 분석에서 실행·확인하지 않았음. `collection_runs` 이력과 `apps/collector/data/logs`로 확인할 것.
11. (추가) **FastAPI 운영 배포 방식 미확정**: 저장소에 호스팅 설정(Dockerfile/워크플로)이 없고 현재 로컬 실행 전제. 운영 챗봇 사용 전 배포·기동 방식 결정 필요.

---

## 4. Git 상태 (문서 작성 시점)

- 브랜치: `main`(단일 브랜치, 다른 로컬 브랜치 없음)
- HEAD: `0f5ec8e` — "Vercel Web Analytics 연결: @vercel/analytics 패키지 추가 및 루트 레이아웃 Analytics 컴포넌트 삽입"
- 원격 동기화: `origin/main` = `0f5ec8e`(ahead/behind 0/0, 완전 동기화)
- 직전 주요 커밋 흐름: 초기 커밋 → 수집기/ADB·용량 관리 → 실데이터 연동(공지 요약·커뮤니티 분석·부동산 대시보드·브리핑) → GPS 단지 내부 접속 제한·서버 데이터 보호 → 분양권·날씨 브리핑·버스 탭·AI 헤더 → 본문 이미지 저장/OCR 대체 표시 → UI/UX 개선 → 데이터 수집 안내 UI·일정 타임라인·생활정보 페이지(`3b95e89`) → Web Analytics(`0f5ec8e`)
- 커밋 작성자 설정: 이 저장소 로컬 설정으로 `hsy <hsylove87@users.noreply.github.com>` 지정(전역 설정 아님)
- 미커밋 변경 파일(기존 빌드 산물, 임의 삭제·롤백 금지):
  - `apps/api/app/__pycache__/auth.cpython-313.pyc`
  - `apps/api/app/__pycache__/config.cpython-313.pyc`
  - `apps/api/app/__pycache__/main.cpython-313.pyc`
  - `apps/api/app/__pycache__/summarizer.cpython-313.pyc`
  - `apps/web/tsconfig.tsbuildinfo`
- `.gitignore`는 `.env*`(`!.env.example`), `node_modules/`, `.next/`, `*.log`, `*.out`, `*.err`, `*.egg-info/` 등을 무시. `__pycache__/`, `tsconfig.tsbuildinfo`는 무시 규칙에 없음
- 실행 중 프로세스: `next dev`(apps/web)가 백그라운드에서 http://localhost:3000 수신 중. FastAPI 서버는 미기동. 서버가 내려 있으면 `apps\web`에서 `node node_modules\next\dist\bin\next dev`로 재실행

---

## 5. 향후 개발 우선순위

1. 기존 오류·정책 불일치 점검: AI 도우미 진입 정책 확정(로그인 전용 여부), `run_scheduled.bat` 소스 갱신, 키워드 추출 규칙 중복 정리(`lib/data.ts`), 주간 추이 정렬의 연도 무시 문제
2. 배치 수집 구조 정리: 수집(adb_ui) → 요약/일정 → 이슈 분석 → 임베딩 → 실거래가 순서의 통합 오케스트레이터/스케줄 문서화, `collection_runs` 기반 모니터링, 실기기 런타임 검증
3. Web Analytics 운영 검증: Analytics 탭 활성화 확인, 배포 후 운영 도메인 `insights` 요청·Top Pages 집계 확인
4. 미완성 기능 개선: 회원가입·동호수 프로필 수정·관리자 승인/모니터링 화면, 알림 실구현, FastAPI 운영 배포 방식 확정, `real_estate_listings` 처리 결정, ARCHITECTURE.md 실구현 동기화, 빌드 산물 Git 추적 정리(사용자 확인 후)
5. 신규 기능 개발: 위 항목 안정화 이후 요청에 따라 확장(예: PWA, 알림 채널, 관리자 공지 직접 등록)
