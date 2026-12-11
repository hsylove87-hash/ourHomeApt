"""허용된 HTTP API 소스 (설정 기반).

빌리진아이가 공식적으로 허용하는 API(또는 서비스 제공사가 서면으로 승인한 접근 방식)가 확인된 뒤에만 사용한다.
엔드포인트/필드 매핑은 `source_config.json`(Git 제외)에 두고, 인증 토큰은 환경변수로만 받는다.
인증 우회·암호화/인증서 고정 해제·비공개 API 역공학은 하지 않는다.

source_config.json 예:
{
  "base_url": "https://<승인된 API 호스트>",
  "token_env": "BILLY_API_TOKEN",
  "boards": {
    "notice": {"list": "/boards/notice/posts", "detail": "/boards/notice/posts/{id}"},
    "community": {"list": "/boards/community/posts", "detail": "/boards/community/posts/{id}"}
  },
  "fields": {
    "items": "data.items", "id": "id", "title": "title", "content": "body",
    "published_at": "created_at", "author": "writer", "category": "category",
    "attachments": "files", "att_name": "name", "att_url": "url"
  }
}
"""
from __future__ import annotations

import json
import os
from datetime import datetime
from pathlib import Path

import httpx

from ..models import AttachmentRef, Board, Post, PostRef
from ..retry import PermanentError
from .base import Source, SourceNotConfigured


def dig(obj, path: str):
    for key in path.split("."):
        if obj is None:
            return None
        obj = obj[int(key)] if isinstance(obj, list) else obj.get(key)
    return obj


class HttpApiSource(Source):
    name = "http_api"

    def __init__(self, config_path: Path, client: httpx.Client | None = None):
        if not Path(config_path).is_file():
            raise SourceNotConfigured(f"{config_path} 없음 — 허용된 API 확인 후 작성하세요 (docs/COLLECTOR.md 참고)")
        self.cfg = json.loads(Path(config_path).read_text(encoding="utf-8"))
        headers = {"User-Agent": "our-apt-collector/0.1 (resident personal use)"}
        token = os.getenv(self.cfg.get("token_env", ""), "")
        if token:
            headers["Authorization"] = f"Bearer {token}"
        self.client = client or httpx.Client(base_url=self.cfg["base_url"], headers=headers, timeout=30)

    def _get(self, url: str, **kw) -> httpx.Response:
        r = self.client.get(url, **kw)
        if r.status_code in (401, 403, 404):
            raise PermanentError(f"{r.status_code} {url} — 접근 권한/경로를 확인하세요 (우회하지 않음)")
        r.raise_for_status()
        return r

    @staticmethod
    def _dt(v) -> datetime:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00").replace(" ", "T"))

    def list_posts(self, board: Board, limit: int) -> list[PostRef]:
        f = self.cfg["fields"]
        data = self._get(self.cfg["boards"][board]["list"], params={"limit": limit}).json()
        return [
            PostRef(external_id=str(dig(i, f["id"])), title=dig(i, f["title"]) or "", published_at=self._dt(dig(i, f["published_at"])) if dig(i, f["published_at"]) else None)
            for i in (dig(data, f["items"]) or [])[:limit]
        ]

    def get_post(self, board: Board, ref: PostRef) -> Post:
        f = self.cfg["fields"]
        d = self._get(self.cfg["boards"][board]["detail"].format(id=ref.external_id)).json()
        d = dig(d, f.get("detail_root", "")) if f.get("detail_root") else d
        return Post(
            board=board,
            external_id=ref.external_id,
            title=dig(d, f["title"]) or ref.title,
            content=dig(d, f["content"]) or "",
            published_at=self._dt(dig(d, f["published_at"])),
            author=dig(d, f.get("author", "_")) if f.get("author") else None,
            category=(dig(d, f["category"]) if f.get("category") else None) or "일반",
            attachments=[AttachmentRef(file_name=dig(a, f["att_name"]), url=dig(a, f["att_url"])) for a in (dig(d, f.get("attachments", "_")) or [])],
        )

    def fetch_attachment(self, att: AttachmentRef, dest_dir: Path) -> Path:
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / att.file_name
        dest.write_bytes(self._get(att.url).content)
        return dest

    def close(self) -> None:
        self.client.close()
