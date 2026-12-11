"""문서 분할: 문단/문장 경계를 우선하고 앞 조각 끝부분을 겹쳐 문맥이 끊기지 않게 한다."""
from __future__ import annotations

import re

_SENT = re.compile(r"(?<=[.!?。])\s+|\n+")


def _pieces(text: str, size: int) -> list[str]:
    """size 를 넘지 않는 조각들로 쪼갠다 (줄바꿈 → 문장 → 글자 수 순으로)."""
    out: list[str] = []
    for part in (p.strip() for p in _SENT.split(text) if p and p.strip()):
        while len(part) > size:
            cut = part.rfind(" ", 0, size)
            cut = cut if cut > size // 2 else size
            out.append(part[:cut].strip())
            part = part[cut:].strip()
        if part:
            out.append(part)
    return out


def chunk_text(text: str, size: int = 900, overlap: int = 120) -> list[str]:
    text = re.sub(r"[ \t]+", " ", (text or "")).strip()
    if not text:
        return []
    if len(text) <= size:
        return [text]
    chunks: list[str] = []
    cur = ""
    for piece in _pieces(text, size):
        if cur and len(cur) + 1 + len(piece) > size:
            chunks.append(cur)
            tail = cur[-overlap:] if overlap else ""
            sp = tail.find(" ")
            tail = tail[sp + 1:] if 0 <= sp < len(tail) - 1 else tail
            cur = f"{tail} {piece}".strip() if tail else piece
            if len(cur) > size:
                cur = piece
        else:
            cur = f"{cur}\n{piece}" if cur else piece
    if cur:
        chunks.append(cur)
    return chunks
