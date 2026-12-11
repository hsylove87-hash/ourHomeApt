from __future__ import annotations

from pathlib import Path

from openpyxl import load_workbook

from . import register

MAX_ROWS = 5000


@register("xlsx", ".xlsx", ".xlsm")
def extract_xlsx(path: Path) -> str:
    wb = load_workbook(str(path), read_only=True, data_only=True)
    out: list[str] = []
    has_data = False
    try:
        for ws in wb.worksheets:
            out.append(f"[시트] {ws.title}")
            for i, row in enumerate(ws.iter_rows(values_only=True)):
                if i >= MAX_ROWS:
                    out.append("... (이하 생략)")
                    break
                cells = [str(c).strip() for c in row if c is not None and str(c).strip()]
                if cells:
                    has_data = True
                    out.append(" | ".join(cells))
    finally:
        wb.close()
    return "\n".join(out) if has_data else ""
