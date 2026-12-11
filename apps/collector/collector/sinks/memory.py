"""메모리 싱크: 테스트와 --dry-run 용. DB 와 같은 중복 규칙(external_id, content_hash)을 흉내 낸다."""
from __future__ import annotations

import itertools
from pathlib import Path

from ..models import Board, Post
from .base import AttachmentRecord, RunStats, Sink


class MemorySink(Sink):
    def __init__(self):
        self.posts: dict[str, dict] = {}
        self.atts: dict[str, dict] = {}
        self.runs: dict[str, dict] = {}
        self._ids = itertools.count(1)

    def _id(self, prefix: str) -> str:
        return f"{prefix}-{next(self._ids)}"

    def start_run(self, source, board, trigger):
        rid = self._id("run")
        self.runs[rid] = {"source": source, "board": board, "trigger": trigger, "status": "running"}
        return rid

    def finish_run(self, run_id, stats: RunStats, status, error):
        self.runs[run_id].update(status=status, error=error, stats=stats)

    def known_posts(self, board):
        return {p["external_id"]: {"id": i, "content_hash": p["content_hash"]} for i, p in self.posts.items() if p["board"] == board}

    def hash_exists(self, board, h):
        return any(p["board"] == board and p["content_hash"] == h for p in self.posts.values())

    def save_post(self, post: Post, content_hash, author_hash, existing_id):
        pid = existing_id or self._id("post")
        self.posts[pid] = {"board": post.board, "external_id": post.external_id, "title": post.title, "content": post.content,
                           "published_at": post.published_at, "author_hash": author_hash, "content_hash": content_hash, "category": post.category}
        return pid

    def save_comments(self, post_id, comments, salt):
        self.comments = getattr(self, "comments", {})
        self.comments[post_id] = list(comments)

    def attachments_of(self, notice_id):
        return [AttachmentRecord(i, a["file_name"], a["sha256"], a["status"]) for i, a in self.atts.items() if a["notice_id"] == notice_id]

    def save_attachment(self, notice_id, *, file_name, file_type, local_path: Path, sha256, size_bytes, status, extracted_text, extractor, error, existing_id):
        aid = existing_id or self._id("att")
        self.atts[aid] = {"notice_id": notice_id, "file_name": file_name, "file_type": file_type, "sha256": sha256, "size": size_bytes,
                          "status": status, "text": extracted_text, "extractor": extractor, "error": error, "local_path": str(local_path)}
        return aid
