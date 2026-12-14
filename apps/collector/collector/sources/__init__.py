from __future__ import annotations

from pathlib import Path

from ..config import Settings
from .base import Source, SourceError, SourceNotConfigured  # noqa: F401


def _date_env(name: str, default: str):
    import os
    from datetime import date
    v = (os.getenv(name) or default).strip()
    return date.fromisoformat(v) if v and v.lower() not in ("off", "none") else None


def make_source(name: str, settings: Settings, root: Path = Path(".")) -> Source:
    if name == "fixture":
        from .fixture import FixtureSource
        return FixtureSource(root / "fixtures")
    if name == "http_api":
        from .http_api import HttpApiSource
        return HttpApiSource(root / "source_config.json")
    if name == "appium":
        from .appium_source import AppiumSource
        return AppiumSource(root / "ui_config.json")
    if name == "adb_ui":
        import os
        from .adb_ui_source import AdbUiSource
        return AdbUiSource(serial=os.getenv("ADB_SERIAL") or None, data_dir=settings.data_dir,
                           delay=float(os.getenv("ADB_DELAY", "0.7")), ocr=os.getenv("COLLECT_OCR", "1") == "1",
                           resume_here=os.getenv("ADB_RESUME_HERE", "0") in ("1", "down", "up"),
                           resume_up=os.getenv("ADB_RESUME_HERE", "0") == "up",
                           body_image_from=_date_env("COLLECT_BODY_IMAGE_FROM", "2026-12-12"))
    raise ValueError(f"알 수 없는 소스: {name}")
