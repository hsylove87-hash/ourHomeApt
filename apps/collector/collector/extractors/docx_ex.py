from __future__ import annotations

from pathlib import Path

from docx import Document

from . import register


@register("docx", ".docx")
def extract_docx(path: Path) -> str:
    doc = Document(str(path))
    parts = [p.text for p in doc.paragraphs if p.text.strip()]
    for t in doc.tables:
        for row in t.rows:
            cells = []
            for c in row.cells:
                if c.text.strip() and (not cells or cells[-1] != c.text.strip()):  # 병합 셀 중복 제거
                    cells.append(c.text.strip())
            if cells:
                parts.append(" | ".join(cells))
    return "\n".join(parts)
