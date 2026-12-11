# 광명자이더샵포레나 AI 서비스 – 설계서 (STEP 0)

> 설계 단계 문서. 기능 구현 없음. 모든 구성은 **무료 등급**으로 시작 가능하도록 선택.

## 1. 전체 시스템 아키텍처

```mermaid
flowchart LR
  U[주민/관리자 브라우저] --> FE[Next.js<br/>Vercel Hobby]
  FE -- Supabase JS: 로그인/세션 --> SA[(Supabase Auth)]
  FE -- REST + JWT --> BE[FastAPI<br/>Render/Cloud Run Free]
  BE --> DB[(Supabase Postgres<br/>+ pgvector)]
  BE --> ST[(Supabase Storage<br/>첨부파일)]
  BE --> GM[Gemini API<br/>생성 + 임베딩]
  GH[GitHub Actions cron<br/>무료 스케줄러] --> COL
  subgraph COL[수집 모듈 collectors/]
    BZ[빌리진아이 수집기]
    RE[국토부 실거래가 수집기]
    NW[뉴스/커뮤니티 수집기(확장)]
  end
  COL --> DB
  COL --> ST
  RE --> PD[공공데이터포털 API]
  BZ --> BA[빌리진아이 앱]
  BE --> ING[ingestion: 추출→청킹→임베딩]
  ING --> DB
```

### 기술 선택과 이유
| 영역 | 선택 | 이유 |
|---|---|---|
| 프론트 | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui | Vercel 무료 배포, SSR/PWA(모바일 주민 사용), 생태계 풍부 |
| 백엔드 | FastAPI (Python 3.12) | 문서 추출·AI·크롤링 라이브러리가 Python에 집중, 자동 OpenAPI 문서 |
| DB | Supabase Postgres + **pgvector** | 무료 500MB, 관계형+벡터 검색을 한 DB에서 처리(별도 벡터DB 불필요), RLS 제공 |
| 인증 | Supabase Auth (이메일/카카오 등) | 무료, JWT를 FastAPI에서 검증만 하면 됨 |
| 파일 | Supabase Storage (private bucket) | 무료 1GB, DB 권한 정책과 통합, signed URL |
| LLM | Gemini `gemini-2.5-flash`(답변) / `gemini-embedding-001`(임베딩, 768차원) | 무료 등급 존재, 한국어 양호, PDF/이미지 OCR 폴백 가능 |
| 스케줄 | GitHub Actions cron | 무료, 서버 상시 구동 불필요 (Render 무료는 슬립됨) |
| 백엔드 호스팅 | Render Free 또는 Google Cloud Run (무료 한도) | 소규모 트래픽에 충분. 컨테이너화하여 이전 용이 |
| 큐 | 초기: DB `jobs` 테이블 + FastAPI BackgroundTasks | Redis 없이 시작, 필요 시 Arq/Celery로 교체 |

### 모듈형 원칙
- 백엔드는 **도메인 모듈**(notices, community, realestate, documents, rag, auth, admin)로 분리: `router / service / repository / schemas`.
- 수집기는 `BaseCollector` 인터페이스를 구현하는 **플러그인** → 새 소스는 파일 1개 추가 + 등록.
- LLM은 `LLMProvider` 추상화(Gemini 구현체) → 모델 교체/목킹 용이.
- 문서 추출은 `Extractor` 인터페이스(확장자별 구현) → 포맷 추가 용이.

## 2. 프로젝트 디렉터리 구조 (모노레포)

```
ourHomeApt/
├─ docs/                      # 설계/운영 문서
├─ apps/
│  ├─ web/                    # Next.js
│  │  ├─ src/app/             # (public) 공지·시세·AI채팅, (auth), (admin)
│  │  ├─ src/components/
│  │  ├─ src/lib/             # supabase client, api client
│  │  └─ src/types/
│  └─ api/                    # FastAPI
│     ├─ app/
│     │  ├─ main.py
│     │  ├─ core/             # config, security(JWT), logging, deps
│     │  ├─ db/               # session, models
│     │  ├─ modules/
│     │  │  ├─ auth/          # 프로필, 역할, 입주민 인증
│     │  │  ├─ notices/
│     │  │  ├─ community/
│     │  │  ├─ realestate/
│     │  │  ├─ documents/     # 업로드, 추출, 상태
│     │  │  ├─ rag/           # 청킹, 임베딩, 검색, 프롬프트, 챗
│     │  │  └─ admin/
│     │  ├─ integrations/
│     │  │  ├─ gemini/        # LLMProvider 구현
│     │  │  ├─ molit/         # 국토부 API 클라이언트
│     │  │  └─ storage/       # Supabase Storage 래퍼
│     │  └─ extractors/       # pdf, docx, hwp, image(OCR), txt
│     ├─ tests/
│     └─ Dockerfile
├─ collectors/                # 독립 실행 수집 모듈(별도 패키지)
│  ├─ base.py                 # BaseCollector, RawItem, 재시도/레이트리밋
│  ├─ billyzen/               # 빌리진아이 (격리)
│  ├─ molit_trades/           # 실거래가
│  ├─ registry.py
│  └─ run.py                  # CLI: python -m collectors.run billyzen
├─ supabase/
│  ├─ migrations/             # SQL (스키마, RLS, 함수)
│  └─ seed.sql
├─ .github/workflows/         # ci.yml, collect-*.yml (cron)
├─ .env.example
└─ README.md
```

