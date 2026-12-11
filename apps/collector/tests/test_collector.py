import json
import struct
import zlib
from pathlib import Path

import httpx
import pytest

from collector.config import Settings
from collector.extractors import extract
from collector.extractors.hwp_ex import _section_text
from collector.models import Post, content_hash, hash_author
from collector.pipeline import Collector
from collector.retry import PermanentError, with_retry
from collector.sinks.memory import MemorySink
from collector.sinks.supabase import SupabaseSink
from collector.sources.fixture import FixtureSource
from collector.sources.http_api import HttpApiSource
from tests.make_fixtures import build


@pytest.fixture()
def fx(tmp_path):
    root = tmp_path / "fx"
    build(root)
    return root


@pytest.fixture()
def settings(tmp_path):
    return Settings(data_dir=tmp_path / "data", retry_base_seconds=0, request_delay_seconds=0, author_salt="s")


def collector(fx, settings, sink=None):
    sink = sink or MemorySink()
    return Collector(FixtureSource(fx), sink, settings, sleep=lambda s: None), sink


# ---------- 추출기 ----------
def test_extractors_by_format(fx):
    assert "Elevator" in extract(fx / "files/schedule.pdf").text
    x = extract(fx / "files/table.xlsx"); assert x.status == "done" and "103동" in x.text
    d = extract(fx / "files/fees.docx"); assert "1,200,000" in d.text and "항목 | 금액" in d.text
    h = extract(fx / "files/rule.hwpx"); assert "과태료" in h.text


def test_unsupported_and_failed_are_recorded_not_raised(fx, tmp_path):
    u = extract(fx / "files/plan.dwg"); assert u.status == "unsupported" and ".dwg" in u.error
    bad = tmp_path / "broken.pdf"; bad.write_bytes(b"not a pdf")
    f = extract(bad); assert f.status == "failed" and f.error
    img = tmp_path / "a.png"; img.write_bytes(b"x")
    assert extract(img).status in ("unsupported", "failed")  # OCR 미설치 또는 잘못된 이미지
    notole = tmp_path / "x.hwp"; notole.write_bytes(b"nope")
    assert extract(notole).status == "unsupported"


def test_hwp_record_parser():
    text = "공지사항 안내".encode("utf-16-le")
    rec = struct.pack("<I", (66 & 0x3FF) | (0 << 10) | (len(text) << 20)) + text
    assert _section_text(rec) == "공지사항 안내"
    assert _section_text(zlib.decompress(zlib.compress(rec))) == "공지사항 안내"


# ---------- 파이프라인 ----------
def test_collects_new_posts_with_attachments(fx, settings):
    c, sink = collector(fx, settings)
    st = c.run("notice")
    assert (st.listed, st.new, st.failed, st.attachments) == (3, 3, 0, 5)
    statuses = {a["file_name"]: a["status"] for a in sink.atts.values()}
    assert statuses["도면.dwg"] == "unsupported" and statuses["점검일정.pdf"] == "done"
    assert Path(next(a["local_path"] for a in sink.atts.values() if a["file_name"] == "도면.dwg")).exists()  # 미지원도 원본 보존
    assert sink.runs and all(r["status"] == "success" for r in sink.runs.values())


