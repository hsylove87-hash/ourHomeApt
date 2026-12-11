"""Appium + UiAutomator2 소스 (대안).

본인 계정으로 로그인된 본인 기기의 앱 화면을 '읽기 전용'으로 자동 조작한다.
- 로그인/보안 화면을 자동 우회하지 않는다 (사용자가 직접 로그인 후 실행).
- 게시글 목록/상세 화면의 보이는 텍스트만 읽는다. 쓰기/삭제 동작 금지.
- 화면 셀렉터는 `ui_config.json`(Git 제외)에서 읽는다. `adb_probe` + uiautomator dump 결과로 작성한다.

실제 앱 구조 분석(docs/COLLECTOR.md 1단계)이 끝나기 전에는 동작하지 않는다.
"""
from __future__ import annotations

from pathlib import Path

from ..models import AttachmentRef, Board, Post, PostRef
from .base import Source, SourceNotConfigured


class AppiumSource(Source):
    name = "appium"

    def __init__(self, ui_config_path: Path):
        if not Path(ui_config_path).is_file():
            raise SourceNotConfigured(f"{ui_config_path} 없음 — 앱 화면 분석 후 셀렉터를 작성하세요 (docs/COLLECTOR.md 참고)")
        try:
            from appium import webdriver  # noqa: F401
        except ImportError as e:
            raise SourceNotConfigured("pip install -e .[appium] 필요") from e
        raise SourceNotConfigured("AppiumSource 는 앱 화면 분석 완료 후 구현합니다")

    def list_posts(self, board: Board, limit: int) -> list[PostRef]:  # pragma: no cover
        raise NotImplementedError

    def get_post(self, board: Board, ref: PostRef) -> Post:  # pragma: no cover
        raise NotImplementedError

    def fetch_attachment(self, att: AttachmentRef, dest_dir: Path) -> Path:  # pragma: no cover
        raise NotImplementedError
