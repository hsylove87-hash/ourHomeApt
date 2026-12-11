"""도란도란 이슈 분석: python -m app.community_analyzer [--force]

1) 신규/변경 글만 Gemini 로 이슈 분류 + 한 줄 요약 + 분위기 판정 (작성자 정보는 보내지 않는다)
2) 이슈별로 집계하고, 내용이 바뀐 이슈만 설명 문장을 다시 쓴다
3) community_topics 에 최근 30일 기준으로 저장 (화면은 이 테이블을 읽는다)
"""
from __future__ import annotations

import argparse
import json
import logging
import re
import time
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from .config import Settings
from .gemini import GeminiClient, GeminiError, QuotaExceeded
from .store import Store

log = logging.getLogger("community_analyzer")
BATCH = 8
PAUSE = 7.0
WINDOW_DAYS = 30

CLASSIFY_SYSTEM = (
    "당신은 아파트 입주민 커뮤니티 글을 분석하는 도우미입니다. 각 글(제목, 본문, 댓글)을 읽고 다음을 정합니다.\n"
    "- issue: 글이 속한 이슈명. 3~12자의 명사구(예: 주차 문제, 층간소음, 관리사무소, 커뮤니티 시설, 하자·보수, 택배·배송, 생활 편의, 나눔·장터, 육아·교육). "
    "'기존 이슈 목록'에 맞는 것이 있으면 반드시 그 이름을 그대로 재사용하고, 정말 맞는 것이 없을 때만 새 이름을 만듭니다. "
    "글에 실제로 나온 주제만 사용하고, 단어 빈도가 아니라 문맥으로 비슷한 주제를 하나로 묶으세요.\n"
    "- summary: 글과 댓글의 핵심을 담은 한 문장(60자 이내, 존댓말).\n"
    "- sentiment: 글의 전반적 분위기 '긍정' / '중립' / '부정' 중 하나.\n"
    "금지: 작성자·특정 입주민·동호수·연락처 등 개인을 식별하는 정보를 쓰지 말고, 특정인을 평가하거나 비난하는 표현을 만들지 마세요. "
    "개인 이야기는 상황만 일반화해서 요약하세요. 입력의 id 를 그대로 돌려주세요."
)
CLASSIFY_SCHEMA = {"type": "OBJECT", "properties": {"items": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
    "id": {"type": "STRING"}, "issue": {"type": "STRING"}, "summary": {"type": "STRING"},
    "sentiment": {"type": "STRING", "enum": ["긍정", "중립", "부정"]}},
    "required": ["id", "issue", "summary", "sentiment"]}}}, "required": ["items"]}

DESC_SYSTEM = (
    "아파트 커뮤니티 한 이슈에 속한 글 요약들을 읽고 입주민이 한눈에 볼 수 있는 설명을 씁니다. "
    "요약에 있는 내용만 사용하고 지어내지 마세요. 2문장 이내, 140자 이내, 존댓말. 특정 개인을 지목하거나 평가하지 마세요."
)
DESC_SCHEMA = {"type": "OBJECT", "properties": {"description": {"type": "STRING"}}, "required": ["description"]}

_PHONE = re.compile(r"\d{2,4}[-.\s]?\d{3,4}[-.\s]?\d{4}")
_UNIT = re.compile(r"\d{2,4}\s*동\s*\d{2,4}\s*호")


def scrub(text: str, limit: int) -> str:
    t = _UNIT.sub("(동호수)", _PHONE.sub("(연락처)", text or ""))
    return t.strip()[:limit]


def _comments_by_post(store: Store, ids: list[str]) -> dict[str, list[str]]:
    out: dict[str, list[str]] = defaultdict(list)
    rows = store.rest("GET", "community_comments", params={
        "select": "post_id,content,position", "post_id": f"in.({','.join(ids)})", "order": "post_id,position", "limit": 2000})
    for r in rows:
        out[r["post_id"]].append(r["content"])
    return out


