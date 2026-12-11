"""무료 플랜 용량 관리: 사용량 조회와 오래된 데이터부터 정리."""
from __future__ import annotations

import logging
from dataclasses import dataclass

from .sinks.supabase import SupabaseSink

log = logging.getLogger("retention")
MB = 1024 * 1024
BATCH = 50


@dataclass
class Usage:
    physical_db: int
    live: int
    storage: int


def get_usage(sink: SupabaseSink) -> Usage:
    r = sink._req("POST", "/rest/v1/rpc/storage_usage", json={}).json()
    row = r[0] if isinstance(r, list) else r
    return Usage(int(row["physical_db_bytes"]), int(row["live_bytes"]), int(row["storage_bytes"]))


def _delete_storage(sink: SupabaseSink, paths: list[str]) -> None:
    if paths:
        sink._req("DELETE", f"/storage/v1/object/{sink.s.bucket}", json={"prefixes": paths})


def _prune_batch(sink: SupabaseSink, board: str) -> int:
    """가장 오래된 글 BATCH 건 삭제(첨부 행은 CASCADE, 임베딩은 트리거로 정리, 스토리지 파일은 직접 삭제)."""
    table = "notices" if board == "notice" else "community_posts"
    rows = sink._rest("GET", table, params={"select": "id", "order": "published_at.asc", "limit": BATCH})
    ids = [r["id"] for r in rows]
    if not ids:
        return 0
    if board == "notice":
        atts = sink._rest("GET", "notice_attachments", params={"select": "storage_path", "notice_id": f"in.({','.join(ids)})"})
        _delete_storage(sink, [a["storage_path"] for a in atts if a.get("storage_path")])
    sink._rest("DELETE", table, params={"id": f"in.({','.join(ids)})"})
    return len(ids)


def prune(sink: SupabaseSink, max_live_mb: int, max_storage_mb: int, dry_run: bool = False) -> dict:
    """한도를 넘으면 오래된 글부터 삭제. 커뮤니티 글 → 공지 순으로 정리한다."""
    u = get_usage(sink)
    deleted = {"community": 0, "notice": 0}
    log.info("사용량 DB(실제)=%.1fMB 데이터(추정)=%.1fMB 스토리지=%.1fMB", u.physical_db / MB, u.live / MB, u.storage / MB)
    if dry_run:
        return {"usage": u, "deleted": deleted, "over": u.live > max_live_mb * MB or u.storage > max_storage_mb * MB}
    for board in ("community", "notice"):
        while u.live > max_live_mb * MB or u.storage > max_storage_mb * MB:
            if board == "community" and u.storage > max_storage_mb * MB and u.live <= max_live_mb * MB:
                break  # 스토리지는 공지 첨부만 차지하므로 공지 정리로 넘어간다
            n = _prune_batch(sink, board)
            if not n:
                break
            deleted[board] += n
            u = get_usage(sink)
            log.warning("%s 글 %d건 삭제 → 데이터(추정)=%.1fMB 스토리지=%.1fMB", board, n, u.live / MB, u.storage / MB)
    return {"usage": u, "deleted": deleted, "over": u.live > max_live_mb * MB or u.storage > max_storage_mb * MB}
