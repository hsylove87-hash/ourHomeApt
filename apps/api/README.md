# 우리 아파트 AI – API (FastAPI)

공지사항 RAG 챗봇 백엔드. Gemini(REST) + Supabase(pgvector).

## 준비
1. Supabase SQL Editor에서 `supabase/migrations/20261211000010_ai_chat.sql` 실행
2. `.env.example` → `.env` 복사 후 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, 모델명 입력
3. 설치/실행
```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -e ".[dev]"
.\.venv\Scripts\python -m app.indexer          # 공지 임베딩 (새/변경된 공지만)
.\.venv\Scripts\python -m uvicorn app.main:app --port 8000
.\.venv\Scripts\python -m pytest -q
```

## 구조
- `gemini.py` 모델명은 환경변수, 실패/한도초과 시 `GEMINI_CHAT_MODEL_FALLBACKS` 순서로 시도, 모든 호출을 `ai_usage_log`에 기록
- `indexer.py` 분할 → 임베딩 → 저장. 원문 해시가 같으면 재사용
- `rag.py` 질문 임베딩(캐시) → pgvector 검색 → 문맥 → 답변(JSON) → 출처/수치 검증. 같은 질문은 `ai_answer_cache`, 요약은 `notice_summaries` 재사용
- `verify.py` 답변의 날짜·금액이 근거 문서에 없으면 `unverified` 로 표시
- `auth.py` Supabase 토큰 검증, 입주민 인증, 분당/일일 제한

## API
- `POST /api/v1/chat` `{question, history}` → `{answer, found, sources[], unverified[], cached}`
- `GET /api/v1/notices/{id}`, `GET /api/v1/notices/{id}/summary`
- `POST /api/v1/admin/index?force=` (관리자 또는 `X-Internal-Token`)
- 한도 초과: HTTP 429 + 한국어 안내문
