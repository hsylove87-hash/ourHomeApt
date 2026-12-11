"""환경변수 기반 설정. 모델명/한도는 모두 환경변수로 바꿀 수 있다 (특정 모델에 종속되지 않음)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from io import StringIO
from pathlib import Path

from dotenv import dotenv_values


def _load_env(path: Path) -> None:
    if not path.is_file():
        return
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "cp949"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        return
    for k, v in dotenv_values(stream=StringIO(text)).items():
        if v is not None and k not in os.environ:
            os.environ[k] = v


def _csv(s: str) -> list[str]:
    return [x.strip() for x in s.split(",") if x.strip()]


@dataclass
class Settings:
    app_env: str = "dev"
    cors_origins: list[str] = field(default_factory=lambda: ["http://localhost:3000"])
    supabase_url: str = ""
    supabase_service_key: str = ""
    gemini_api_key: str = ""
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    chat_model: str = "gemini-2.5-flash"
    chat_model_fallbacks: list[str] = field(default_factory=list)
    embed_model: str = "gemini-embedding-001"
    embed_dim: int = 768
    max_output_tokens: int = 4096
    thinking_budget: int | None = None
    rag_top_k: int = 6
    rag_candidates: int = 24
    rag_min_similarity: float = 0.35
    chunk_chars: int = 900
    chunk_overlap: int = 120
    max_context_chars: int = 9000
    stale_days: int = 90
    chat_rate_limit_per_min: int = 5
    daily_chat_limit: int = 0  # 0 = 사용자별 일일 한도 없음
    require_verified: bool = True
    internal_api_token: str = ""
    geo_pass_secret: str = ""

    @classmethod
    def from_env(cls, env_file: str | Path | None = None) -> "Settings":
        _load_env(Path(env_file) if env_file else Path(__file__).resolve().parents[1] / ".env")
        g = os.getenv
        thinking = g("GEMINI_THINKING_BUDGET", "").strip()
        return cls(
            app_env=g("APP_ENV", "dev"),
            cors_origins=_csv(g("CORS_ORIGINS", "http://localhost:3000")),
            supabase_url=g("SUPABASE_URL", "").rstrip("/"),
            supabase_service_key=g("SUPABASE_SERVICE_ROLE_KEY", ""),
            gemini_api_key=g("GEMINI_API_KEY", ""),
            gemini_base_url=g("GEMINI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta").rstrip("/"),
            chat_model=g("GEMINI_CHAT_MODEL", "gemini-2.5-flash"),
            chat_model_fallbacks=_csv(g("GEMINI_CHAT_MODEL_FALLBACKS", "")),
            embed_model=g("GEMINI_EMBED_MODEL", "gemini-embedding-001"),
            embed_dim=int(g("EMBED_DIM", "768")),
            max_output_tokens=int(g("GEMINI_MAX_OUTPUT_TOKENS", "4096")),
            thinking_budget=int(thinking) if thinking else None,
            rag_top_k=int(g("RAG_TOP_K", "6")),
            rag_candidates=int(g("RAG_CANDIDATES", "24")),
            rag_min_similarity=float(g("RAG_MIN_SIMILARITY", "0.35")),
            chunk_chars=int(g("CHUNK_CHARS", "900")),
            chunk_overlap=int(g("CHUNK_OVERLAP", "120")),
            max_context_chars=int(g("MAX_CONTEXT_CHARS", "9000")),
            stale_days=int(g("STALE_NOTICE_DAYS", "90")),
            chat_rate_limit_per_min=int(g("CHAT_RATE_LIMIT_PER_MIN", "5")),
            daily_chat_limit=int(g("DAILY_CHAT_LIMIT_PER_USER", "0")),
            require_verified=g("REQUIRE_VERIFIED", "1") == "1",
            internal_api_token=g("INTERNAL_API_TOKEN", ""),
            geo_pass_secret=g("GEO_PASS_SECRET", ""),
        )
