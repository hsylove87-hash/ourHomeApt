from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from .config import Settings


def _build(args, settings: Settings):
    from .sinks.memory import MemorySink
    from .sinks.supabase import SupabaseSink
    from .sources import make_source
    source = make_source(args.source, settings, Path(args.root))
    sink = MemorySink() if args.dry_run else SupabaseSink(settings)
    return source, sink


def _boards(arg: str) -> list[str]:
    return ["notice", "community"] if arg == "all" else [arg]


def _since(args):
    s = getattr(args, "since", None)
    if not s:
        return None
    from datetime import datetime, timedelta, timezone
    return datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=timezone(timedelta(hours=9)))


def cmd_run(args, settings: Settings, trigger="manual") -> int:
    from .pipeline import Collector
    source, sink = _build(args, settings)
    try:
        c = Collector(source, sink, settings)
        bad = 0
        for b in _boards(args.board):
            st = c.run(b, limit=args.limit, recheck_recent=args.recheck, trigger=trigger, since=_since(args))
            bad += 1 if st.failed else 0
        if not args.dry_run:
            _auto_prune(sink)
        return 1 if bad else 0
    finally:
        source.close()


def _auto_prune(sink) -> None:
    import logging
    import os
    from .retention import prune
    try:
        res = prune(sink, int(os.getenv("MAX_LIVE_DB_MB", "350")), int(os.getenv("MAX_STORAGE_MB", "800")))
        if any(res["deleted"].values()):
            logging.getLogger("retention").warning("용량 한도 초과로 오래된 글 삭제: %s", res["deleted"])
    except Exception as e:  # noqa: BLE001 용량 점검 실패가 수집 결과를 막지 않도록
        logging.getLogger("retention").warning("용량 점검 건너뜀: %s", e)


def cmd_watch(args, settings: Settings) -> int:
    import logging
    log = logging.getLogger("watch")
    log.info("자동 수집 시작: %d분 간격 (Ctrl+C 로 종료)", args.interval)
    while True:
        try:
            cmd_run(args, settings, trigger="schedule")
        except Exception:  # noqa: BLE001 한 번 실패해도 다음 주기에 계속
            log.exception("수집 주기 실패")
        time.sleep(args.interval * 60)


def cmd_molit(args, settings: Settings) -> int:
    from .molit import MolitCollector, MolitConfig, SupabaseTradeSink
    from .retry import PermanentError
    from .sinks.supabase import SupabaseSink
    try:
        c = MolitCollector(settings, MolitConfig.from_env(),
                           sink=None if args.dry_run else SupabaseTradeSink(SupabaseSink(settings)))
    except PermanentError as e:
        print(f"→ {e}", file=sys.stderr)
        return 1
    st = c.run(args.months)
    print(f"{st.months}개월 · API {st.api_calls}회 · 조회 {st.fetched}건 · 대상 단지 {st.matched}건 · "
          f"저장 {st.saved}건{' (dry-run)' if args.dry_run else ''}")
    for e in st.errors:
        print("  오류:", e, file=sys.stderr)
    if st.fetched and not st.matched:
        print("→ 조회는 됐지만 대상 단지와 일치하는 거래가 없습니다. MOLIT_APT_KEYWORDS / MOLIT_LEGAL_DONG 을 확인하세요.", file=sys.stderr)
    return 1 if st.errors else 0


def cmd_extract(args, settings: Settings) -> int:
    from .extractors import extract
    r = extract(Path(args.file))
    print(json.dumps({"status": r.status, "extractor": r.extractor, "error": r.error, "text": r.text[:args.chars]}, ensure_ascii=False, indent=2))
    return 0 if r.status in ("done", "empty") else 1


def cmd_probe(args, settings: Settings) -> int:
    from . import adb_probe as ap
    devs = ap.devices()
    print("연결된 기기:", json.dumps(devs, ensure_ascii=False))
    ok = [d for d in devs if d["state"] == "device"]
    if not ok:
        print("→ 기기가 없거나 인증 전입니다. USB 디버깅 켜기 + 기기 화면의 '허용' 확인", file=sys.stderr)
        return 1
    serial = ok[0]["serial"]
    if args.keyword:
        pkgs = ap.find_packages(serial, args.keyword)
        print("패키지 후보:", pkgs)
        if args.package is None and pkgs:
            args.package = pkgs[0]
    if args.package:
        print(json.dumps(ap.package_summary(serial, args.package), ensure_ascii=False, indent=2))
    if args.screen:
        out = Path(args.save or "data/probe/screen.xml")
        xml = ap.screen_hierarchy(serial, out)
        print(json.dumps(ap.analyze_hierarchy(xml), ensure_ascii=False, indent=2))
        print(f"화면 XML 저장: {out}")
    return 0


