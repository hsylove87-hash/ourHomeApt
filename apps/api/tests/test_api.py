from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.chunking import chunk_text
from app.config import Settings
from app.gemini import QuotaExceeded
from app.indexer import Indexer
from app.main import create_app
from app.rag import RagEngine
from app.verify import find_unverified

NID = "n1"
NOTICE = {"id": NID, "title": "엘리베이터 점검 안내", "content": "8월 10일 오전 9시 점검, 비용 3,000원.",
          "published_at": "2026-08-05T00:00:00+09:00", "source_url": None, "category": "공지",
          "content_hash": "h", "collected_at": "2026-08-06T00:00:00Z"}


class FakeStore:
    def __init__(self, notices=None):
        self.notices = notices if notices is not None else [NOTICE]
        self.emb_hashes: dict = {}
        self.replaced: list = []
        self.answers: dict = {}
        self.usage: list = []
        self.matches = [{"document_type": "notice", "document_id": NID, "chunk_index": 0,
                         "chunk_content": "[엘리베이터 점검 안내] 8월 10일 오전 9시 점검, 비용 3,000원.", "similarity": 0.8}]
        self.profile = {"role": "resident", "verified": True}

    def list_notices(self, *, offset, limit): return self.notices[offset:offset + limit]
    def get_notices(self, ids): return {n["id"]: n for n in self.notices if n["id"] in ids}
    def recent_notices(self, limit): return self.notices[:limit]
    def corpus_version(self): return "v1"
    def attachments_for_index(self, o, l): return []
    def attachments_by_ids(self, ids): return {}
    def embedding_hashes(self, t): return dict(self.emb_hashes)
    def replace_embeddings(self, t, i, h, chunks, vecs):
        self.replaced.append((t, i, h, len(chunks))); self.emb_hashes[i] = h
    def match(self, v, n): return self.matches
    def get_answer(self, k, c): return self.answers.get((k, c))
    def save_answer(self, k, c, a): self.answers[(k, c)] = a
    def log_usage(self, row): self.usage.append(row)
    def count_usage(self, **kw): return 0
    def get_summary(self, i): return None
    def save_summary(self, *a): pass
    def get_user(self, tok): return {"id": "u1"} if tok == "good" else None
    def get_profile(self, uid): return self.profile


class FakeGemini:
    def __init__(self, reply=None, error=None):
        self.reply = reply or '{"answer": "엘리베이터 점검은 8월 10일 오전 9시입니다. (엘리베이터 점검 안내, 2026-08-05)", "found": true, "cited": [1]}'
        self.error, self.embeds, self.gens = error, 0, 0

    def embed(self, texts, *, task, user_id=None):
        self.embeds += 1
        return [[0.1, 0.2]] * len(texts)

    def generate(self, system, user, **kw):
        self.gens += 1
        if self.error:
            raise self.error
        return self.reply


def settings(**kw):
    return Settings(supabase_url="http://x", supabase_service_key="k", gemini_api_key="g", **kw)


def clock():
    return datetime(2026, 8, 8, tzinfo=timezone.utc)


def engine(store=None, gem=None):
    return RagEngine(settings(), store or FakeStore(), gem or FakeGemini(), clock=clock)


def test_chunking_overlap_and_size():
    text = " ".join(f"문장{i}번입니다." for i in range(300))
    chunks = chunk_text(text, 300, 40)
    assert len(chunks) > 3 and all(len(c) <= 300 for c in chunks)
    assert chunk_text("") == [] and chunk_text("짧은 글") == ["짧은 글"]


def test_verify_flags_missing_numbers():
    ctx = "8월 10일 점검, 비용 3,000원"
    assert find_unverified("8월 10일에 3,000원 입니다", ctx) == []
    bad = find_unverified("8월 11일에 5,000원 입니다", ctx)
    assert "8월 11일" in bad and "5,000원" in bad


def test_answer_with_sources_and_cache():
    st, gem = FakeStore(), FakeGemini()
    e = engine(st, gem)
    r = e.answer("엘리베이터 점검 언제야?")
    assert r["found"] and r["sources"][0]["title"] == "엘리베이터 점검 안내"
    assert r["sources"][0]["published_at"] == "2026-08-05" and r["unverified"] == []
    r2 = e.answer("엘리베이터  점검 언제야?")
    assert r2["cached"] and gem.gens == 1 and gem.embeds == 1


def test_no_match_skips_generation():
    st, gem = FakeStore(), FakeGemini()
    st.matches = []
    r = engine(st, gem).answer("주차장 요금?")
    assert not r["found"] and r["sources"] == [] and gem.gens == 0


def test_stale_marked():
    st = FakeStore([{**NOTICE, "published_at": "2025-01-01T00:00:00+09:00"}])
    r = engine(st).answer("엘리베이터 점검")
    assert r["sources"][0]["stale"] is True


def test_indexer_reuses_embeddings():
    st, gem = FakeStore(), FakeGemini()
    ix = Indexer(settings(), st, gem)
    assert ix.index_notices().indexed == 1
    again = ix.index_notices()
    assert again.indexed == 0 and again.skipped == 1 and gem.embeds == 1


def test_indexer_stops_on_quota():
    class QGem(FakeGemini):
        def embed(self, *a, **k): raise QuotaExceeded("x", daily=True)
    r = Indexer(settings(), FakeStore(), QGem()).index_notices()
    assert r.stopped and r.indexed == 0


@pytest.fixture
def client():
    st = FakeStore()
    def make(gem=None, **kw):
        return TestClient(create_app(settings(**kw), store=st, gemini=gem or FakeGemini())), st
    return make


H = {"Authorization": "Bearer good"}


def test_api_auth(client):
    c, st = client()
    assert c.post("/api/v1/chat", json={"question": "a"}).status_code == 401
    assert c.post("/api/v1/chat", json={"question": "a"}, headers={"Authorization": "Bearer bad"}).status_code == 401
    st.profile = {"role": "resident", "verified": False}
    assert c.post("/api/v1/chat", json={"question": "a"}, headers=H).status_code == 403
    st.profile = {"role": "resident", "verified": True}
    assert c.post("/api/v1/chat", json={"question": "엘리베이터"}, headers=H).status_code == 200


def test_api_quota_message(client):
    c, _ = client(FakeGemini(error=QuotaExceeded("q", daily=True)))
    r = c.post("/api/v1/chat", json={"question": "엘리베이터"}, headers=H)
    assert r.status_code == 429 and "내일" in r.json()["detail"]


def test_api_rate_limit(client):
    c, _ = client(chat_rate_limit_per_min=2)
    codes = [c.post("/api/v1/chat", json={"question": f"질문{i}"}, headers=H).status_code for i in range(3)]
    assert codes == [200, 200, 429]
