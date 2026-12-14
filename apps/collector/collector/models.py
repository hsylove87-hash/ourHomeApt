from __future__ import annotations

import hashlib
import hmac
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

Board = Literal["notice", "community"]


@dataclass
class PostRef:
    """목록 화면에서 얻는 최소 정보."""
    external_id: str
    title: str = ""
    published_at: datetime | None = None
    url: str | None = None


@dataclass
class AttachmentRef:
    file_name: str
    url: str | None = None          # HTTP 소스용
    local_path: str | None = None   # fixture / 기기에서 내려받은 파일용
    mime_type: str | None = None
    is_body_image: bool = False     # 본문 이미지를 캡처한 파일(원본 첨부가 아님)


@dataclass
class Comment:
    content: str
    author: str | None = None
    written_at: datetime | None = None
    is_reply: bool = False
    is_author: bool = False


@dataclass
class Post:
    board: Board
    external_id: str
    title: str
    content: str
    published_at: datetime
    author: str | None = None
    category: str = "일반"
    url: str | None = None
    attachments: list[AttachmentRef] = field(default_factory=list)
    comments: list[Comment] = field(default_factory=list)


def normalize_text(s: str) -> str:
    s = unicodedata.normalize("NFC", s or "")
    s = s.replace("\r\n", "\n").replace("\r", "\n").replace("\u00a0", " ")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def content_hash(post: Post) -> str:
    """제목+본문+작성일 기준. 같은 글을 다시 읽어도 항상 같은 해시가 나온다."""
    parts = [post.board, normalize_text(post.title), normalize_text(post.content), post.published_at.date().isoformat()]
    if post.comments:  # 댓글이 늘면 해시가 바뀌어 갱신 대상이 된다
        parts.append("\x1e".join(f"{c.author}|{c.written_at}|{normalize_text(c.content)}" for c in post.comments))
    raw = "\x1f".join(parts)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def hash_author(author: str | None, salt: str) -> str | None:
    """커뮤니티 작성자는 복원할 수 없는 해시로만 저장(개인정보 최소화)."""
    if not author:
        return None
    return hmac.new(salt.encode(), normalize_text(author).encode(), hashlib.sha256).hexdigest()[:32]
