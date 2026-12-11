from __future__ import annotations

from pathlib import Path

from ..config import Settings
from .base import Source, SourceError, SourceNotConfigured  # noqa: F401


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
        return AdbUiSource(serial=os.getenv("ADB_SERIAL") or None, data_dir=settings.data_dir)
    raise ValueError(f"알 수 없는 소스: {name}")
