"""Tesseract CLI 기반 OCR (pytesseract 불필요). 한국어(kor) 언어팩이 있으면 kor+eng 로 읽는다."""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageOps


class OcrUnavailable(RuntimeError):
    pass


def tesseract_path() -> str:
    p = os.getenv("TESSERACT_CMD") or shutil.which("tesseract")
    if p:
        return p
    for c in (r"C:\Program Files\Tesseract-OCR\tesseract.exe", r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"):
        if Path(c).is_file():
            return c
    raise OcrUnavailable("Tesseract 가 설치되어 있지 않습니다 (winget install UB-Mannheim.TesseractOCR)")


def _env() -> dict:
    env = dict(os.environ)
    if not env.get("TESSDATA_PREFIX"):
        user_dir = Path.home() / "tessdata"
        if (user_dir / "kor.traineddata").is_file():
            env["TESSDATA_PREFIX"] = str(user_dir)
    return env


def _lang(env: dict) -> str:
    prefix = env.get("TESSDATA_PREFIX")
    dirs = [Path(prefix)] if prefix else []
    dirs.append(Path(tesseract_path()).parent / "tessdata")
    if any((d / "kor.traineddata").is_file() for d in dirs):
        return "kor+eng"
    raise OcrUnavailable("Tesseract 한국어 언어팩(kor.traineddata)이 없습니다")


def ocr_image(im: Image.Image) -> str:
    exe = tesseract_path()
    env = _env()
    lang = _lang(env)
    im = ImageOps.grayscale(im)
    if im.width < 1400:
        scale = 1400 / im.width
        im = im.resize((1400, int(im.height * scale)), Image.LANCZOS)
    with tempfile.TemporaryDirectory() as td:
        src = Path(td) / "in.png"
        im.save(src)
        r = subprocess.run([exe, str(src), "stdout", "-l", lang, "--psm", "6"], capture_output=True, env=env, timeout=180)
    if r.returncode != 0:
        raise OcrUnavailable(r.stderr.decode("utf-8", "replace")[:200])
    return r.stdout.decode("utf-8", "replace")
