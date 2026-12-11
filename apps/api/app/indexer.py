"""공지/첨부 → 분할 → 임베딩 → pgvector 저장. 원문(+모델)이 같으면 다시 임베딩하지 않는다.

실행: python -m app.indexer [--force]   (수집 후 새 공지만 임베딩, 무료 등급 호출량 절약)
"""
from __future__ import annotations

import argparse
import hashlib
import logging
import time
from dataclasses import dataclass, field

from .chunking import chunk_text
from .config import Settings
from .gemini import GeminiClient, GeminiError, QuotaExceeded
from .store import Store

log = logging.getLogger("indexer")
BATCH_CHUNKS = 30
BATCH_PAUSE = 25.0  # 무료 등급 임베딩 분당 한도(청크 수 기준) 대비
PAGE = 200


@dataclass
class IndexStats:
    scanned: int = 0
    indexed: int = 0
    skipped: int = 0
    chunks: int = 0
    api_calls: int = 0
    stopped: str | None = None
    errors: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return self.__dict__.copy()


def source_hash(s: Settings, *parts: str) -> str:
    return hashlib.sha1("\x1f".join([s.embed_model, str(s.embed_dim), *parts]).encode("utf-8")).hexdigest()


def embed_text(header: str, chunk: str) -> str:
    return f"{header}\n{chunk}"


class Indexer:
    def __init__(self, s: Settings, store: Store, gemini: GeminiClient):
        self.s, self.store, self.gemini = s, store, gemini

    def _flush(self, doc_type: str, pending: list[dict], st: IndexStats) -> None:
        """pending: {id, hash, header, chunks}. 청크 총합이 100개 이하가 되도록 한 번에 임베딩."""
        if not pending:
            return
        texts = [embed_text(d["header"], c) for d in pending for c in d["chunks"]]
        vecs = self.gemini.embed(texts, task="RETRIEVAL_DOCUMENT")
        st.api_calls += (len(texts) + 99) // 100
        pos = 0
        for d in pending:
            n = len(d["chunks"])
            self.store.replace_embeddings(doc_type, d["id"], d["hash"], d["chunks"], vecs[pos:pos + n])
            pos += n
            st.indexed += 1
            st.chunks += n

    def _run(self, doc_type: str, docs, st: IndexStats) -> None:
        pending: list[dict] = []
        total = 0
        try:
            for d in docs:
                if total + len(d["chunks"]) > BATCH_CHUNKS and pending:
                    self._flush(doc_type, pending, st)
                    time.sleep(BATCH_PAUSE)
                    pending, total = [], 0
                pending.append(d)
                total += len(d["chunks"])
            self._flush(doc_type, pending, st)
        except QuotaExceeded as e:
            st.stopped = "일일 한도 초과" if e.daily else "요청 제한 초과"
            st.errors.append(str(e)[:200])
        except GeminiError as e:
            st.stopped = "Gemini 오류"
            st.errors.append(str(e)[:200])

    def index_notices(self, *, force: bool = False) -> IndexStats:
        st = IndexStats()
        existing = {} if force else self.store.embedding_hashes("notice")
        todo: list[dict] = []
        offset = 0
        while True:
            rows = self.store.list_notices(offset=offset, limit=PAGE)
            for n in rows:
                st.scanned += 1
                h = source_hash(self.s, n["title"], n["content"] or "")
                if existing.get(n["id"]) == h:
                    st.skipped += 1
                    continue
                body = (n["content"] or "").strip() or n["title"]
                chunks = chunk_text(body, self.s.chunk_chars, self.s.chunk_overlap)
                header = f"[{n['title']} | 작성일 {str(n['published_at'])[:10]}]"
                todo.append({"id": n["id"], "hash": h, "header": header, "chunks": chunks})
            if len(rows) < PAGE:
                break
            offset += PAGE
        self._run("notice", todo, st)
        return st

    def index_attachments(self, *, force: bool = False) -> IndexStats:
        st = IndexStats()
        existing = {} if force else self.store.embedding_hashes("notice_attachment")
        todo: list[dict] = []
        offset = 0
        while True:
            rows = self.store.attachments_for_index(offset, PAGE)
            notices = self.store.get_notices(list({r["notice_id"] for r in rows}))
            for a in rows:
                st.scanned += 1
                text = (a.get("extracted_text") or "").strip()
                n = notices.get(a["notice_id"])
                if not text or not n:
                    st.skipped += 1
                    continue
                h = source_hash(self.s, a["file_name"], text)
                if existing.get(a["id"]) == h:
                    st.skipped += 1
                    continue
                header = f"[{n['title']} | 첨부 {a['file_name']} | 작성일 {str(n['published_at'])[:10]}]"
                todo.append({"id": a["id"], "hash": h, "header": header,
                             "chunks": chunk_text(text, self.s.chunk_chars, self.s.chunk_overlap)})
            if len(rows) < PAGE:
                break
            offset += PAGE
        self._run("notice_attachment", todo, st)
        return st

    def run(self, *, force: bool = False) -> dict:
        a = self.index_notices(force=force)
        b = self.index_attachments(force=force) if not a.stopped else IndexStats(stopped=a.stopped)
        return {"notices": a.as_dict(), "attachments": b.as_dict()}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="python -m app.indexer", description="공지/첨부 임베딩 생성")
    p.add_argument("--force", action="store_true", help="이미 임베딩된 문서도 다시 생성")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(name)s: %(message)s")
    s = Settings.from_env()
    store = Store(s)
    result = Indexer(s, store, GeminiClient(s, usage_log=store.log_usage)).run(force=args.force)
    for k, v in result.items():
        log.info("%s: %s", k, v)
    return 1 if any(v.get("stopped") for v in result.values()) else 0


if __name__ == "__main__":
    raise SystemExit(main())
