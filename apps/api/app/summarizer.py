"""공지 목록용 한 줄 요약 및 확정 일정 추출: python -m app.summarizer [--force] [--schedules-only]

OCR 로 읽은 공고 원문은 글자 깨짐이 있어서 Gemini 로 정리된 제목과 한 줄 요약을 만들어 notices.headline / brief 에 저장한다.
또한 명확한 날짜가 있는 실행 일정(점검·소독·회의·운영변경 등)만 추출해 notices.schedules 에 저장한다.
"""
from __future__ import annotations

import argparse
import json
import logging
import re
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

SCHEDULE_SYSTEM = (
    "당신은 아파트 관리사무소 공고에서 입주민이 날짜를 확인하고 대비해야 하는 '확정 실행 일정'만 추출하는 도우미입니다.\n"
    "추출 대상: 승강기 정기점검·보수, 정기 소독·방역, 시설물 점검·보수, 입주자대표회의·각종 회의 개최, 커뮤니티 시설 휴관·운영 변경, 기타 입주민 참여/주의가 필요한 날짜가 명시된 일정.\n"
    "제외 대상: 용역 계약서, 입찰/업체 선정 결과 공고, 이미 지난 회의 결과 보고, 날짜가 불명확하거나 미정인 공지.\n"
    "규칙:\n"
    "- 본문과 게시일(published_at)을 참고해 날짜가 명확할 때만 YYYY-MM-DD 형식으로 적고, 절대 추측하거나 만들어내지 마세요.\n"
    "- 해당 공지가 일정 공지가 아니거나 명확한 날짜가 없으면 items 를 빈 배열 [] 로 반환하세요.\n"
    "- category 는 elevator, disinfection, facility, meeting, community, general 중 하나를 선택하세요.\n"
    "- time, location, target 은 본문에 명시된 경우만 적고 없으면 빈 문자열로 두세요."
)
SCHEDULE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "items": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "date": {"type": "STRING"},
                    "end_date": {"type": "STRING"},
                    "title": {"type": "STRING"},
                    "time": {"type": "STRING"},
                    "location": {"type": "STRING"},
                    "target": {"type": "STRING"},
                    "category": {"type": "STRING", "enum": ["elevator", "disinfection", "facility", "meeting", "community", "general"]},
                },
                "required": ["date", "title", "category"],
            },
        }
    },
    "required": ["items"],
}

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _clean_schedules(raw_items: list[dict]) -> list[dict]:
    out = []
    for it in raw_items or []:
        d = str(it.get("date") or "").strip()
        title = str(it.get("title") or "").strip()
        if not _DATE_RE.match(d) or not title:
            continue
        ed = str(it.get("end_date") or "").strip()
        out.append({
            "date": d,
            "end_date": ed if _DATE_RE.match(ed) and ed >= d else None,
            "title": title[:60],
            "time": str(it.get("time") or "").strip()[:40] or None,
            "location": str(it.get("location") or "").strip()[:40] or None,
            "target": str(it.get("target") or "").strip()[:40] or None,
            "category": str(it.get("category") or "general").strip(),
        })
    return out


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


def extract_pending_schedules(s: Settings, store: Store, gemini: GeminiClient, *, force: bool = False, pause: float = 7.0) -> dict:
    params = {"select": "id,title,content,published_at,schedules", "order": "published_at.desc", "limit": 1000}
    if not force:
        params["schedules"] = "is.null"
    rows = store.rest("GET", "notices", params=params)
    done = failed = 0
    stopped = None
    for i, n in enumerate(rows):
        if i:
            time.sleep(pause)
        text = (n["content"] or "")[:6000]
        pub = str(n.get("published_at") or "")[:10]
        try:
            raw = gemini.generate(
                SCHEDULE_SYSTEM,
                f"게시일: {pub}\n제목: {n['title']}\n\n본문:\n{text}",
                schema=SCHEDULE_SCHEMA,
                kind="summary",
            )
            obj = json.loads(raw)
            items = _clean_schedules(obj.get("items", []))
        except QuotaExceeded as e:
            stopped = "일일 한도 초과" if e.daily else "요청 제한 초과"
            break
        except (GeminiError, ValueError, KeyError) as e:
            log.warning("일정 추출 실패 %s: %s", n["title"][:30], e)
            failed += 1
            continue
        store.rest("PATCH", "notices", params={"id": f"eq.{n['id']}"}, prefer="return=minimal", json={"schedules": items})
        log.info("일정 %s → %d건", n["title"][:25], len(items))
        done += 1
    return {"target": len(rows), "done": done, "failed": failed, "stopped": stopped}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="python -m app.summarizer", description="공지 한 줄 요약 및 일정 추출")
    p.add_argument("--force", action="store_true", help="이미 처리된 공지도 다시 생성")
    p.add_argument("--schedules-only", action="store_true", help="일정(schedules)만 추출")
    args = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(name)s: %(message)s")
    s = Settings.from_env()
    store = Store(s)
    gemini = GeminiClient(s, usage_log=store.log_usage)
    if not args.schedules_only:
        r1 = summarize_pending(s, store, gemini, force=args.force)
        log.info("요약 결과: %s", r1)
        if r1["stopped"]:
            return 1
    r2 = extract_pending_schedules(s, store, gemini, force=args.force)
    log.info("일정 추출 결과: %s", r2)
    return 1 if r2["stopped"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
