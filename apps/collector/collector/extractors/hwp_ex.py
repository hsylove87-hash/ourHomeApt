"""HWP(5.x 바이너리) / HWPX(zip+xml) 텍스트 추출. 외부 프로그램 없이 순수 파이썬으로 처리한다."""
from __future__ import annotations

import re
import struct
import zlib
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

import olefile

from . import UnsupportedFormat, register

HWPTAG_PARA_TEXT = 16 + 50
# 확장 컨트롤: 문자 1개 + 추가 7 WCHAR 를 차지하는 코드
_EXT_CTRL = {1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23}


def _para_text(data: bytes) -> str:
    out: list[str] = []
    i, n = 0, len(data)
    while i + 1 < n:
        code = struct.unpack_from("<H", data, i)[0]
        if code in _EXT_CTRL:
            i += 16
            if code == 9:
                out.append("\t")
            continue
        i += 2
        if code == 10 or code == 13:
            out.append("\n")
        elif code == 24:
            out.append("-")
        elif code in (30, 31):
            out.append(" ")
        elif code >= 32:
            out.append(chr(code))
    return "".join(out)


def _section_text(raw: bytes) -> str:
    paras: list[str] = []
    i, n = 0, len(raw)
    while i + 4 <= n:
        header = struct.unpack_from("<I", raw, i)[0]
        i += 4
        tag, size = header & 0x3FF, header >> 20
        if size == 0xFFF:
            if i + 4 > n:
                break
            size = struct.unpack_from("<I", raw, i)[0]
            i += 4
        body = raw[i:i + size]
        i += size
        if tag == HWPTAG_PARA_TEXT:
            t = _para_text(body).strip()
            if t:
                paras.append(t)
    return "\n".join(paras)


@register("hwp", ".hwp")
def extract_hwp(path: Path) -> str:
    if not olefile.isOleFile(str(path)):
        raise UnsupportedFormat("HWP 5.x 형식이 아님(구버전 HWP 3.x 또는 손상)")
    with olefile.OleFileIO(str(path)) as ole:
        header = ole.openstream("FileHeader").read()
        flags = struct.unpack_from("<I", header, 36)[0]
        if flags & 0x2 or flags & 0x20:  # 암호 설정 / 배포용 문서
            raise UnsupportedFormat("암호 또는 배포용(보호) HWP 문서")
        compressed = bool(flags & 0x1)
        sections = sorted(
            (e for e in ole.listdir() if len(e) == 2 and e[0] == "BodyText" and e[1].startswith("Section")),
            key=lambda e: int(re.sub(r"\D", "", e[1]) or 0),
        )
        texts = []
        for e in sections:
            raw = ole.openstream(e).read()
            if compressed:
                raw = zlib.decompress(raw, -15)
            texts.append(_section_text(raw))
        text = "\n".join(t for t in texts if t)
        if not text and ole.exists("PrvText"):  # 본문 파싱이 비면 미리보기 텍스트라도 사용
            text = ole.openstream("PrvText").read().decode("utf-16-le", errors="ignore")
        return text


@register("hwpx", ".hwpx")
def extract_hwpx(path: Path) -> str:
    out: list[str] = []
    with zipfile.ZipFile(path) as z:
        names = sorted((n for n in z.namelist() if re.match(r"Contents/section\d+\.xml$", n)), key=lambda s: int(re.sub(r"\D", "", s)))
        for name in names:
            root = ET.fromstring(z.read(name))
            for p in root.iter():
                if p.tag.endswith("}p"):
                    t = "".join(x.text or "" for x in p.iter() if x.tag.endswith("}t"))
                    if t.strip():
                        out.append(t)
    return "\n".join(out)
