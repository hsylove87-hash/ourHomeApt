from __future__ import annotations

import hashlib
import logging
import mimetypes
import re
import time
from pathlib import Path

from .config import Settings
from .extractors import ExtractResult, extract
from .models import Board, Post, PostRef, content_hash, hash_author, normalize_text
from .retry import PermanentError, with_retry
from .sinks.base import RunStats, Sink
from .sources.base import Source

log = logging.getLogger(__name__)


def _safe(name: str) -> str:
    return re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", name).strip() or "file"


def _sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


class Collector:
    def __init__(self, source: Source, sink: Sink, settings: Settings, *, sleep=time.sleep):
        self.source, self.sink, self.s, self._sleep = source, sink, settings, sleep

    def run(self, board: Board, *, limit: int = 30, recheck_recent: int = 0, trigger: str = "manual", since=None) -> RunStats:
        """신규 게시글만 수집. recheck_recent>0 이면 최근 N개 기존 글도 재확인(수정/누락 첨부 보완). since 이전 글은 수집하지 않음."""
        stats = RunStats()
        if since is not None and hasattr(self.source, "since"):
            self.source.since = since
        run_id = self.sink.start_run(self.source.name, board, trigger)
        error: str | None = None
        try:
            refs = with_retry(lambda: self.source.list_posts(board, limit), what=f"{board} 목록", retries=self.s.max_retries, base=self.s.retry_base_seconds, sleep=self._sleep)
            if since is not None:
                refs = [r for r in refs if r.published_at is None or r.published_at >= since]
            stats.listed = len(refs)
            known = self.sink.known_posts(board)
            recent_ids = {r.external_id for r in refs[:recheck_recent]}
            todo = [r for r in refs if r.external_id not in known or r.external_id in recent_ids]
            stats.skipped += len(refs) - len(todo)
            log.info("[%s] 목록 %d건 · 신규/재확인 대상 %d건", board, len(refs), len(todo))
            for ref in reversed(todo):  # 오래된 글부터 저장
                try:
                    self._process(board, ref, known.get(ref.external_id), stats)
                except PermanentError as e:
                    stats.failed += 1
                    log.error("[%s] %s 처리 불가: %s", board, ref.external_id, e)
                except Exception as e:  # noqa: BLE001
                    stats.failed += 1
                    log.exception("[%s] %s 처리 실패: %s", board, ref.external_id, e)
                self._sleep(self.s.request_delay_seconds)
        except Exception as e:  # noqa: BLE001
            error = f"{type(e).__name__}: {e}"[:500]
            log.exception("[%s] 수집 중단: %s", board, e)
        done = stats.new + stats.updated
        status = "failed" if error or (stats.failed and not done and not stats.skipped) else ("partial" if stats.failed else "success")
        self.sink.finish_run(run_id, stats, status, error)
        log.info("[%s] 완료(%s) 신규 %d · 갱신 %d · 건너뜀 %d · 실패 %d · 첨부 %d", board, status, stats.new, stats.updated, stats.skipped, stats.failed, stats.attachments)
        return stats

    def _process(self, board: Board, ref: PostRef, existing: dict | None, stats: RunStats) -> None:
        post = with_retry(lambda: self.source.get_post(board, ref), what=f"{board} 상세 {ref.external_id}", retries=self.s.max_retries, base=self.s.retry_base_seconds, sleep=self._sleep)
        post.title, post.content = normalize_text(post.title), normalize_text(post.content)
        if not self.s.collect_attachments and post.attachments:  # 첨부는 내려받지 않고 이름만 본문에 남긴다(본문 이미지는 항상 저장)
            skipped = [a for a in post.attachments if not a.is_body_image]
            if skipped:
                post.content = f"{post.content}\n\n[첨부파일(미수집): {', '.join(a.file_name for a in skipped)}]"
            post.attachments = [a for a in post.attachments if a.is_body_image]
        h = content_hash(post)
        author_hash = hash_author(post.author, self.s.author_salt) if board == "community" else None

        if existing and existing["content_hash"] == h:
            post_id, outcome = existing["id"], "same"
        elif existing:
            post_id, outcome = self.sink.save_post(post, h, author_hash, existing["id"]), "updated"
        elif self.sink.hash_exists(board, h):
            stats.skipped += 1
            log.info("[%s] %s 동일 내용 중복 → 건너뜀", board, ref.external_id)
            return
        else:
            post_id, outcome = self.sink.save_post(post, h, author_hash, None), "new"

        if board == "community" and outcome != "same":
            self.sink.save_comments(post_id, post.comments, self.s.author_salt)

        if board == "notice" and post.attachments:
            self._attachments(post, post_id, stats)
        elif post.attachments:
            log.warning("[%s] 첨부 저장은 아파트 소식만 지원합니다 (%d건 무시)", board, len(post.attachments))

        if outcome == "new":
            stats.new += 1
        elif outcome == "updated":
            stats.updated += 1
        else:
            stats.skipped += 1

    def _attachments(self, post: Post, notice_id: str, stats: RunStats) -> None:
        have = {(a.file_name, a.sha256): a for a in self.sink.attachments_of(notice_id)}
        by_name = {a.file_name: a for a in have.values()}
        dest = self.s.data_dir / "downloads" / post.board / _safe(post.external_id)
        failed = 0
        for ar in post.attachments:
            name = _safe(ar.file_name)
            try:
                path = with_retry(lambda: self.source.fetch_attachment(type(ar)(file_name=name, url=ar.url, local_path=ar.local_path, mime_type=ar.mime_type), dest),
                                  what=f"첨부 {name}", retries=self.s.max_retries, base=self.s.retry_base_seconds, sleep=self._sleep)
                size = path.stat().st_size
                if size > self.s.max_attachment_mb * 1024 * 1024:
                    raise PermanentError(f"첨부 용량 초과({size // 1024 // 1024}MB)")
                sha = _sha256(path)
                prev = by_name.get(ar.file_name)
                if prev and prev.sha256 == sha and prev.extraction_status in ("done", "empty", "unsupported"):
                    continue  # 이미 처리됨
                res = ExtractResult("empty", extractor="body-image") if ar.is_body_image else extract(path)  # 본문 이미지는 글자 추출 없이 보관만
                self.sink.save_attachment(
                    notice_id, file_name=ar.file_name, file_type=ar.mime_type or mimetypes.guess_type(name)[0], local_path=path, sha256=sha, size_bytes=size,
                    status=res.status, extracted_text=res.text, extractor=res.extractor, error=res.error, existing_id=prev.id if prev else None,
                )
                stats.attachments += 1
                log.info("첨부 %s → %s%s", ar.file_name, res.status, f" ({res.error})" if res.error else "")
            except Exception as e:  # noqa: BLE001 첨부 하나가 실패해도 나머지는 계속
                failed += 1
                log.error("첨부 %s 실패: %s", ar.file_name, e)
        if failed:
            raise PermanentError(f"첨부 {failed}건 실패 (다음 실행 시 최근 글 재확인으로 재시도)")
