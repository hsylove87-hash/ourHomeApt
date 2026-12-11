"""이미지 OCR. Tesseract(+kor 언어팩)가 설치된 경우에만 동작하고, 없으면 '미지원'으로 기록한다."""
from __future__ import annotations

import shutil
from pathlib import Path

from . import UnsupportedFormat, register


@register("ocr", ".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff", ".webp")
def extract_image(path: Path) -> str:
    try:
        import pytesseract
        from PIL import Image
    except ImportError as e:
        raise UnsupportedFormat("OCR 미설치(pip install pytesseract)") from e
    if not shutil.which("tesseract"):
        raise UnsupportedFormat("Tesseract 실행 파일 미설치")
    langs = pytesseract.get_languages(config="")
    lang = "kor+eng" if "kor" in langs else "eng"
    with Image.open(path) as im:
        return pytesseract.image_to_string(im, lang=lang)
