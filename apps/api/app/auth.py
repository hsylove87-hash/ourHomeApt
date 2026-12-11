"""인증·사용량 제한."""
from __future__ import annotations

import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException

from .config import Settings
from .store import Store


class RateLimiter:
    """사용자별 슬라이딩 윈도우 (프로세스 메모리)."""

    def __init__(self, per_min: int, clock=time.monotonic):
        self.per_min, self.clock = per_min, clock
        self._hits: dict[str, deque] = defaultdict(deque)

    def check(self, key: str) -> float:
        """허용이면 0, 아니면 대기해야 할 초."""
        if self.per_min <= 0:
            return 0
        now, q = self.clock(), self._hits[key]
        while q and now - q[0] >= 60:
            q.popleft()
        if len(q) >= self.per_min:
            return max(1.0, 60 - (now - q[0]))
        q.append(now)
        return 0


def bearer(header: str | None) -> str | None:
    if header and header.lower().startswith("bearer "):
        return header[7:].strip() or None
    return None


def authenticate(s: Settings, store: Store, authorization: str | None) -> dict:
    """{id, role, verified}. 로그인/승인 여부를 확인한다."""
    token = bearer(authorization)
    if not token:
        raise HTTPException(401, "로그인이 필요합니다.")
    user = store.get_user(token)
    if not user or not user.get("id"):
        raise HTTPException(401, "로그인이 만료되었습니다. 다시 로그인해 주세요.")
    profile = store.get_profile(user["id"]) or {}
    role, verified = profile.get("role", "resident"), bool(profile.get("verified"))
    if s.require_verified and not (verified or role == "admin"):
        raise HTTPException(403, "입주민 인증이 완료된 후 이용할 수 있습니다.")
    return {"id": user["id"], "role": role, "verified": verified}


def check_daily(s: Settings, store: Store, user_id: str) -> None:
    if s.daily_chat_limit <= 0:
        return
    start = datetime.now(timezone.utc) - timedelta(hours=24)
    used = store.count_usage(since_iso=start.isoformat(), user_id=user_id, kind="chat", status="ok")
    if used >= s.daily_chat_limit:
        raise HTTPException(429, f"하루 질문 횟수({s.daily_chat_limit}회)를 모두 사용했습니다. 내일 다시 이용해 주세요.")
