# AI_AGENT_GUIDE — 우리 아파트 AI 공통 작업 규칙

> 적용 대상: GitHub Copilot, Kiro, Antigravity 등 이 저장소에서 작업하는 모든 AI Agent.
> 최신 작업 상태는 `AI_WORK_LOG.md`를 먼저 읽는다. 이 규칙과 사용자의 직접 지시가 충돌하면 사용자 지시를 우선하고, 충돌 내용을 사용자에게 명시한다.

## 기본 원칙

1. **기존 프로젝트 구조와 기술 스택을 유지한다.** 모노레포 구성(`apps/web` = Next.js 14 App Router + TypeScript + Tailwind 3, `apps/api` = FastAPI, `apps/collector` = Python 수집기, `supabase/migrations`)과 프레임워크·주요 라이브러리 버전을 바꾸는 리팩터링을 하지 않는다.
2. **기존 UI 디자인 시스템과 반응형 구조를 유지한다.** 자체 디자인 토큰(brand/ember/paper), `components/ui.tsx` 기반 카드·칩 스타일, PC 사이드바 + 모바일 하단 탭(`Shell.tsx`) 구조를 유지하고, 요청 없는 시각적 재편을 하지 않는다.
3. **요청하지 않은 기존 기능을 삭제하지 않는다.** 사용하지 않는 코드·테이블로 보여도(예: `real_estate_listings`, `lib/mock.ts` 샘플 폴백) 삭제·제거는 사용자 승인 후에만 한다.
4. **작업 전 관련 파일과 데이터 흐름을 직접 확인한다.** 구현체는 문서가 아니라 코드 기준으로 판단한다(`docs/ARCHITECTURE.md`는 설계 문서이며 실구현과 불일치가 있음). 확인되지 않은 사항은 "확인 필요"로 보고하고 임의로 완료 처리하지 않는다.
5. **기능 수정 전 영향 범위를 분석한다.** 주요 결합점: 루트 레이아웃과 `hasAccess()`/`geo_pass` 게이트(모든 페이지가 이 흐름을 통과), `lib/supabase/data-client.ts`(세션 사용자는 RLS 클라이언트, 출입증 사용자는 서버 키 읽기 전용, 무자격은 Fail-Closed), `collection_runs` 기반 수집 이력, RLS 정책(notices/community 등은 verified 사용자만 읽기). 수정이 미치는 페이지·배치·API를 먼저 나열한다.

## 데이터·외부 서비스 규칙

6. **Supabase DB 및 Storage 구조를 임의로 변경하지 않는다.** `supabase/migrations/*.sql` 신규 추가도 사용자 확인 후에만 하고, 기존 마이그레이션 파일을 수정·삭제하지 않는다. 운영 DB/Storage를 직접 수정하는 SQL·스크립트 실행(스키마/RLS/버킷 변경, 대량 삭제)은 사전 승인 대상이다. 무료 등급 한도 보호 로직(`collector/retention.py`, MAX_LIVE_DB_MB/MAX_STORAGE_MB)을 비활성화하지 않는다.
7. **Gemini API 호출량과 비용을 고려한다.** 배치 간 sleep(summarizer/community_analyzer 약 7초, indexer 청크 배치 약 25초), 캐시(`notice_summaries`, `ai_answer_cache`, 질문 임베딩 LRU), 모델 폴백 체인을 유지한다. 전체 재생성(`--force`)·대량 재임베딩은 사용자 승인 후에만 실행한다. 버스 API 일일 한도(`BUS_DAILY_CALL_LIMIT`)와 캐시(정류장 7일/도착 60초)도 동일하게 유지한다.
8. **API Key 및 환경변수를 보호한다.** `.env`, `.env.local`, `.env.*` 파일의 값을 출력·커밋·로그에 남기지 않는다. 필요 시 변수 이름만 다룬다. 서비스 롤 키는 서버 전용이며 프론트 번들에 노출되지 않게 한다.
9. **GPS 접근 제한은 클라이언트뿐 아니라 서버/API 접근도 함께 고려한다.** 위치 판정·geo_pass 발급(`app/api/location/verify` + `lib/geofence.ts`/`lib/geopass.ts`)과 검증(웹 `hasAccess()`, FastAPI `auth.verify_geo_pass`)이 한 쌍이다. 새 데이터 노출 경로(페이지·API 라우트)는 반드시 `hasAccess()` 또는 API 인증 뒤에 둔다. 좌표를 저장·로깅하지 않는다.

