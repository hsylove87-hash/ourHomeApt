"""ADB + UIAutomator 화면 읽기 소스 (읽기 전용).

사용자가 본인 폰에서 직접 로그인한 빌리진아이 앱 화면을 사람이 보듯이 읽는다.
- 하는 일: 화면 계층 읽기(uiautomator dump), 목록 스크롤, 글 탭, 뒤로 가기, 첨부 열기(다운로드)
- 하지 않는 일: 통신 가로채기, 인증 우회, 로그인 자동화, 글쓰기/삭제/좋아요/댓글 등 쓰기 동작
- 앱이 아닌 화면(다른 앱)이 보이면 즉시 중단한다.
"""
from __future__ import annotations

import hashlib
import logging
import re
import time
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from .. import adb_probe
from ..models import AttachmentRef, Board, Comment, Post, PostRef
from .base import Source, SourceError

log = logging.getLogger("adb_ui")

KST = timezone(timedelta(hours=9))
PACKAGE = "com.mobile.apt.villizine"
BOARD_TITLES = {"notice": "아파트 소식", "community": "도란도란"}
_BOUNDS = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")


@dataclass
class Node:
    rid: str
    text: str
    bounds: tuple[int, int, int, int]
    package: str

    @property
    def center(self) -> tuple[int, int]:
        l, t, r, b = self.bounds
        return (l + r) // 2, (t + b) // 2


def parse_nodes(xml: str) -> list[Node]:
    """문서 순서대로 노드 목록."""
    try:
        root = ET.fromstring(xml[xml.index("<"):])
    except (ValueError, ET.ParseError) as e:
        raise SourceError(f"화면 XML 해석 실패: {e}") from e
    out = []
    for n in root.iter("node"):
        m = _BOUNDS.match(n.get("bounds", ""))
        if not m:
            continue
        rid = n.get("resource-id", "")
        out.append(Node(rid.split("id/")[-1], n.get("text", ""), tuple(int(x) for x in m.groups()), n.get("package", "")))
    return out


def parse_date(s: str) -> datetime | None:
    """'26년 12월 11일' / '26.12.11.오후 01:06' / '26.12.11 12:21' 형식."""
    s = (s or "").strip()
    m = re.match(r"(\d{2,4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일", s) or re.match(r"(\d{2,4})\.(\d{1,2})\.(\d{1,2})", s)
    if not m:
        return None
    y, mo, d = (int(x) for x in m.groups())
    y += 2000 if y < 100 else 0
    hh = mm = 0
    t = re.search(r"(오전|오후)?\s*(\d{1,2}):(\d{2})", s)
    if t:
        hh, mm = int(t.group(2)), int(t.group(3))
        if t.group(1) == "오후" and hh < 12:
            hh += 12
        if t.group(1) == "오전" and hh == 12:
            hh = 0
    try:
        return datetime(y, mo, d, hh, mm, tzinfo=KST)
    except ValueError:
        return None


def make_external_id(board: str, title: str, date_text: str) -> str:
    """앱이 글 ID 를 화면에 보여주지 않으므로 보이는 정보로 안정적인 ID 를 만든다."""
    raw = "\x1f".join([board, title.strip(), (date_text or "").strip()])
    return "ui-" + hashlib.sha1(raw.encode("utf-8")).hexdigest()[:16]


def parse_list(nodes: list[Node], top: int = 240, bottom: int = 2300) -> list[tuple[str, str]]:
    """목록 화면에서 (제목, 날짜 텍스트) 쌍. 제목과 날짜가 모두 보이는 항목만."""
    items: list[tuple[str, str]] = []
    cur: Node | None = None
    for n in nodes:
        if n.rid == "txtv_subject":
            cur = n if top <= n.bounds[1] and n.bounds[3] <= bottom and n.text else None
        elif n.rid == "txtv_date" and cur is not None:
            items.append((cur.text, n.text))
            cur = None
    return items


