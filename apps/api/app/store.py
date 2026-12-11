"""Supabase(PostgREST) 접근. service_role 키로 서버에서만 사용한다."""
from __future__ import annotations

import logging
from typing import Any

import httpx

from .config import Settings

log = logging.getLogger("store")


class StoreError(RuntimeError):
    pass


class Store:
    def __init__(self, s: Settings, *, http: httpx.Client | None = None):
        if not s.supabase_url or not s.supabase_service_key:
            raise StoreError("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 설정되지 않았습니다")
        self.s = s
        self.http = http or httpx.Client(timeout=30)
        self._h = {"apikey": s.supabase_service_key, "Authorization": f"Bearer {s.supabase_service_key}"}

    def _req(self, method: str, path: str, *, params=None, json=None, prefer: str | None = None, headers=None) -> Any:
        h = {**self._h, **(headers or {})}
        if prefer:
            h["Prefer"] = prefer
        r = self.http.request(method, f"{self.s.supabase_url}{path}", params=params, json=json, headers=h)
        if r.status_code >= 400:
            raise StoreError(f"{method} {path} → {r.status_code}: {r.text[:300]}")
        return r.json() if r.content else None

    def rest(self, method: str, table: str, **kw) -> Any:
        return self._req(method, f"/rest/v1/{table}", **kw)

    def rpc(self, fn: str, args: dict) -> Any:
        return self._req("POST", f"/rest/v1/rpc/{fn}", json=args)

    # ---- 인증 ----
    def get_user(self, access_token: str) -> dict | None:
        """사용자 JWT 검증 (Supabase Auth 가 서명 방식과 무관하게 확인)."""
        r = self.http.get(f"{self.s.supabase_url}/auth/v1/user",
                          headers={"apikey": self.s.supabase_service_key, "Authorization": f"Bearer {access_token}"})
        return r.json() if r.status_code == 200 else None

    def get_profile(self, user_id: str) -> dict | None:
        rows = self.rest("GET", "profiles", params={"select": "id,role,verified", "id": f"eq.{user_id}", "limit": 1})
        return rows[0] if rows else None

    # ---- 공지 ----
    def list_notices(self, *, offset: int, limit: int) -> list[dict]:
        return self.rest("GET", "notices", params={
            "select": "id,title,content,published_at,source_url,content_hash,collected_at",
            "order": "published_at.asc", "offset": offset, "limit": limit})

    def get_notices(self, ids: list[str]) -> dict[str, dict]:
        if not ids:
            return {}
        rows = self.rest("GET", "notices", params={
            "select": "id,title,content,published_at,source_url,category",
            "id": f"in.({','.join(ids)})"})
        return {r["id"]: r for r in rows}

    def recent_notices(self, limit: int) -> list[dict]:
        return self.rest("GET", "notices", params={
            "select": "id,title,content,published_at,source_url", "order": "published_at.desc", "limit": limit})

    def corpus_version(self) -> str:
        """공지가 추가/삭제되면 바뀌는 값 (답변 캐시 무효화용)."""
        rows = self.rest("GET", "notices", params={"select": "collected_at", "order": "collected_at.desc", "limit": 1})
        r = self.http.get(f"{self.s.supabase_url}/rest/v1/notices", params={"select": "id", "limit": 1},
                          headers={**self._h, "Prefer": "count=exact", "Range": "0-0"})
        total = r.headers.get("content-range", "*/0").split("/")[-1]
        return f"{rows[0]['collected_at'] if rows else 'none'}|{total}"

    def list_attachments(self, notice_ids: list[str]) -> list[dict]:
        if not notice_ids:
            return []
        return self.rest("GET", "notice_attachments", params={
            "select": "id,notice_id,file_name,extracted_text", "notice_id": f"in.({','.join(notice_ids)})",
            "extracted_text": "not.is.null"})

    def attachments_by_ids(self, ids: list[str]) -> dict[str, dict]:
        if not ids:
            return {}
        rows = self.rest("GET", "notice_attachments", params={
            "select": "id,notice_id,file_name,extracted_text", "id": f"in.({','.join(ids)})"})
        return {r["id"]: r for r in rows}

    def attachments_for_index(self, offset: int, limit: int) -> list[dict]:
        return self.rest("GET", "notice_attachments", params={
            "select": "id,notice_id,file_name,extracted_text,extraction_status",
            "extraction_status": "eq.done", "extracted_text": "not.is.null",
            "order": "created_at.asc", "offset": offset, "limit": limit})

    # ---- 임베딩 ----
    def embedding_hashes(self, doc_type: str) -> dict[str, str | None]:
        """문서별 현재 저장된 source_hash (chunk 0 기준)."""
        out: dict[str, str | None] = {}
        offset = 0
        while True:
            rows = self.rest("GET", "document_embeddings", params={
                "select": "document_id,source_hash", "document_type": f"eq.{doc_type}", "chunk_index": "eq.0",
                "offset": offset, "limit": 1000})
            for r in rows:
                out[r["document_id"]] = r["source_hash"]
            if len(rows) < 1000:
                return out
            offset += 1000

    def replace_embeddings(self, doc_type: str, doc_id: str, source_hash: str, chunks: list[str], vectors: list[list[float]]) -> None:
        self.rest("DELETE", "document_embeddings", params={"document_type": f"eq.{doc_type}", "document_id": f"eq.{doc_id}"})
        rows = [{"document_type": doc_type, "document_id": doc_id, "chunk_index": i, "chunk_content": c,
                 "embedding": "[" + ",".join(f"{x:.6f}" for x in v) + "]", "source_hash": source_hash}
                for i, (c, v) in enumerate(zip(chunks, vectors))]
        if rows:
            self.rest("POST", "document_embeddings", json=rows, prefer="return=minimal")

    def delete_embeddings(self, doc_type: str, doc_id: str) -> None:
        self.rest("DELETE", "document_embeddings", params={"document_type": f"eq.{doc_type}", "document_id": f"eq.{doc_id}"})

    def match(self, vector: list[float], count: int) -> list[dict]:
        return self.rpc("match_documents", {"query_embedding": "[" + ",".join(f"{x:.6f}" for x in vector) + "]",
                                            "match_count": count})

    # ---- 캐시/로그 ----
    def get_summary(self, notice_id: str) -> dict | None:
        rows = self.rest("GET", "notice_summaries", params={"select": "*", "notice_id": f"eq.{notice_id}", "limit": 1})
        return rows[0] if rows else None

    def save_summary(self, notice_id: str, source_hash: str, summary: str, model: str) -> None:
        self.rest("POST", "notice_summaries", json={"notice_id": notice_id, "source_hash": source_hash, "summary": summary, "model": model},
                  prefer="resolution=merge-duplicates,return=minimal")

    def get_answer(self, qhash: str, corpus: str, max_age_hours: int = 24 * 7) -> dict | None:
        rows = self.rest("GET", "ai_answer_cache", params={
            "select": "answer,created_at", "question_hash": f"eq.{qhash}", "corpus_version": f"eq.{corpus}", "limit": 1})
        return rows[0]["answer"] if rows else None

    def save_answer(self, qhash: str, corpus: str, answer: dict) -> None:
        self.rest("POST", "ai_answer_cache", json={"question_hash": qhash, "corpus_version": corpus, "answer": answer},
                  prefer="resolution=merge-duplicates,return=minimal")

    def log_usage(self, row: dict) -> None:
        self.rest("POST", "ai_usage_log", json=row, prefer="return=minimal")

    def count_usage(self, *, since_iso: str, user_id: str | None = None, kind: str | None = None, status: str | None = None) -> int:
        params: dict = {"select": "id", "created_at": f"gte.{since_iso}", "limit": 1}
        if user_id:
            params["user_id"] = f"eq.{user_id}"
        if kind:
            params["kind"] = f"eq.{kind}"
        if status:
            params["status"] = f"eq.{status}"
        r = self.http.get(f"{self.s.supabase_url}/rest/v1/ai_usage_log", params=params,
                          headers={**self._h, "Prefer": "count=exact", "Range": "0-0"})
        cr = r.headers.get("content-range", "*/0")
        return int(cr.split("/")[-1]) if cr.split("/")[-1].isdigit() else 0