def cmd_history(args, settings: Settings) -> int:
    from .sinks.supabase import SupabaseSink
    sink = SupabaseSink(settings)
    rows = sink._rest("GET", "collection_runs", params={"select": "started_at,board,source,trigger,status,new_count,updated_count,skipped_count,failed_count,attachment_count", "order": "started_at.desc", "limit": args.n})
    for r in rows:
        print(f"{r['started_at'][:19]} {r['board']:9} {r['source']:8} {r['trigger']:8} {r['status']:8} 신규{r['new_count']} 갱신{r['updated_count']} 건너뜀{r['skipped_count']} 실패{r['failed_count']} 첨부{r['attachment_count']}")
    return 0


def cmd_usage(args, settings: Settings) -> int:
    import os
    from .retention import MB, prune
    from .sinks.supabase import SupabaseSink
    max_live = int(os.getenv("MAX_LIVE_DB_MB", "350"))
    max_storage = int(os.getenv("MAX_STORAGE_MB", "800"))
    res = prune(SupabaseSink(settings), max_live, max_storage, dry_run=not args.prune)
    u = res["usage"]
    print(f"DB 실제 {u.physical_db / MB:.1f}MB (무료 500MB) · 데이터 추정 {u.live / MB:.1f}MB (한도 {max_live}MB) · 스토리지 {u.storage / MB:.1f}MB (무료 1GB, 한도 {max_storage}MB)")
    if args.prune:
        print(f"삭제: 커뮤니티 {res['deleted']['community']}건 · 공지 {res['deleted']['notice']}건")
    elif res["over"]:
        print("→ 한도 초과. 오래된 글부터 정리하려면 --prune 을 붙여 실행하세요.")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="collector", description="우리 아파트 AI 수집기")
    p.add_argument("-v", "--verbose", action="store_true")
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(sp):
        sp.add_argument("--board", choices=["notice", "community", "all"], default="all")
        sp.add_argument("--source", choices=["fixture", "http_api", "appium", "adb_ui"], default="fixture")
        sp.add_argument("--root", default=".", help="fixtures/ 및 설정 파일이 있는 폴더")
        sp.add_argument("--limit", type=int, default=30)
        sp.add_argument("--since", help="이 작성일(YYYY-MM-DD) 이후 글만 수집")
        sp.add_argument("--recheck", type=int, default=0, help="최근 N개 기존 글 재확인(수정/첨부 보완)")
        sp.add_argument("--dry-run", action="store_true", help="DB 에 쓰지 않고 메모리에서만 실행")

    r = sub.add_parser("run", help="수동 수집 1회"); common(r); r.set_defaults(fn=cmd_run)
    mo = sub.add_parser("molit", help="국토교통부 실거래가 수집(매매/전월세)")
    mo.add_argument("--months", type=int, default=3, help="이번 달부터 거슬러 올라갈 개월 수")
    mo.add_argument("--dry-run", action="store_true"); mo.set_defaults(fn=cmd_molit)
    w = sub.add_parser("watch", help="주기적 자동 수집"); common(w); w.add_argument("--interval", type=int, default=60, help="분"); w.set_defaults(fn=cmd_watch, recheck=5)
    e = sub.add_parser("extract", help="첨부 파일 하나의 텍스트 추출 테스트"); e.add_argument("file"); e.add_argument("--chars", type=int, default=1000); e.set_defaults(fn=cmd_extract)
    a = sub.add_parser("probe", help="ADB 로 앱 구조 점검(읽기 전용)"); a.add_argument("--keyword", help="패키지명 검색어"); a.add_argument("--package"); a.add_argument("--screen", action="store_true", help="현재 화면 UI 계층 분석"); a.add_argument("--save"); a.set_defaults(fn=cmd_probe)
    h = sub.add_parser("history", help="최근 수집 이력"); h.add_argument("-n", type=int, default=10); h.set_defaults(fn=cmd_history)

    u = sub.add_parser("usage", help="DB/스토리지 사용량 확인 (--prune: 한도 초과 시 오래된 글부터 삭제)"); u.add_argument("--prune", action="store_true"); u.set_defaults(fn=cmd_usage)

    args = p.parse_args(argv)
    settings = Settings.from_env()
    from .logging_setup import setup_logging
    setup_logging(settings.data_dir / "logs", args.verbose)
    return args.fn(args, settings)


if __name__ == "__main__":
    sys.exit(main())