def parse_comments(nodes: list[Node]) -> list[Comment]:
    """상세 화면 노드에서 댓글 목록. 대댓글은 닉네임 x 좌표가 더 오른쪽에 있다."""
    out: list[Comment] = []
    nick: Node | None = None
    is_author = False
    date_text = ""
    for n in nodes:
        if n.rid == "reply_info":
            nick, is_author, date_text = None, False, ""
        elif n.rid == "txtv_usernickname" and n.bounds[0] < 600 and n.bounds[1] > 0:
            nick, is_author, date_text = n, False, ""
        elif n.rid == "txtv_writer":
            is_author = True
        elif n.rid == "txtv_reply_regdate":
            date_text = n.text
        elif n.rid == "txtv_reply_contents" and n.text.strip():
            out.append(Comment(content=n.text.strip(), author=nick.text if nick else None, written_at=parse_date(date_text),
                               is_reply=n.bounds[0] >= 200, is_author=is_author))
    return out


def parse_detail(nodes: list[Node], board: str) -> dict:
    by = {}
    files: list[tuple[str, str]] = []
    for n in nodes:
        by.setdefault(n.rid, n)
        if n.rid == "txtv_file_name":
            files.append((n.text, ""))
        elif n.rid == "txtv_file_size" and files:
            files[-1] = (files[-1][0], n.text.strip())
    return {
        "title": by["txtv_subject"].text if "txtv_subject" in by else "",
        "date_text": by["txtv_date"].text if "txtv_date" in by else "",
        "content": by["txtv_contents"].text if "txtv_contents" in by else "",
        "author": by["txtv_usernickname"].text if "txtv_usernickname" in by else None,
        "has_image": "imgv_contents1" in by,
        "files": files,
    }


