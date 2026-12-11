"""Gemini REST 클라이언트 (SDK 없이 httpx). 모델명은 설정값이며, 실패 시 대체 모델로 넘어간다.

- 호출 로그(usage_log)와 429(요청 제한) 처리를 한 곳에서 담당한다.
- 일일 한도(PerDay) 초과는 재시도해도 소용없으므로 즉시 QuotaExceeded 로 알린다.
"""
from __future__ import annotations

import logging
import math
import re
import time
from typing import Callable

import httpx

from .config import Settings

log = logging.getLogger("gemini")


class GeminiError(RuntimeError):
    pass


class QuotaExceeded(GeminiError):
    def __init__(self, message: str, *, daily: bool = False, retry_after: float | None = None):
        super().__init__(message)
        self.daily = daily
        self.retry_after = retry_after


def _normalize(v: list[float]) -> list[float]:
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


def _retry_delay(err: dict) -> float | None:
    for d in err.get("details", []) or []:
        rd = d.get("retryDelay")
        if rd:
            m = re.match(r"([\d.]+)s", str(rd))
            if m:
                return float(m.group(1))
    return None


def _is_daily(err: dict) -> bool:
    return "PerDay" in str(err)


class GeminiClient:
    def __init__(self, s: Settings, *, http: httpx.Client | None = None,
                 usage_log: Callable[[dict], None] | None = None, sleep=time.sleep):
        self.s = s
        self.http = http or httpx.Client(timeout=60)
        self.usage_log = usage_log or (lambda _row: None)
        self._sleep = sleep

    # ---- 저수준 ----
    def _post(self, model: str, method: str, body: dict, *, kind: str, user_id: str | None) -> dict:
        if not self.s.gemini_api_key:
            raise GeminiError("GEMINI_API_KEY 가 설정되지 않았습니다")
        url = f"{self.s.gemini_base_url}/models/{model}:{method}"
        started = time.time()
        for attempt in (1, 2):
            try:
                r = self.http.post(url, json=body, headers={"x-goog-api-key": self.s.gemini_api_key})
            except httpx.HTTPError as e:
                self._log(kind, model, "error", started, user_id, error=f"{type(e).__name__}: {e}")
                raise GeminiError("AI 서버에 연결하지 못했습니다") from e
            if r.status_code == 200:
                data = r.json()
                meta = data.get("usageMetadata") or {}
                self._log(kind, model, "ok", started, user_id,
                          tokens_in=meta.get("promptTokenCount"), tokens_out=meta.get("candidatesTokenCount"))
                return data
            err = {}
            try:
                err = r.json().get("error", {})
            except ValueError:
                pass
            if r.status_code == 429:
                delay = _retry_delay(err)
                daily = _is_daily(err)
                # 분당 한도이고 짧게 기다리면 되는 경우 1회만 재시도
                if attempt == 1 and not daily and delay is not None and delay <= 15:
                    self._sleep(delay + 0.5)
                    continue
                self._log(kind, model, "quota", started, user_id, error=str(err.get("message", ""))[:300])
                raise QuotaExceeded(err.get("message", "quota exceeded"), daily=daily, retry_after=delay)
            self._log(kind, model, "error", started, user_id, error=f"{r.status_code} {str(err.get('message', r.text))[:300]}")
            raise GeminiError(f"Gemini {r.status_code}: {err.get('message', '')[:200]}")
        raise GeminiError("unreachable")

    def _log(self, kind, model, status, started, user_id, *, tokens_in=None, tokens_out=None, error=None):
        row = {"kind": kind, "model": model, "status": status, "latency_ms": int((time.time() - started) * 1000),
               "tokens_in": tokens_in, "tokens_out": tokens_out, "error": error, "user_id": user_id}
        try:
            self.usage_log(row)
        except Exception:  # noqa: BLE001 - 로그 실패가 서비스를 막으면 안 됨
            log.warning("usage_log 기록 실패", exc_info=True)

    # ---- 임베딩 ----
    def embed(self, texts: list[str], *, task: str, user_id: str | None = None) -> list[list[float]]:
        """task: RETRIEVAL_DOCUMENT | RETRIEVAL_QUERY. 100개씩 배치 요청."""
        out: list[list[float]] = []
        model = self.s.embed_model
        for i in range(0, len(texts), 100):
            batch = texts[i:i + 100]
            body = {"requests": [{
                "model": f"models/{model}",
                "content": {"parts": [{"text": t}]},
                "taskType": task,
                "outputDimensionality": self.s.embed_dim,
            } for t in batch]}
            data = self._post(model, "batchEmbedContents", body, kind="embed", user_id=user_id)
            embs = data.get("embeddings") or []
            if len(embs) != len(batch):
                raise GeminiError("임베딩 응답 개수가 요청과 다릅니다")
            out.extend(_normalize(e["values"]) for e in embs)
        return out

    # ---- 생성 ----
    def generate(self, system: str, user: str, *, schema: dict | None = None, user_id: str | None = None,
                 kind: str = "chat", temperature: float = 0.2) -> str:
        cfg: dict = {"temperature": temperature, "maxOutputTokens": self.s.max_output_tokens}
        if schema:
            cfg["responseMimeType"] = "application/json"
            cfg["responseSchema"] = schema
        if self.s.thinking_budget is not None:
            cfg["thinkingConfig"] = {"thinkingBudget": self.s.thinking_budget}
        body = {"systemInstruction": {"parts": [{"text": system}]},
                "contents": [{"role": "user", "parts": [{"text": user}]}],
                "generationConfig": cfg}
        models = [self.s.chat_model, *[m for m in self.s.chat_model_fallbacks if m != self.s.chat_model]]
        last: Exception | None = None
        for model in models:
            try:
                data = self._post(model, "generateContent", body, kind=kind, user_id=user_id)
            except GeminiError as e:  # QuotaExceeded 포함: 모델별 한도가 따로이므로 다음 모델 시도
                last = e
                continue
            cands = data.get("candidates") or []
            parts = ((cands[0].get("content") or {}).get("parts") or []) if cands else []
            text = "".join(p.get("text", "") for p in parts).strip()
            if not text:
                reason = (cands[0].get("finishReason") if cands else None) or (data.get("promptFeedback") or {}).get("blockReason")
                last = GeminiError(f"빈 응답 ({reason})")
                continue
            return text
        raise last or GeminiError("응답 없음")
