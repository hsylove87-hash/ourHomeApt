"""답변 속 날짜·금액·수량이 근거 문서에 실제로 있는지 대조한다 (API 호출 없이 정규식으로).

원문에서 찾지 못한 값은 `unverified` 로 돌려주고, 화면에서 '원문 확인 필요'로 안내한다.
"""
from __future__ import annotations

import re

_YMD = re.compile(r"(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})")
_MD_KO = re.compile(r"(\d{1,2})\s*월\s*(\d{1,2})\s*일")
_MD_SLASH = re.compile(r"(?<![\d./])(\d{1,2})/(\d{1,2})(?![\d/])")
_AMOUNT = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(만\s*원|억\s*원|천\s*원|원|억|%|퍼센트|명|세대|㎡|평|개월|회|대)")


def _dates(text: str) -> set[tuple[int, int]]:
    found: set[tuple[int, int]] = set()
    for m in _YMD.finditer(text):
        found.add((int(m.group(2)), int(m.group(3))))
    for rx in (_MD_KO, _MD_SLASH):
        for m in rx.finditer(text):
            found.add((int(m.group(1)), int(m.group(2))))
    return {d for d in found if 1 <= d[0] <= 12 and 1 <= d[1] <= 31}


def _amounts(text: str) -> set[tuple[str, str]]:
    out = set()
    for m in _AMOUNT.finditer(text):
        num = m.group(1).replace(",", "")
        unit = re.sub(r"\s+", "", m.group(2)).replace("퍼센트", "%")
        out.add((num, unit))
    return out


def find_unverified(answer: str, context: str) -> list[str]:
    """답변에는 있고 근거 문서에는 없는 날짜/금액/수량 표현 목록."""
    ctx_dates, ctx_amounts = _dates(context), _amounts(context)
    bad: list[str] = []
    seen: set[str] = set()

    def add(label: str) -> None:
        if label not in seen:
            seen.add(label)
            bad.append(label)

    for m in _YMD.finditer(answer):
        if (int(m.group(2)), int(m.group(3))) not in ctx_dates:
            add(m.group(0).strip())
    for rx in (_MD_KO, _MD_SLASH):
        for m in rx.finditer(answer):
            if (int(m.group(1)), int(m.group(2))) not in ctx_dates:
                add(m.group(0).strip())
    for m in _AMOUNT.finditer(answer):
        key = (m.group(1).replace(",", ""), re.sub(r"\s+", "", m.group(2)).replace("퍼센트", "%"))
        if key not in ctx_amounts:
            add(m.group(0).strip())
    return bad