수집기를 `api`와 분리하는 이유: 법적/차단 리스크가 큰 코드를 격리하고, 실패해도 서비스에 영향이 없으며, GitHub Actions에서 독립 실행 가능.

## 3. 데이터 흐름도

### 3-1. 수집 → 저장 → 인덱싱
```mermaid
sequenceDiagram
  participant GH as GitHub Actions(cron)
  participant C as Collector
  participant DB as Supabase DB
  participant ST as Storage
  participant API as FastAPI ingestion
  participant G as Gemini
  GH->>C: 실행 (예: 30분마다)
  C->>C: fetch → 정규화(RawItem) → content_hash 중복검사
  C->>DB: notices/posts upsert (source, external_id)
  C->>ST: 첨부파일 업로드
  C->>DB: attachments(status=pending), jobs 생성
  API->>ST: 파일 다운로드
  API->>API: 텍스트 추출 (PDF/DOCX/HWP/OCR)
  API->>API: 청킹(500~800자, 겹침 100)
  API->>G: 임베딩 배치
  API->>DB: document_chunks(embedding vector(768)) 저장
```

### 3-2. RAG 질의
```mermaid
sequenceDiagram
  participant W as Web
  participant A as FastAPI
  participant G as Gemini
  participant D as Postgres
  W->>A: POST /chat {question} + JWT
  A->>G: 질문 임베딩
  A->>D: 하이브리드 검색(벡터 + 전문검색, 최근성 가중)
  D-->>A: top-k 청크 + 출처
  A->>G: 시스템프롬프트 + 근거 청크 + 질문
  G-->>A: 답변(스트리밍)
  A-->>W: 답변 + 출처 (SSE)
  A->>D: chat_messages, citations 저장
```

### 3-3. 부동산 시세
cron → molit 수집기(광명시 법정동코드 41210, 월별) → `real_estate_trades` upsert → 월별 집계 뷰 → `/realestate/*`. AI는 SQL 집계 결과만 근거로 요약(숫자를 LLM이 만들지 않음).

## 4. 데이터베이스 ERD (Supabase / Postgres)

```mermaid
erDiagram
  profiles ||--o{ chat_sessions : has
  profiles ||--o{ audit_logs : acts
  profiles ||--o| resident_verifications : requests
  sources ||--o{ notices : provides
  sources ||--o{ posts : provides
  sources ||--o{ collection_runs : logs
  notices ||--o{ attachments : has
  posts ||--o{ attachments : has
  attachments ||--o{ document_chunks : split_into
  notices ||--o{ document_chunks : split_into
  posts ||--o{ document_chunks : split_into
  chat_sessions ||--o{ chat_messages : has
  chat_messages ||--o{ message_citations : cites
  document_chunks ||--o{ message_citations : cited
  complexes ||--o{ real_estate_trades : has

  profiles { uuid id PK "auth.users.id"
    text display_name
    text role "resident|admin"
    text dong
    text ho
    bool verified }
  resident_verifications { uuid id PK
    uuid user_id FK
    text status "pending|approved|rejected"
    uuid reviewed_by }
  sources { uuid id PK
    text key "billyzen|molit"
    bool enabled
    jsonb config }
  notices { uuid id PK
    uuid source_id FK
    text external_id
    text title
    text body
    text category
    timestamptz published_at
    text content_hash
    text visibility "public|resident" }
  posts { uuid id PK
    uuid source_id FK
    text external_id
    text title
    text body
    text content_hash
    text ai_summary }
  attachments { uuid id PK
    uuid notice_id FK
    uuid post_id FK
    text file_name
    text storage_path
    text sha256
    text extract_status "pending|done|failed"
    text extracted_text }
  document_chunks { uuid id PK
    text owner_type "notice|post|attachment"
    uuid owner_id
    int chunk_index
    text content
    vector embedding "768"
    tsvector tsv
    jsonb meta }
  chat_sessions { uuid id PK
    uuid user_id FK
    text title }
  chat_messages { uuid id PK
    uuid session_id FK
    text role
    text content }
  message_citations { uuid message_id FK
    uuid chunk_id FK
    float score }
  complexes { uuid id PK
    text name
    text lawd_cd "41210"
    bool is_ours }
  real_estate_trades { uuid id PK
    uuid complex_id FK
    text trade_type "sale|jeonse|monthly"
    numeric area_m2
    int floor
    bigint price
    date contract_date
    text dedup_key "UNIQUE" }
  collection_runs { uuid id PK
    uuid source_id FK
    text status
    int fetched
    int inserted
    text error }
  jobs { uuid id PK
    text type "extract|embed|summarize"
    jsonb payload
    text status
    int attempts }
  audit_logs { uuid id PK
    uuid actor_id FK
    text action
    jsonb detail }
```

