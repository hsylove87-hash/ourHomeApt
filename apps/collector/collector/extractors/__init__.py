"""파일 형식별 텍스트 추출. 형식마다 모듈을 분리하고 이 레지스트리로 연결한다.

규칙: 추출 실패/미지원이어도 원본은 보존하고, 상태(done/empty/unsupported/failed)만 기록한다.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

log = logging.getLogger(__name__)


@dataclass
class ExtractResult:
    status: str                # done | empty | unsupported | failed
    text: str = ""
    extractor: str | None = None
    error: str | None = None


class UnsupportedFormat(Exception):
    pass


Extractor = Callable[[Path], str]
_REGISTRY: dict[str, tuple[str, Extractor]] = {}


def register(name: str, *exts: str):
    def deco(fn: Extractor) -> Extractor:
        for e in exts:
            _REGISTRY[e.lower()] = (name, fn)
        return fn
    return deco


def _load_all() -> None:
    from . import docx_ex, hwp_ex, image_ex, pdf_ex, text_ex, xlsx_ex  # noqa: F401


def supported_extensions() -> list[str]:
    _load_all()
    return sorted(_REGISTRY)


def extract(path: Path) -> ExtractResult:
    _load_all()
    ext = path.suffix.lower()
    entry = _REGISTRY.get(ext)
    if entry is None:
        return ExtractResult("unsupported", error=f"지원하지 않는 형식: {ext or '(확장자 없음)'}")
    name, fn = entry
    try:
        text = (fn(path) or "").strip()
    except UnsupportedFormat as e:
        return ExtractResult("unsupported", extractor=name, error=str(e))
    except Exception as e:  # noqa: BLE001 - 어떤 파일이 와도 파이프라인이 죽지 않게
        log.warning("추출 실패 %s (%s): %s", path.name, name, e)
        return ExtractResult("failed", extractor=name, error=f"{type(e).__name__}: {e}"[:500])
    return ExtractResult("done" if text else "empty", text=text, extractor=name)
