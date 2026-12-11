"""FastAPI 앱: /api/v1 chat, 공지 요약, 인덱싱."""
from __future__ import annotations

import hmac
import logging
import threading
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .auth import RateLimiter, authenticate, check_daily
from .config import Settings
from .gemini import GeminiClient, GeminiError, QuotaExceeded
from .indexer import Indexer
from .rag import RagEngine
from .store import Store, StoreError

log = logging.getLogger("api")

MSG_DAILY = "오늘 AI 사용 가능량을 모두 사용했습니다. 내일 다시 시도해 주세요."
MSG_MINUTE = "요청이 몰려 잠시 후 다시 시도해 주세요. (약 {sec}초 뒤)"
MSG_ERROR = "AI 답변을 만들지 못했습니다. 잠시 후 다시 시도해 주세요."


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=2000)


class ChatIn(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    history: list[Turn] = Field(default_factory=list, max_length=10)


def create_app(settings: Settings | None = None, *, store: Store | None = None,
               gemini: GeminiClient | None = None) -> FastAPI:
    s = settings or Settings.from_env()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(name)s: %(message)s")
    store = store or Store(s)
    gemini = gemini or GeminiClient(s, usage_log=store.log_usage)
    engine = RagEngine(s, store, gemini)
    limiter = RateLimiter(s.chat_rate_limit_per_min)
    index_lock = threading.Lock()

    app = FastAPI(title="우리 아파트 AI API", version="0.1.0")
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_origins, allow_methods=["*"], allow_headers=["*"], expose_headers=["Retry-After"])

    def user(authorization: str | None = Header(default=None), x_geo_pass: str | None = Header(default=None)) -> dict:
        return authenticate(s, store, authorization, x_geo_pass)

    def quota_http(e: QuotaExceeded) -> HTTPException:
        if e.daily:
            return HTTPException(429, MSG_DAILY)
        return HTTPException(429, MSG_MINUTE.format(sec=int(e.retry_after or 30)),
                             headers={"Retry-After": str(int(e.retry_after or 30))})

    @app.get("/api/v1/health")
    def health():
        return {"status": "ok", "chat_model": s.chat_model, "embed_model": s.embed_model}

    @app.post("/api/v1/chat")
    def chat(body: ChatIn, u: dict = Depends(user)):
        wait = limiter.check(u.get("key") or u["id"])
        if wait:
            raise HTTPException(429, MSG_MINUTE.format(sec=int(wait)), headers={"Retry-After": str(int(wait))})
        if u["id"]:
            check_daily(s, store, u["id"])
        try:
            return engine.answer(body.question, [t.model_dump() for t in body.history], u["id"])
        except QuotaExceeded as e:
            raise quota_http(e)
        except (GeminiError, StoreError) as e:
            log.error("chat failed: %s", e)
            raise HTTPException(502, MSG_ERROR)

    @app.get("/api/v1/notices/{notice_id}")
    def notice(notice_id: str, u: dict = Depends(user)):
        n = store.get_notices([notice_id]).get(notice_id)
        if not n:
            raise HTTPException(404, "공지를 찾을 수 없습니다.")
        return n

    @app.get("/api/v1/notices/{notice_id}/summary")
    def summary(notice_id: str, u: dict = Depends(user)):
        wait = limiter.check(u.get("key") or u["id"])
        if wait:
            raise HTTPException(429, MSG_MINUTE.format(sec=int(wait)))
        try:
            r = engine.summarize(notice_id, u["id"])
        except QuotaExceeded as e:
            raise quota_http(e)
        except (GeminiError, StoreError) as e:
            log.error("summary failed: %s", e)
            raise HTTPException(502, MSG_ERROR)
        if r is None:
            raise HTTPException(404, "공지를 찾을 수 없습니다.")
        return r

    @app.post("/api/v1/admin/index")
    def admin_index(force: bool = False, authorization: str | None = Header(default=None),
                    x_internal_token: str | None = Header(default=None)):
        ok = bool(s.internal_api_token) and hmac.compare_digest(x_internal_token or "", s.internal_api_token)
        if not ok:
            if not authorization:
                raise HTTPException(401, "인증이 필요합니다.")
            if authenticate(s, store, authorization)["role"] != "admin":
                raise HTTPException(403, "관리자만 사용할 수 있습니다.")
        if not index_lock.acquire(blocking=False):
            raise HTTPException(409, "이미 인덱싱이 진행 중입니다.")
        try:
            return Indexer(s, store, gemini).run(force=force)
        finally:
            index_lock.release()

    return app


def _default_app() -> FastAPI:
    return create_app()


try:  # uvicorn app.main:app
    app = _default_app()
except StoreError:  # 환경변수 없이 import 되는 경우(테스트 등)
    app = None  # type: ignore[assignment]
