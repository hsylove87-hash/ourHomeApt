"""테스트/데모용 fixtures 생성기: python -m tests.make_fixtures <출력폴더>"""
from __future__ import annotations

import json
import sys
import zipfile
from pathlib import Path

from docx import Document
from openpyxl import Workbook
from reportlab.pdfgen import canvas

NOTICES = [
    {"id": "n-1001", "title": "[TEST] 승강기 정기점검 안내", "category": "시설", "published_at": "2026-12-08T09:00:00",
     "content": "12월 15일 10시~12시 103동 승강기 정기점검이 진행됩니다.", "author": "관리사무소",
     "attachments": [{"file_name": "점검일정.pdf", "path": "files/schedule.pdf"}, {"file_name": "점검표.xlsx", "path": "files/table.xlsx"}]},
    {"id": "n-1002", "title": "[TEST] 관리비 부과 내역 공지", "category": "관리비", "published_at": "2026-12-09T09:00:00",
     "content": "11월분 관리비 부과 내역을 안내드립니다.", "author": "관리사무소",
     "attachments": [{"file_name": "관리비.docx", "path": "files/fees.docx"}, {"file_name": "도면.dwg", "path": "files/plan.dwg"}]},
    {"id": "n-1003", "title": "[TEST] 단지 내 주차 규정 개정", "category": "일반", "published_at": "2026-12-10T09:00:00",
     "content": "이중주차 관련 규정이 개정되었습니다.", "author": "입주자대표회의",
     "attachments": [{"file_name": "규정.hwpx", "path": "files/rule.hwpx"}]},
]
COMMUNITY = [
    {"id": "c-2001", "title": "[TEST] 지하주차장 이중주차 너무 심해요", "content": "퇴근 후 주차할 곳이 없어요.", "author": "홍길동", "published_at": "2026-12-09T20:10:00"},
    {"id": "c-2002", "title": "[TEST] 헬스장 운영시간 연장 건의", "content": "저녁 11시까지 연장되면 좋겠어요.", "author": "김철수", "published_at": "2026-12-10T08:30:00"},
]


def build(root: Path) -> None:
    (root / "files").mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(root / "files/schedule.pdf"))
    c.drawString(72, 750, "Elevator inspection schedule 2026-12-15 Tower 103")
    c.save()
    wb = Workbook(); ws = wb.active; ws.title = "점검"
    ws.append(["동", "일시"]); ws.append(["103동", "12/15 10:00"])
    wb.save(root / "files/table.xlsx")
    d = Document(); d.add_paragraph("관리비 부과 내역: 일반관리비 1,200,000원")
    t = d.add_table(rows=1, cols=2); t.rows[0].cells[0].text = "항목"; t.rows[0].cells[1].text = "금액"
    d.save(root / "files/fees.docx")
    (root / "files/plan.dwg").write_bytes(b"AC1027\x00fake-dwg")
    with zipfile.ZipFile(root / "files/rule.hwpx", "w") as z:
        z.writestr("Contents/section0.xml",
                   '<?xml version="1.0"?><hs:sec xmlns:hs="s" xmlns:hp="p"><hp:p><hp:run><hp:t>이중주차 시 과태료가 부과됩니다.</hp:t></hp:run></hp:p></hs:sec>')
    (root / "notice.json").write_text(json.dumps(NOTICES, ensure_ascii=False, indent=2), encoding="utf-8")
    (root / "community.json").write_text(json.dumps(COMMUNITY, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    build(Path(sys.argv[1] if len(sys.argv) > 1 else "fixtures"))
