"""공지 목록용 한 줄 요약 생성: python -m app.summarizer [--force]

OCR 로 읽은 공고 원문은 글자 깨짐이 있어서 Gemini 로 정리된 제목과 한 줄 요약을 만들어 notices.headline / brief 에 저장한다.
"""
from __future__ import annotations

import argparse
import logging
import time
from datetime import datetime, timezone

from .config import Settings
from .gemini import GeminiClient, GeminiError, QuotaExceeded
from .store import Store

log = logging.getLogger("summarizer")

SYSTEM = (
    "당신은 아파트 관리사무소 공고를 입주민용 목록 문구로 정리하는 도우미입니다. "
    "입력은 게시글 제목과 이미지 OCR 본문이며 OCR 오탈자와 로고·UI 잡음이 섞여 있을 수 있습니다. "
    "본문에 실제로 적힌 내용만 사용하고 추측하거나 지어내지 마세요. 날짜·시간·동·금액 같은 핵심 수치는 그대로 유지하세요.\n"
    "- headline: 공고의 주제를 나타내는 간결한 제목 (30자 이내, 괄호 안내문구 제외)\n"
    "- brief: 공고의 핵심(무엇을, 언제, 누가/어디서)을 담은 한 문장 (70자 이내, 존댓말 '~합니다/~입니다')\n"
    "본문에서 내용을 알 수 없으면 brief 는 제목만으로 알 수 있는 사실만 적으세요."
)
SCHEMA = {"type": "OBJECT", "properties": {"headline": {"type": "STRING"}, "brief": {"type": "STRING"}},
          "required": ["headline", "brief"]}


def summarize_pending(s: Settings, store: Store, gemini: GeminiClient, *, force: bool = False, pause: float = 7.0) -> dict:
    params = {"select": "id,title,content,published_at,brief", "order": "published_at.desc", "limit": 1000}
    if not force:
        params["brief"] = "is.null"
    rows = store.rest("GET", "notices", params=params)
    done = failed = 0
    stopped = None
    for i, n in enumerate(rows):
        if i:
            time.sleep(pause)  # 무료 등급 분당 요청 한도 대비
        text = (n["content"] or "")[:6000]
        try:
            raw = gemini.generate(SYSTEM, f"제목: {n['title']}\n\n본문:\n{text}", schema=SCHEMA, kind="summary")
            import json
            obj = json.loads(raw)
            headline, brief = str(obj["headline"]).strip(), str(obj["brief"]).strip()
            if not headline or not brief:
                raise ValueError("빈 요약")
        except QuotaExceeded as e:
            stopped = "일일 한도 초과" if e.daily else "요청 제한 초과"
            break
        except (GeminiError, ValueError, KeyError) as e:
            log.warning("요약 실패 %s: %s", n["title"][:30], e)
            failed += 1
            continue
        store.rest("PATCH", "notices", params={"id": f"eq.{n['id']}"}, prefer="return=minimal", json={
            "headline": headline, "brief": brief, "brief_model": s.chat_model,
            "brief_at": datetime.now(timezone.utc).isoformat()})
        log.info("%s → %s / %s", n["title"][:25], headline, brief)
        done += 1
    return {"target": len(rows), "done": done, "failed": failed, "stopped": stopped}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="python -m app.summarizer", description="공지 한 줄 요약 생성")
    p.add_argument("--force", action="store_true", help="이미 요약된 공지도 다시 생성")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(name)s: %(message)s")
    s = Settings.from_env()
    store = Store(s)
    result = summarize_pending(s, store, GeminiClient(s, usage_log=store.log_usage), force=args.force)
    log.info("결과: %s", result)
    return 1 if result["stopped"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
