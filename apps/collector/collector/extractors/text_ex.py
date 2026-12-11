from __future__ import annotations

from pathlib import Path

from . import register


def decode_bytes(b: bytes) -> str:
    for enc in ("utf-8-sig", "cp949", "utf-16"):
        try:
            return b.decode(enc)
        except UnicodeDecodeError:
            continue
    return b.decode("utf-8", errors="replace")


@register("text", ".txt", ".csv", ".md")
def extract_text(path: Path) -> str:
    return decode_bytes(path.read_bytes())