핵심 설계:
- `(source_id, external_id)` UNIQUE + `content_hash` → **멱등 수집/변경 감지**.
- `document_chunks`는 다형 참조 → 공지·게시글·첨부 모두 동일 RAG 인덱스.
- 인덱스: `hnsw (embedding vector_cosine_ops)`, `gin (tsv)`, `published_at`.
- **RLS**: `visibility='resident'` 데이터는 `verified=true`만 조회. 관리 테이블 쓰기는 service role(FastAPI)만. Storage는 private + signed URL.
- 무료 500MB 대응: 원문 첨부는 Storage, sha256로 중복 제거, 채팅 이력 보존기간 정책.

## 5. API 명세 초안 (REST, `/api/v1`, JWT Bearer)

| 영역 | Method / Path | 설명 | 권한 |
|---|---|---|---|
| 상태 | GET `/health` | 헬스체크 | 공개 |
| 인증 | GET `/me`, PATCH `/me` | 내 프로필/동·호 수정 | 로그인 |
| | POST `/me/verification` | 입주민 인증 요청(초대코드/증빙) | 로그인 |
| 공지 | GET `/notices?category&q&cursor&limit` | 목록 | 공개/입주민 |
| | GET `/notices/{id}` | 상세+첨부 | 〃 |
| | GET `/attachments/{id}/download` | signed URL | 〃 |
| 커뮤니티 | GET `/posts?tag&q&cursor` / `/posts/{id}` | 이슈 목록/상세(AI 요약) | 입주민 |
| | GET `/issues/trending` | 최근 핵심 이슈 요약 | 입주민 |
| 부동산 | GET `/realestate/complexes` | 단지 목록 | 공개 |
| | GET `/realestate/trades?complex_id&type&area&from&to` | 거래 목록 | 공개 |
| | GET `/realestate/stats?complex_id&area&period` | 월별 평균/건수 | 공개 |
| | GET `/realestate/summary` | AI 시세 요약 | 공개 |
| AI | POST `/chat` (SSE) | RAG 질의 `{session_id?, question, scope?}` | 입주민 |
| | GET `/chat/sessions`, `/chat/sessions/{id}`, DELETE | 대화 이력 | 본인 |
| | POST `/search` | 의미검색만 | 입주민 |
| 관리자 | GET/PATCH `/admin/verifications/{id}` | 입주민 승인/거절 | admin |
| | GET `/admin/users`, PATCH `/admin/users/{id}/role` | 사용자 관리 | admin |
| | POST/PUT/DELETE `/admin/notices` | 수동 공지 | admin |
| | POST `/admin/documents` (multipart), POST `/admin/documents/{id}/reindex` | 문서 업로드/재색인 | admin |
| | GET/PATCH `/admin/sources` | 수집원 on/off | admin |
| | POST `/admin/collect/{source_key}` | 수동 수집 | admin |
| | GET `/admin/collection-runs`, `/admin/jobs`, `/admin/audit-logs` | 모니터링 | admin |
| 내부 | POST `/internal/ingest` | 수집기→처리 트리거 (`X-Internal-Token`) | 내부 |

공통: 오류 `{code, message, detail}`, 커서 페이지네이션, 챗 레이트리밋(Gemini 무료 쿼터 보호), CORS는 웹 도메인만 허용.

## 6. 환경변수 목록