## 협업·Git 규칙

10. **한 번에 하나의 AI Agent만 코드를 수정한다.** 작업 시작 전 다른 Agent의 진행 중 변경(미커밋 수정·새 브랜치)이 있으면 시작을 멈추고 사용자에게 조정을 요청한다.
11. **작업 시작 전 `git status`와 최근 커밋을 확인한다.** 현재 상태 요약은 `AI_WORK_LOG.md` 4장에 있지만, 항상 실시간 상태로 재확인한다.
12. **작업 완료 후 `AI_WORK_LOG.md`를 갱신한다.** 변경 기능의 상태(구현 완료/구현 중/미구현/추가 검증 필요), 검증 방법과 결과, 새로 발견한 주의사항, Git 상태를 반영한다.
13. **`.env.local` 등 민감 파일을 커밋하지 않는다.** 무시 규칙(`.env*`, `!.env.example`)을 유지하고, 실수로 추적된 경우 사용자에게 보고 후 처리한다.
14. **다른 Agent의 미커밋 변경사항을 임의로 초기화하지 않는다.** `git reset --hard`, `git checkout -- <path>`, 강제 push, 추적 파일 삭제를 금지한다. 기존 미커밋 빌드 산물(`__pycache__/*.pyc`, `tsconfig.tsbuildinfo`)도 보존한다.
15. **Git commit 및 push 전 사용자 확인을 받는다.** 커밋 범위(파일 목록)와 메시지를 먼저 제안하고 승인 후 실행한다. push는 origin/main 동기화 상태를 확인한 뒤 진행한다. 커밋 작성자는 저장소 로컬 설정(`hsy <hsylove87@users.noreply.github.com>`)을 사용한다.

## 참고: 자주 쓰는 위치

- 페이지·조회 로직: `apps/web/src/app/**`, `apps/web/src/lib/data.ts`
- 접근 제한: `apps/web/src/middleware.ts`, `apps/web/src/lib/geofence.ts`, `lib/geopass.ts`, `lib/supabase/data-client.ts`, `apps/api/app/auth.py`
- AI/RAG: `apps/api/app/rag.py`, `gemini.py`, `indexer.py`, `summarizer.py`, `community_analyzer.py`, `verify.py`
- 수집: `apps/collector/collector/{cli,pipeline,molit,adb_probe,retention}.py`, `sources/adb_ui_source.py`, `sinks/supabase.py`, `extractors/`
- 시세 계산: `apps/web/src/lib/realestate.ts`
- 웹 실행(Windows): `apps\web`에서 `node node_modules\next\dist\bin\next dev`(npx.ps1 실행정책 차단 우회), 타입검사 `node node_modules\typescript\bin\tsc --noEmit`

---

## AI 작업 문서 자동 갱신 규칙

앞으로 모든 AI Agent는 프로젝트의 소스코드, 기능, UI/UX 변경 작업이 완료될 때마다 `AI_WORK_LOG.md`를 갱신해야 한다.

### 1. 소스코드 변경
- 변경한 주요 파일과 변경 목적 기록
- 기존 기능에 미친 영향 기록

### 2. 신규 기능 개발
- 신규 기능명 및 구현 내용 기록
- 관련 페이지, API, DB 변경사항 기록
- 구현 완료 여부 기록

### 3. UI/UX 변경
- 변경한 화면과 컴포넌트 기록
- 디자인 및 사용자 경험 변경 내용 기록

### 4. 오류 수정
- 발생 원인
- 수정한 파일
- 해결 방법
- 테스트 결과 기록

### 5. DB 및 API 변경
- 테이블, 컬럼, RLS, API 변경사항 기록
- 마이그레이션 여부 및 영향 범위 기록

### 필수 규칙
- 실제로 변경한 내용만 기록한다.
- 테스트하지 않은 항목은 검증 완료로 표시하지 않는다.
- 기존 작업 이력을 임의로 삭제하지 않는다.
- 변경사항이 없는 작업은 불필요하게 기록하지 않는다.
- `AI_WORK_LOG.md` 갱신은 코드 작업 완료의 필수 단계로 취급한다.
- `AI_AGENT_GUIDE.md`는 사용자 승인 없이 변경하지 않는다.
