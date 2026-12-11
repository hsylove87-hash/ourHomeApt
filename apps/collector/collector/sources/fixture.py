"""테스트 데이터 소스: <fixtures>/<board>.json + 첨부 파일. 실제 앱에 연결하기 전 파이프라인 검증용."""
from __future__ import annotations

import json
import shutil
from datetime import datetime
from pathlib import Path

from ..models import AttachmentRef, Board, Post, PostRef
from ..retry import PermanentError
from .base import Source


class FixtureSource(Source):
    name = "fixture"

    def __init__(self, root: Path):
        self.root = Path(root)

    def _load(self, board: Board) -> list[dict]:
        f = self.root / f"{board}.json"
        if not f.is_file():
            raise PermanentError(f"fixture 없음: {f}")
        return json.loads(f.read_text(encoding="utf-8"))

    def list_posts(self, board: Board, limit: int) -> list[PostRef]:
        items = sorted(self._load(board), key=lambda x: x["published_at"], reverse=True)[:limit]
        return [PostRef(external_id=i["id"], title=i["title"], published_at=datetime.fromisoformat(i["published_at"]), url=i.get("url")) for i in items]

    def get_post(self, board: Board, ref: PostRef) -> Post:
        item = next((i for i in self._load(board) if i["id"] == ref.external_id), None)
        if item is None:
            raise PermanentError(f"게시글 없음: {ref.external_id}")
        return Post(
            board=board,
            external_id=item["id"],
            title=item["title"],
            content=item.get("content", ""),
            published_at=datetime.fromisoformat(item["published_at"]),
            author=item.get("author"),
            category=item.get("category", "일반"),
            url=item.get("url"),
            attachments=[AttachmentRef(file_name=a["file_name"], local_path=a["path"]) for a in item.get("attachments", [])],
        )

    def fetch_attachment(self, att: AttachmentRef, dest_dir: Path) -> Path:
        src = self.root / (att.local_path or "")
        if not src.is_file():
            raise PermanentError(f"첨부 없음: {src}")
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / att.file_name
        shutil.copyfile(src, dest)
        return dest