**apps/web (.env.local)**
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_API_BASE_URL=
```
**apps/api (.env)**
```
APP_ENV=dev|prod
CORS_ORIGINS=
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=        # 서버 전용, 프론트 노출 금지
SUPABASE_JWT_SECRET=              # 또는 JWKS URL
DATABASE_URL=                     # Postgres (pooler)
SUPABASE_STORAGE_BUCKET=attachments
GEMINI_API_KEY=
GEMINI_CHAT_MODEL=gemini-2.5-flash
GEMINI_EMBED_MODEL=gemini-embedding-001
EMBED_DIM=768
RAG_TOP_K=8
CHAT_RATE_LIMIT_PER_MIN=5
MOLIT_API_KEY=
MOLIT_LAWD_CD=41210
INTERNAL_API_TOKEN=
ADMIN_BOOTSTRAP_EMAIL=
RESIDENT_INVITE_CODE=
MAX_UPLOAD_MB=20
```
**collectors (GitHub Secrets / .env)**
```
BILLYZEN_BASE_URL=
BILLYZEN_USER= / BILLYZEN_PASSWORD=   # 또는 토큰
SUPABASE_URL= / SUPABASE_SERVICE_ROLE_KEY=
MOLIT_API_KEY=
API_BASE_URL= / INTERNAL_API_TOKEN=
COLLECT_USER_AGENT=
```
`.env`는 커밋 금지, `.env.example`만 저장. 운영 시크릿은 Vercel/Render/GitHub Secrets.

## 7. 핵심 모듈 상세

### RAG 구조
1. **청킹**: 제목+본문+첨부 텍스트, 500~800자/100자 겹침, 메타(제목·날짜·카테고리·URL) 포함.
2. **검색**: 하이브리드 = pgvector 코사인 top-20 + Postgres FTS(한국어는 trigram 보완) → RRF 융합 → 최근성 가중 → top-8.
3. **생성**: "제공된 근거로만 답하고 없으면 모른다고 답함, 출처 번호 표기" 프롬프트. 인용 청크를 `message_citations`에 저장해 출처 링크 표시.
4. **안전**: 개인정보(동/호, 연락처) 마스킹, 프롬프트 인젝션 방어(문서는 데이터로만 취급), 권한 범위 필터.
5. 부동산 수치 질문은 SQL 집계 결과를 컨텍스트로 주입.

### 문서 추출
PDF: PyMuPDF → 텍스트 없으면 Gemini 비전 OCR 폴백 / DOCX: python-docx / HWP·HWPX: pyhwp·XML 파싱(아파트 공지에 빈번) / 이미지: Gemini 비전. 상태 `pending→done|failed`, 실패 재시도 3회.

### 빌리진아이 수집기 (주의)
- 공개 API 존재 여부 불확실 → `BillyzenAdapter` 뒤에 격리, 방식(앱 내부 API/웹 로그인/수동 내보내기 업로드)은 사전 확인 후 결정.
- **약관·저작권·개인정보 확인 필수**, 본인 계정·저속 요청, 작성자 등 개인정보는 비저장/익명화, 관리자 수동 업로드 폴백 제공.
- 실패해도 서비스 영향 없음, `collection_runs`로 모니터링.

### 인증/관리자
Supabase Auth 로그인 → FastAPI가 JWT 검증 → `profiles.role` 확인(`require_role('admin')`). 입주민 인증: 초대코드/증빙 → 관리자 승인 → `verified=true`. 관리자 작업은 `audit_logs` 기록.

## 8. 단계별 개발 순서

| 단계 | 내용 | 완료 기준 |
|---|---|---|
| 1 | 모노레포·환경 세팅, Supabase 스키마/RLS 마이그레이션, CI | 마이그레이션 적용, `/health` OK |
| 2 | 인증·프로필·입주민 인증·관리자 기본 | 가입→승인→권한별 접근 |
| 3 | 공지 CRUD + 첨부 업로드(수동) + 목록/상세 UI | 관리자가 공지 등록/조회 |
| 4 | 문서 추출 파이프라인(PDF→DOCX→HWP→OCR) | 첨부 텍스트 저장 |
| 5 | 임베딩 + 하이브리드 검색 + RAG 챗(출처, 스트리밍) | 공지 기반 질의응답 |
| 6 | 부동산 실거래가 수집·집계·시세 화면·AI 요약 | 월별 차트, 요약 |
| 7 | 빌리진아이 수집기(방식 확정 후) + 스케줄 | 자동 수집·중복 없음 |
| 8 | 커뮤니티 이슈 요약/트렌딩, 알림 | 일간 이슈 브리프 |
| 9 | 관리자 모니터링, 쿼터 가드, 로그, 백업 | 운영 대시보드 |
| 10 | PWA·성능·보안 점검, 파일럿 배포 | 소수 주민 시범 운영 |

## 9. 리스크 & 결정 필요 사항
- 빌리진아이 데이터 접근 방식/약관 (가장 큰 불확실성) → 단계 7 이전 확인.
- 무료 한도: Supabase 500MB·7일 무활동 일시정지(cron ping으로 방지), Gemini 무료 쿼터 및 무료 등급 입력이 모델 개선에 사용될 수 있음 → 민감 정보 제외, 확장 시 유료 전환.
- Render 무료 콜드스타트 → 필요 시 Cloud Run/유료 전환.
- 공공데이터 단지명과 실제 단지명 불일치 가능 → `complexes` 수동 매핑 보정.
