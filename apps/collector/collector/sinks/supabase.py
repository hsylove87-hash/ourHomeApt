"""Supabase 싱크: PostgREST + Storage REST 를 service_role 키로 호출한다 (서버/로컬 PC 전용 — 키를 프론트에 두지 말 것)."""
from __future__ import annotations

import mimetypes
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

import httpx

from ..config import Settings
from ..models import Board, Post, hash_author
from ..retry import PermanentError, with_retry
from .base import AttachmentRecord, RunStats, Sink

TABLE = {"notice": "notices", "community": "community_posts"}


class SupabaseSink(Sink):
    def __init__(self, settings: Settings, client: httpx.Client | None = None):
        if not settings.supabase_url or not settings.supabase_service_key:
            raise PermanentError("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 설정되지 않았습니다 (.env 확인)")
        self.s = settings
        self.http = client or httpx.Client(
            base_url=settings.supabase_url,
            headers={"apikey": settings.supabase_service_key, "Authorization": f"Bearer {settings.supabase_service_key}"},
            timeout=60,
        )

    # --- 공통 ---
    def _req(self, method: str, url: str, **kw) -> httpx.Response:
        def call():
            r = self.http.request(method, url, **kw)
            if r.status_code in (400, 401, 403, 404, 409, 422):
                raise PermanentError(f"{method} {url} → {r.status_code}: {r.text[:300]}")
            r.raise_for_status()
            return r
        return with_retry(call, what=f"{method} {url}", retries=self.s.max_retries, base=self.s.retry_base_seconds)

    def _rest(self, method: str, table: str, *, params=None, json=None, prefer: str | None = None):
        headers = {"Prefer": prefer} if prefer else None
        r = self._req(method, f"/rest/v1/{table}", params=params, json=json, headers=headers)
        return r.json() if r.content else None

    # --- 수집 이력 ---
    def start_run(self, source, board, trigger):
        rows = self._rest("POST", "collection_runs", json={"source": source, "board": board, "trigger": trigger}, prefer="return=representation")
        return rows[0]["id"]

    def finish_run(self, run_id, stats: RunStats, status, error):
        self._rest("PATCH", "collection_runs", params={"id": f"eq.{run_id}"}, json={
            "status": status, "finished_at": datetime.now(timezone.utc).isoformat(), "listed_count": stats.listed,
            "new_count": stats.new, "updated_count": stats.updated, "skipped_count": stats.skipped,
            "failed_count": stats.failed, "attachment_count": stats.attachments, "error": error,
        })

    # --- 게시글 ---
    def known_posts(self, board):
        out, offset = {}, 0
        while True:
            rows = self._rest("GET", TABLE[board], params={"select": "id,external_id,content_hash", "external_id": "not.is.null", "limit": 1000, "offset": offset})
            for r in rows:
                out[r["external_id"]] = {"id": r["id"], "content_hash": r["content_hash"]}
            if len(rows) < 1000:
                return out
            offset += 1000

    def hash_exists(self, board, h):
        return bool(self._rest("GET", TABLE[board], params={"select": "id", "content_hash": f"eq.{h}", "limit": 1}))

    def save_post(self, post: Post, content_hash, author_hash, existing_id):
        row = {"title": post.title, "content": post.content, "published_at": post.published_at.isoformat(),
               "content_hash": content_hash, "external_id": post.external_id}
        if post.board == "notice":
            row.update(author=post.author, category=post.category, source_url=post.url)
        else:
            row.update(author_hash=author_hash)
        if existing_id:
            self._rest("PATCH", TABLE[post.board], params={"id": f"eq.{existing_id}"}, json=row)
            return existing_id
        return self._rest("POST", TABLE[post.board], json=row, prefer="return=representation")[0]["id"]

    def save_comments(self, post_id, comments, salt):
        self._rest("DELETE", "community_comments", params={"post_id": f"eq.{post_id}"})
        rows = [{"post_id": post_id, "position": i, "author_hash": hash_author(c.author, salt), "is_author": c.is_author,
                 "is_reply": c.is_reply, "content": c.content, "written_at": c.written_at.isoformat() if c.written_at else None}
                for i, c in enumerate(comments)]
        if rows:
            self._rest("POST", "community_comments", json=rows)

    # --- 첨부 ---
    def attachments_of(self, notice_id):
        rows = self._rest("GET", "notice_attachments", params={"select": "id,file_name,sha256,extraction_status", "notice_id": f"eq.{notice_id}"})
        return [AttachmentRecord(r["id"], r["file_name"], r["sha256"], r["extraction_status"]) for r in rows]

    def _upload(self, storage_path: str, local: Path, mime: str) -> None:
        with local.open("rb") as f:
            data = f.read()
        self._req("POST", f"/storage/v1/object/{self.s.bucket}/{quote(storage_path)}", content=data,
                  headers={"Content-Type": mime, "x-upsert": "true"})

    def save_attachment(self, notice_id, *, file_name, file_type, local_path: Path, sha256, size_bytes, status, extracted_text, extractor, error, existing_id):
        mime = file_type or mimetypes.guess_type(file_name)[0] or "application/octet-stream"
        storage_path = f"notices/{notice_id}/{sha256[:16]}{Path(file_name).suffix.lower()}"
        try:
            self._upload(storage_path, local_path, mime)
        except PermanentError as e:  # 버킷 MIME 제한 등 → 원본 업로드 실패도 이력으로 남긴다
            status, error = "failed", f"스토리지 업로드 실패: {e}"[:500]
        row = {"notice_id": notice_id, "file_name": file_name, "file_type": mime, "storage_path": storage_path, "extracted_text": extracted_text or None,
               "size_bytes": size_bytes, "sha256": sha256, "extraction_status": status, "extraction_error": error, "extractor": extractor,
               "extracted_at": datetime.now(timezone.utc).isoformat()}
        if existing_id:
            self._rest("PATCH", "notice_attachments", params={"id": f"eq.{existing_id}"}, json=row)
            return existing_id
        return self._rest("POST", "notice_attachments", json=row, prefer="return=representation")[0]["id"]
