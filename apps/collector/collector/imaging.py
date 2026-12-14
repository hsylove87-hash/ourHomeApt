"""스크롤하며 캡처한 본문 이미지 조각을 이어 붙여 저장 가능한 이미지로 만든다 (Pillow 만 사용)."""
from __future__ import annotations

from pathlib import Path

from PIL import Image

MIN_OVERLAP = 24  # 이보다 적게 겹치면 우연한 일치로 보고 겹침 없음으로 처리


def _rows(im: Image.Image) -> list[bytes]:
    g = im.convert("L")
    w = g.width
    data = g.tobytes()
    return [data[y * w:(y + 1) * w] for y in range(g.height)]


def stitch(parts: list[Image.Image]) -> Image.Image | None:
    """같은 폭의 세로 조각들을 이어 붙인다. 스크롤로 겹친 구간은 한 번만 남긴다."""
    parts = [p.convert("RGB") for p in parts if p.height > 0]
    if not parts:
        return None
    width = parts[0].width
    parts = [p if p.width == width else p.resize((width, max(1, round(p.height * width / p.width)))) for p in parts]
    acc_rows = _rows(parts[0])
    pieces: list[tuple[Image.Image, int]] = [(parts[0], 0)]  # (조각, 위에서 잘라낼 행 수)
    for p in parts[1:]:
        rows = _rows(p)
        tail = acc_rows[-len(rows):] if len(rows) < len(acc_rows) else acc_rows
        best = 0
        for k in range(min(len(tail), len(rows)), MIN_OVERLAP - 1, -1):
            if tail[-k] == rows[0] and tail[-k:] == rows[:k]:
                best = k
                break
        if best >= len(rows):
            continue  # 완전히 겹침(새 내용 없음)
        pieces.append((p, best))
        acc_rows.extend(rows[best:])
    out = Image.new("RGB", (width, sum(p.height - cut for p, cut in pieces)), "white")
    y = 0
    for p, cut in pieces:
        part = p.crop((0, cut, width, p.height))
        out.paste(part, (0, y))
        y += part.height
    return out


def save_chunks(im: Image.Image, dest_dir: Path, prefix: str = "본문이미지", max_height: int = 2400, quality: int = 85) -> list[Path]:
    """긴 이미지를 max_height 단위로 잘라 JPEG 로 저장한다 (용량·표시 편의)."""
    dest_dir.mkdir(parents=True, exist_ok=True)
    out: list[Path] = []
    for i, top in enumerate(range(0, im.height, max_height), 1):
        piece = im.crop((0, top, im.width, min(top + max_height, im.height)))
        path = dest_dir / f"{prefix}_{i:02d}.jpg"
        piece.save(path, "JPEG", quality=quality, optimize=True)
        out.append(path)
    return out