class AdbUiSource(Source):
    name = "adb_ui"

    def __init__(self, serial: str | None = None, package: str = PACKAGE, data_dir: Path = Path("data"), delay: float = 1.2,
                 ocr: bool = False, ocr_max_pages: int = 12, resume_here: bool = False, resume_up: bool = False,
                 body_image_from: date | None = None):
        self.ocr = ocr
        self.body_image_from = body_image_from  # 이 작성일 이후 공지는 본문 이미지를 저장한다
        self.data_dir = Path(data_dir)
        self.resume_here = resume_here or resume_up
        self.resume_up = resume_up
        self.since: datetime | None = None
        self.ocr_max_pages = ocr_max_pages
        devs = [d for d in adb_probe.devices() if d["state"] == "device"]
        if not devs:
            raise SourceError("연결된 기기가 없습니다 (USB 디버깅 허용 후 adb devices 확인)")
        self.serial = serial or devs[0]["serial"]
        self.pkg = package
        self.delay = delay
        self.debug_dir = Path(data_dir) / "probe"
        self.w, self.h = 1080, 2340
        self._detail_open = False

    # ---- 저수준 동작 (읽기/탐색만) ----
    def _sh(self, *args: str) -> str:
        return adb_probe.adb(["shell", *args], self.serial)

    def _dump(self) -> list[Node]:
        for attempt in range(3):
            try:
                nodes = parse_nodes(adb_probe.screen_hierarchy(self.serial))
                break
            except SourceError:
                if attempt == 2:
                    raise
                time.sleep(1.5)
        pkgs = {n.package for n in nodes if n.package}
        if pkgs and self.pkg not in pkgs:
            raise SourceError(f"빌리진아이 화면이 아닙니다({', '.join(sorted(pkgs))}). 앱을 열어 둔 상태로 다시 실행하세요.")
        return nodes

    def _tap(self, x: int, y: int) -> None:
        self._sh("input", "tap", str(x), str(y))
        time.sleep(self.delay)

    def _back(self) -> None:
        self._sh("input", "keyevent", "4")
        time.sleep(self.delay)

    def _swipe(self, down: bool) -> None:
        """down=True 면 목록이 아래(오래된 글 쪽)로 이동."""
        y1, y2 = (1800, 800) if down else (800, 1800)
        self._sh("input", "swipe", str(self.w // 2), str(y1), str(self.w // 2), str(y2), "400")
        time.sleep(self.delay)

    @staticmethod
    def _is_detail(nodes: list[Node]) -> bool:
        return any(n.rid in ("txtv_contents", "recycler_detail") for n in nodes)

    def _title(self, nodes: list[Node]) -> str:
        return next((n.text for n in nodes if n.rid == "txtv_topheader_title"), "")

    def _ensure_list(self, board: Board) -> list[Node]:
        nodes = self._dump()
        for _ in range(3):
            if not self._is_detail(nodes):
                break
            self._back()
            nodes = self._dump()
        self._detail_open = False
        want = BOARD_TITLES[board]
        if want not in self._title(nodes):
            raise SourceError(f"'{want}' 목록 화면을 열어 둔 상태에서 실행하세요 (현재 화면: '{self._title(nodes) or '알 수 없음'}')")
        return nodes

    def _scroll_top(self) -> list[Node]:
        prev = None
        nodes = self._dump()
        for _ in range(60):
            sig = parse_list(nodes)
            if sig == prev:
                break
            prev = sig
            self._swipe(down=False)
            nodes = self._dump()
        return nodes

    # ---- Source 인터페이스 ----
    def list_posts(self, board: Board, limit: int) -> list[PostRef]:
        self._ensure_list(board)
        # resume_here: 맨 위로 가지 않고 지금 화면 위치부터 아래(오래된 글)로 읽는다.
        nodes = self._dump() if self.resume_here else self._scroll_top()
        refs: list[PostRef] = []
        seen: set[str] = set()
        stale = 0
        reached_since = False
        while len(refs) < limit and stale < 2 and not reached_since:
            added = 0
            for title, date_text in parse_list(nodes):
                eid = make_external_id(board, title, date_text)
                if eid in seen:
                    continue
                seen.add(eid)
                dt = parse_date(date_text)
                if self.since and dt and dt < self.since:
                    reached_since = True
                    continue
                refs.append(PostRef(external_id=eid, title=title, published_at=dt, url=date_text))
                added += 1
            stale = stale + 1 if not (added or reached_since) else 0
            if len(refs) >= limit or reached_since:
                break
            self._swipe(down=not self.resume_up)
            nodes = self._dump()
        log.info("[%s] 화면에서 목록 %d건 읽음", board, len(refs[:limit]))
        refs = refs[:limit]
        if self.resume_up:
            # 위로 읽은 글을 오래된 순으로 처리하면 다음 글이 항상 바로 위에 있다.
            return sorted(refs, key=lambda r: r.published_at or datetime.max)
        # 목록 끝에서 시작하므로 오래된 글부터 처리하면 다음 글이 바로 위에 있어 탐색이 짧다.
        return refs[::-1] if self.resume_here else refs

    def _find_and_open(self, board: Board, ref: PostRef) -> list[Node]:
        date_text = ref.url or ""
        want = make_external_id(board, ref.title, date_text)

        def try_open(nodes: list[Node]) -> bool:
            cur: Node | None = None
            for n in nodes:
                if n.rid == "txtv_subject":
                    cur = n if 240 <= n.bounds[1] and n.bounds[3] <= 2300 else None
                elif n.rid == "txtv_date" and cur is not None:
                    if make_external_id(board, cur.text, n.text) == want:
                        self._tap(*cur.center)
                        return True
                    cur = None
            return False

        nodes = self._ensure_list(board)
        if try_open(nodes):
            return self._dump()
        for down in (False, True):  # 현재 위치에서 위쪽 → 맨 위에서 아래쪽 순으로 탐색
            if down:
                nodes = self._scroll_top()
                if try_open(nodes):
                    return self._dump()
            prev = None
            for _ in range(80):
                sig = parse_list(nodes)
                if sig == prev:
                    break
                prev = sig
                self._swipe(down=down)
                nodes = self._dump()
                if try_open(nodes):
                    return self._dump()
        raise SourceError(f"목록에서 글을 찾지 못함: {ref.title}")

    def get_post(self, board: Board, ref: PostRef) -> Post:
        nodes = self._find_and_open(board, ref)
        if not self._is_detail(nodes):
            raise SourceError("상세 화면을 열지 못했습니다")
        self._detail_open = True
        d = parse_detail(nodes, board)
        if not d["title"]:
            raise SourceError("상세 화면에서 제목을 읽지 못했습니다")
        published = parse_date(d["date_text"]) or ref.published_at
        if published is None:
            raise SourceError("작성일을 읽지 못했습니다")
        content = d["content"]
        keep_images = bool(d["has_image"] and board == "notice" and self.body_image_from and published.date() >= self.body_image_from)
        want_ocr = bool(d["has_image"] and self.ocr and board == "notice")
        images: list[AttachmentRef] = []
        if want_ocr or keep_images:
            text, shots = self._scan_body(nodes, want_ocr, keep_images)
            if want_ocr:
                if text:
                    content = (content + "\n\n" if content else "") + "[이미지 글자(OCR)]\n" + text
                else:
                    log.warning("[%s] '%s' 이미지에서 글자를 읽지 못함", board, d["title"][:30])
            if keep_images:
                images = self._save_body_images(ref.external_id, shots)
                if not images:
                    log.warning("[%s] '%s' 본문 이미지를 저장하지 못함", board, d["title"][:30])
        elif d["has_image"]:
            log.info("[%s] '%s' 본문에 이미지가 포함됨(OCR 꺼짐)", board, d["title"][:30])
        atts = [AttachmentRef(file_name=name) for name, _size in d["files"]] + images
        comments = self._collect_comments(nodes) if board == "community" else []
        return Post(board=board, external_id=ref.external_id, title=d["title"], content=content, published_at=published,
                    author=d["author"], category="일반", url=None, attachments=atts, comments=comments)

    def _collect_comments(self, nodes: list[Node]) -> list[Comment]:
        """상세 화면을 끝까지 스크롤하며 댓글을 모은다(읽기 전용). 같은 댓글은 한 번만."""
        found: dict[tuple, Comment] = {}
        prev = None
        for _ in range(60):
            for c in parse_comments(nodes):
                found.setdefault((c.author, c.written_at, c.content), c)
            sig = [n.text for n in nodes if n.rid in ("txtv_reply_contents", "txtv_contents")] + [str(n.bounds) for n in nodes if n.rid == "ly_replylist_item"]
            if sig == prev:
                break
            prev = sig
            self._swipe(True)
            nodes = self._dump()
            if not self._is_detail(nodes):
                break
        return list(found.values())

    def _scan_body(self, nodes: list[Node], ocr: bool, keep_images: bool) -> tuple[str, list]:
        """상세 화면을 아래로 스크롤하며 본문 이미지 영역을 캡처해 OCR 하거나 이미지 조각으로 모은다 (읽기 전용)."""
        from io import BytesIO

        from PIL import Image

        from ..ocr import OcrUnavailable, ocr_image

        lines: list[str] = []
        shots: list = []
        seen: set[str] = set()
        prev = None
        for _ in range(self.ocr_max_pages):
            png = adb_probe.screencap(self.serial)
            digest = hashlib.md5(png).hexdigest()
            if digest == prev:
                break
            prev = digest
            im = Image.open(BytesIO(png))
            band: list[tuple[int, int, int, int]] = []
            for n in nodes:
                if not n.rid.startswith("imgv_contents"):
                    continue
                l, t, r, b = n.bounds
                t, b = max(t, 120), min(b, im.height - 120)
                if b - t < 60 or r - l < 100:
                    continue
                box = (max(l, 0), t, min(r, im.width), b)
                band.append(box)
                if not ocr:
                    continue
                try:
                    text = ocr_image(im.crop(box))
                except OcrUnavailable as e:
                    raise SourceError(f"OCR 사용 불가: {e}") from e
                for ln in (x.strip() for x in text.splitlines()):
                    key = re.sub(r"\s+", "", ln)
                    if len(key) >= 2 and key not in seen:
                        seen.add(key)
                        lines.append(ln)
            if keep_images and band:  # 같은 화면의 이미지 영역을 세로로 묶어 한 조각으로 보관
                shots.append(im.crop((min(x[0] for x in band), min(x[1] for x in band), max(x[2] for x in band), max(x[3] for x in band))).copy())
            self._swipe(True)
            nodes = self._dump()
            if not self._is_detail(nodes):
                break
        return "\n".join(lines), shots

    def _save_body_images(self, external_id: str, shots: list) -> list[AttachmentRef]:
        from ..imaging import save_chunks, stitch

        whole = stitch(shots)
        if whole is None:
            return []
        dest = self.data_dir / "body_images" / re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", external_id)
        paths = save_chunks(whole, dest)
        return [AttachmentRef(file_name=p.name, local_path=str(p), mime_type="image/jpeg", is_body_image=True) for p in paths]

    def fetch_attachment(self, att: AttachmentRef, dest_dir: Path) -> Path:
        """상세 화면의 첨부 항목을 눌러 앱이 내려받은 파일을 가져온다 (사용자 기기 저장소에서 읽기)."""
        if att.local_path:  # 본문 이미지처럼 이미 파일로 저장된 항목
            dest_dir.mkdir(parents=True, exist_ok=True)
            local = dest_dir / att.file_name
            if Path(att.local_path).resolve() != local.resolve():
                import shutil
                shutil.copyfile(att.local_path, local)
            return local
        nodes = self._dump()
        if not self._is_detail(nodes):
            raise SourceError("첨부 내려받기는 상세 화면에서만 가능합니다")
        target = next((n for n in nodes if n.rid == "txtv_file_name" and n.text == att.file_name), None)
        if target is None:
            raise SourceError(f"첨부 항목이 화면에 없음: {att.file_name}")
        before = self._list_downloads()
        self._tap(*target.center)
        found = None
        for _ in range(15):
            time.sleep(1)
            new = {p: s for p, s in self._list_downloads().items() if p not in before}
            cand = [p for p in new if Path(p).name.startswith(Path(att.file_name).stem[:10]) or Path(p).suffix == Path(att.file_name).suffix]
            if cand:
                found = cand[0]
                break
        if not found:
            adb_probe.screen_hierarchy(self.serial, self.debug_dir / "after_attachment_tap.xml")
            raise SourceError("첨부 파일이 기기 저장소에 생기지 않음 — data/probe/after_attachment_tap.xml 확인 필요")
        time.sleep(1)
        dest_dir.mkdir(parents=True, exist_ok=True)
        local = dest_dir / att.file_name
        out = adb_probe.adb(["pull", found, str(local)], self.serial)
        if not local.is_file():
            raise SourceError(f"adb pull 실패: {out[:200]}")
        self._return_to_detail()
        return local

    def _list_downloads(self) -> dict[str, str]:
        res: dict[str, str] = {}
        for base in ("/sdcard/Download", f"/sdcard/Android/data/{self.pkg}/files"):
            out = self._sh("ls", "-1", base)
            for name in out.splitlines():
                name = name.strip()
                if name and "No such file" not in name and "Permission denied" not in name:
                    res[f"{base}/{name}"] = name
        return res

    def _return_to_detail(self) -> None:
        for _ in range(3):
            nodes = self._dump_any()
            if nodes is not None and self._is_detail(nodes):
                return
            self._back()

    def _dump_any(self) -> list[Node] | None:
        try:
            return self._dump()
        except SourceError:
            return None

    def close(self) -> None:
        try:
            if self._detail_open:
                self._back()
        except Exception:  # noqa: BLE001
            pass
