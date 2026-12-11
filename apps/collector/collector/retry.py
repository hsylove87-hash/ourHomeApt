from __future__ import annotations

import logging
import time
from typing import Callable, TypeVar

log = logging.getLogger(__name__)
T = TypeVar("T")


class PermanentError(Exception):
    """재시도해도 소용없는 오류(권한 없음, 404 등)."""


def with_retry(fn: Callable[[], T], *, what: str, retries: int = 3, base: float = 1.0, sleep=time.sleep) -> T:
    """지수 백오프 재시도. PermanentError 는 즉시 전파."""
    attempt = 0
    while True:
        try:
            return fn()
        except PermanentError:
            raise
        except Exception as e:  # noqa: BLE001
            attempt += 1
            if attempt > retries:
                log.error("%s 실패 (재시도 %d회 소진): %s", what, retries, e)
                raise
            wait = base * (2 ** (attempt - 1))
            log.warning("%s 실패(%s) → %.1fs 후 재시도 %d/%d", what, e, wait, attempt, retries)
            sleep(wait)
