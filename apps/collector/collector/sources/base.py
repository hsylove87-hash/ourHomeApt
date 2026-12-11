from __future__ import annotations

from abc import ABC, abstractmethod
from pathlib import Path

from ..models import AttachmentRef, Board, Post, PostRef


class SourceError(Exception):
    pass


class SourceNotConfigured(SourceError):
    pass


class Source(ABC):
    """데이터 출처. 허용된 접근 방식(공식 API, 본인 계정 앱 화면 등)별로 구현한다."""

    name: str = "base"

    @abstractmethod
    def list_posts(self, board: Board, limit: int) -> list[PostRef]:
        """최신순 목록."""

    @abstractmethod
    def get_post(self, board: Board, ref: PostRef) -> Post:
        """상세(본문/첨부 목록 포함)."""

    @abstractmethod
    def fetch_attachment(self, att: AttachmentRef, dest_dir: Path) -> Path:
        """첨부 원본을 dest_dir 에 내려받아 경로를 반환."""

    def close(self) -> None:  # pragma: no cover
        pass
