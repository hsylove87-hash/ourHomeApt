from __future__ import annotations

from pathlib import Path

from pypdf import PdfReader

from . import UnsupportedFormat, register


@register("pdf", ".pdf")
def extract_pdf(path: Path) -> str:
    reader = PdfReader(str(path))
    if reader.is_encrypted:
        raise UnsupportedFormat("암호화된 PDF")
    return "\n\n".join((p.extract_text() or "") for p in reader.pages)