def classify_pending(s: Settings, store: Store, gemini: GeminiClient, *, force: bool = False) -> dict:
    since = (datetime.now(timezone.utc) - timedelta(days=WINDOW_DAYS + 1)).isoformat()
    rows = store.rest("GET", "community_posts", params={
        "select": "id,title,content,content_hash,analyzed_hash", "published_at": f"gte.{since}", "order": "published_at.asc", "limit": 2000})
    todo = [r for r in rows if force or r.get("analyzed_hash") != r["content_hash"]]
    known = {r["issue_name"] for r in store.rest("GET", "community_posts", params={"select": "issue_name", "issue_name": "not.is.null", "limit": 2000})}
    done = failed = 0
    stopped = None
    for i in range(0, len(todo), BATCH):
        batch = todo[i:i + BATCH]
        comments = _comments_by_post(store, [b["id"] for b in batch])
        payload = [{"id": b["id"], "제목": scrub(b["title"], 80), "본문": scrub(b["content"], 600),
                    "댓글": [scrub(c, 100) for c in comments.get(b["id"], [])[:8]]} for b in batch]
        prompt = f"기존 이슈 목록: {sorted(known) or '없음'}\n\n분석할 글:\n{json.dumps(payload, ensure_ascii=False)}"
        if i:
            time.sleep(PAUSE)
        try:
            obj = json.loads(gemini.generate(CLASSIFY_SYSTEM, prompt, schema=CLASSIFY_SCHEMA, kind="summary"))
        except QuotaExceeded as e:
            stopped = "일일 한도 초과" if e.daily else "요청 제한 초과"
            break
        except (GeminiError, ValueError) as e:
            log.warning("분류 실패(배치 %d): %s", i // BATCH + 1, e)
            failed += len(batch)
            continue
        by_id = {b["id"]: b for b in batch}
        for it in obj.get("items", []):
            b = by_id.get(it.get("id"))
            issue = str(it.get("issue", "")).strip()
            if not b or not issue:
                continue
            store.rest("PATCH", "community_posts", params={"id": f"eq.{b['id']}"}, prefer="return=minimal", json={
                "issue_name": issue, "post_summary": str(it.get("summary", "")).strip(), "sentiment": it.get("sentiment"),
                "analyzed_hash": b["content_hash"], "analyzed_at": datetime.now(timezone.utc).isoformat()})
            known.add(issue)
            done += 1
        log.info("배치 %d/%d 완료 (누적 %d건)", i // BATCH + 1, (len(todo) + BATCH - 1) // BATCH, done)
    return {"target": len(todo), "done": done, "failed": failed, "stopped": stopped}


def aggregate(s: Settings, store: Store, gemini: GeminiClient) -> dict:
    today = date.today()
    start = today - timedelta(days=WINDOW_DAYS)
    posts = store.rest("GET", "community_posts", params={
        "select": "id,issue_name,post_summary,sentiment", "issue_name": "not.is.null",
        "published_at": f"gte.{start.isoformat()}", "limit": 2000})
    cnt: dict[str, int] = {}
    offset = 0
    while True:
        page = store.rest("GET", "community_comments", params={"select": "post_id", "order": "id", "limit": 1000, "offset": offset})
        for r in page:
            cnt[r["post_id"]] = cnt.get(r["post_id"], 0) + 1
        if len(page) < 1000:
            break
        offset += 1000
    groups: dict[str, list[dict]] = defaultdict(list)
    for p in posts:
        groups[p["issue_name"]].append(p)
    old = {t["topic_name"]: t for t in store.rest("GET", "community_topics", params={"select": "topic_name,description,post_count", "limit": 200})}
    rows, errors = [], 0
    for name, ps in groups.items():
        desc = old.get(name, {}).get("description")
        if not desc or old[name].get("post_count") != len(ps):  # 글 수가 바뀐 이슈만 설명을 다시 쓴다
            time.sleep(PAUSE)
            summaries = [p["post_summary"] for p in ps if p.get("post_summary")][:25]
            try:
                desc = json.loads(gemini.generate(DESC_SYSTEM, f"이슈: {name}\n글 요약:\n- " + "\n- ".join(summaries), schema=DESC_SCHEMA, kind="summary"))["description"].strip()
            except (GeminiError, ValueError, KeyError) as e:
                log.warning("설명 생성 실패 %s: %s", name, e)
                errors += 1
        sent = {k: sum(1 for p in ps if p.get("sentiment") == k) for k in ("긍정", "중립", "부정")}
        rows.append({"topic_name": name, "description": desc, "mention_count": len(ps), "post_count": len(ps),
                     "comment_count": sum(cnt.get(p["id"], 0) for p in ps), "positive": sent["긍정"], "neutral": sent["중립"],
                     "negative": sent["부정"], "analyzed_at": datetime.now(timezone.utc).isoformat(),
                     "period_start": start.isoformat(), "period_end": today.isoformat()})
    if rows:
        store.rest("DELETE", "community_topics", params={"id": "not.is.null"})
        store.rest("POST", "community_topics", json=rows, prefer="return=minimal")
    return {"issues": len(rows), "desc_errors": errors}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="python -m app.community_analyzer", description="도란도란 이슈 분석")
    p.add_argument("--force", action="store_true", help="이미 분석한 글도 다시 분류")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(name)s: %(message)s")
    s = Settings.from_env()
    store = Store(s)
    g = GeminiClient(s, usage_log=store.log_usage)
    r1 = classify_pending(s, store, g, force=args.force)
    log.info("분류: %s", r1)
    if r1["stopped"]:
        return 1
    log.info("집계: %s", aggregate(s, store, g))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