def test_rerun_skips_existing_and_only_adds_new(fx, settings):
    c, sink = collector(fx, settings)
    c.run("notice")
    again = c.run("notice")
    assert (again.new, again.skipped, again.attachments) == (0, 3, 0)
    data = json.loads((fx / "notice.json").read_text(encoding="utf-8"))
    data.append({"id": "n-1004", "title": "[TEST] 신규", "published_at": "2026-12-11T09:00:00", "content": "새 글"})
    (fx / "notice.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    third = c.run("notice")
    assert (third.new, third.skipped) == (1, 3) and len(sink.posts) == 4


def test_same_content_under_new_id_is_duplicate(fx, settings):
    c, sink = collector(fx, settings)
    c.run("notice")
    data = json.loads((fx / "notice.json").read_text(encoding="utf-8"))
    dup = dict(data[0], id="n-9999", attachments=[])
    (fx / "notice.json").write_text(json.dumps(data + [dup], ensure_ascii=False), encoding="utf-8")
    st = c.run("notice")
    assert st.new == 0 and len(sink.posts) == 3


def test_edited_post_is_updated_on_recheck_without_reprocessing_attachments(fx, settings):
    c, sink = collector(fx, settings)
    c.run("notice")
    data = json.loads((fx / "notice.json").read_text(encoding="utf-8"))
    for d in data:
        if d["id"] == "n-1003":
            d["content"] = "수정된 내용"
    (fx / "notice.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    st = c.run("notice", recheck_recent=3)
    assert st.updated == 1 and st.attachments == 0 and len(sink.posts) == 3
    assert any(p["content"] == "수정된 내용" for p in sink.posts.values())


def test_community_hashes_author_and_ignores_attachments(fx, settings):
    c, sink = collector(fx, settings)
    st = c.run("community")
    assert st.new == 2
    for p in sink.posts.values():
        assert p["author_hash"] and "홍길동" not in str(p) and "김철수" not in str(p)
    assert hash_author("홍길동", "s") == hash_author(" 홍길동 ", "s")


def test_one_failing_post_does_not_stop_others(fx, settings):
    data = json.loads((fx / "notice.json").read_text(encoding="utf-8"))
    data[0]["attachments"] = [{"file_name": "x.pdf", "path": "files/missing.pdf"}]
    (fx / "notice.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    c, sink = collector(fx, settings)
    st = c.run("notice")
    assert st.failed == 1 and st.new == 2
    assert [r["status"] for r in sink.runs.values()] == ["partial"]


def test_list_failure_marks_run_failed(tmp_path, settings):
    c = Collector(FixtureSource(tmp_path / "empty"), MemorySink(), settings, sleep=lambda s: None)
    c.run("notice")
    assert list(c.sink.runs.values())[0]["status"] == "failed"


def test_content_hash_is_stable_and_whitespace_insensitive():
    from datetime import datetime
    a = Post("notice", "1", "제목 ", "본문\r\n", datetime(2026, 1, 1))
    b = Post("notice", "2", "제목", "본문", datetime(2026, 1, 1, 23))
    assert content_hash(a) == content_hash(b)


# ---------- 재시도 ----------
def test_retry_then_success_and_permanent():
    calls = {"n": 0}
    def flaky():
        calls["n"] += 1
        if calls["n"] < 3:
            raise RuntimeError("일시 오류")
        return "ok"
    assert with_retry(flaky, what="t", retries=3, base=0, sleep=lambda s: None) == "ok" and calls["n"] == 3
    with pytest.raises(PermanentError):
        with_retry(lambda: (_ for _ in ()).throw(PermanentError("403")), what="t", retries=3, base=0, sleep=lambda s: None)


# ---------- Supabase 싱크 (HTTP 목킹) ----------
def test_supabase_sink_requests(tmp_path, settings):
    seen = []
    def handler(req: httpx.Request):
        seen.append((req.method, req.url.path, req.headers.get("authorization")))
        if req.url.path.startswith("/storage"):
            return httpx.Response(200, json={"Key": "ok"})
        if req.method == "POST":
            return httpx.Response(201, json=[{"id": "uuid-1"}])
        return httpx.Response(200, json=[])
    s = Settings(supabase_url="http://sb", supabase_service_key="KEY", retry_base_seconds=0)
    sink = SupabaseSink(s, httpx.Client(base_url="http://sb", transport=httpx.MockTransport(handler), headers={"Authorization": "Bearer KEY"}))
    rid = sink.start_run("fixture", "notice", "manual")
    assert rid == "uuid-1" and sink.known_posts("notice") == {} and sink.hash_exists("notice", "h") is False
    f = tmp_path / "a.pdf"; f.write_bytes(b"%PDF")
    sink.save_attachment("nid", file_name="점검.pdf", file_type=None, local_path=f, sha256="a" * 64, size_bytes=4, status="done",
                         extracted_text="t", extractor="pdf", error=None, existing_id=None)
    assert any(p.startswith("/storage/v1/object/notice-attachments/notices/nid/") for _, p, _ in seen)
    assert all(a == "Bearer KEY" for _, _, a in seen)


def test_supabase_requires_keys():
    with pytest.raises(PermanentError):
        SupabaseSink(Settings())


# ---------- HTTP API 소스 (설정 기반, 목킹) ----------
def test_http_source_maps_fields_and_does_not_bypass_403(tmp_path):
    cfg = {"base_url": "http://api", "boards": {"notice": {"list": "/l", "detail": "/d/{id}"}},
           "fields": {"items": "data", "id": "id", "title": "t", "content": "b", "published_at": "at", "attachments": "files", "att_name": "n", "att_url": "u"}}
    p = tmp_path / "source_config.json"; p.write_text(json.dumps(cfg), encoding="utf-8")
    def handler(req):
        if req.url.path == "/l":
            return httpx.Response(200, json={"data": [{"id": 7, "t": "제목", "at": "2026-12-10T09:00:00Z"}]})
        if req.url.path == "/d/7":
            return httpx.Response(200, json={"t": "제목", "b": "본문", "at": "2026-12-10T09:00:00Z", "files": [{"n": "a.txt", "u": "/f/a"}]})
        if req.url.path == "/f/a":
            return httpx.Response(200, content=b"hello")
        return httpx.Response(403)
    src = HttpApiSource(p, httpx.Client(base_url="http://api", transport=httpx.MockTransport(handler)))
    ref = src.list_posts("notice", 5)[0]
    post = src.get_post("notice", ref)
    assert post.content == "본문" and post.attachments[0].file_name == "a.txt"
    assert src.fetch_attachment(post.attachments[0], tmp_path / "d").read_bytes() == b"hello"
    with pytest.raises(PermanentError):
        src._get("/forbidden")
