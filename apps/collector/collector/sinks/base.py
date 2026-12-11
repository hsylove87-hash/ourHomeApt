from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path

from ..models import Board, Post


@dataclass
class RunStats:
    listed: int = 0
    new: int = 0
    updated: int = 0
    skipped: int = 0
    failed: int = 0
    attachments: int = 0


@dataclass
class AttachmentRecord:
    id: str
    file_name: str
    sha256: str | None
    extraction_status: str


class Sink(ABC):
    @abstractmethod
    def start_run(self, source: str, board: Board, trigger: str) -> str: ...

    @abstractmethod
    def finish_run(self, run_id: str, stats: RunStats, status: str, error: str | None) -> None: ...

    @abstractmethod
    def known_posts(self, board: Board) -> dict[str, dict]:
        """external_id -> {"id":..., "content_hash":...}"""

    @abstractmethod
    def hash_exists(self, board: Board, h: str) -> bool: ...

    @abstractmethod
    def save_post(self, post: Post, content_hash: str, author_hash: str | None, existing_id: str | None) -> str:
        """신규면 insert, existing_id 가 있으면 update. 게시글 DB id 반환."""

    def save_comments(self, post_id: str, comments: list, salt: str) -> None:
        """게시글의 댓글을 통째로 교체 저장. 지원하지 않는 싱크는 무시."""

    @abstractmethod
    def attachments_of(self, notice_id: str) -> list[AttachmentRecord]: ...

    @abstractmethod
    def save_attachment(self, notice_id: str, *, file_name: str, file_type: str | None, local_path: Path, sha256: str,
                        size_bytes: int, status: str, extracted_text: str, extractor: str | None, error: str | None,
                        existing_id: str | None) -> str: ...
