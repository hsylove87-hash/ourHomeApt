"""국토교통부 아파트 실거래가 수집 (공공데이터포털 OpenAPI, 무료).

- 매매: 아파트 매매 실거래가 상세 / 전월세: 아파트 전월세 실거래가 / 분양권전매: 아파트 분양권전매 실거래가
- 대상 단지 필터: 법정동코드(시군구 5자리) + 단지명 키워드(+ 선택: 법정동명, 지번)
- 해제(취소)된 거래는 저장하지 않으며, 월 단위로 '삭제 후 재삽입'해 이후 해제 건도 반영한다.
- 수집한 값만 저장한다 (보간/추정 없음). 가격 단위는 만원.
"""
from __future__ import annotations

import logging
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import date

import httpx

from .config import Settings
from .retry import PermanentError, with_retry

log = logging.getLogger("collector.molit")

SALE_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev"
RENT_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent"
PRESALE_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade"
SOURCE = "molit"
PAGE_SIZE = 1000


@dataclass(frozen=True)
class MolitConfig:
    api_key: str = ""
    lawd_cd: str = "41210"
    apt_keywords: tuple[str, ...] = ("광명자이더샵포레나",)
    legal_dong: str = ""  # 비우면 법정동 필터 없음
    jibun: str = ""       # 비우면 지번 필터 없음
    sale_url: str = SALE_URL
    rent_url: str = RENT_URL
    presale_url: str = PRESALE_URL

    @classmethod
    def from_env(cls) -> "MolitConfig":
        import os
        g = os.getenv
        kws = tuple(k.strip() for k in g("MOLIT_APT_KEYWORDS", "광명자이더샵포레나").split(",") if k.strip())
        return cls(
            api_key=g("MOLIT_API_KEY", ""), lawd_cd=g("MOLIT_LAWD_CD", "41210"), apt_keywords=kws,
            legal_dong=g("MOLIT_LEGAL_DONG", "").strip(), jibun=g("MOLIT_JIBUN", "").strip(),
            sale_url=g("MOLIT_SALE_URL", SALE_URL), rent_url=g("MOLIT_RENT_URL", RENT_URL), presale_url=g("MOLIT_PRESALE_URL", PRESALE_URL),
        )


def _nospace(s: str) -> str:
    return re.sub(r"\s+", "", s or "")


def matches_target(item: dict, cfg: MolitConfig) -> bool:
    name = _nospace(item.get("aptNm", ""))
    if not any(_nospace(k) in name for k in cfg.apt_keywords):
        return False
    if cfg.legal_dong and _nospace(item.get("umdNm", "")) != _nospace(cfg.legal_dong):
        return False
    if cfg.jibun and _nospace(item.get("jibun", "")) != _nospace(cfg.jibun):
        return False
    return True


def _int(v: str | None) -> int | None:
    v = re.sub(r"[,\s]", "", v or "")
    return int(v) if v.isdigit() else None


def _contract_date(item: dict) -> date | None:
    y, m, d = _int(item.get("dealYear")), _int(item.get("dealMonth")), _int(item.get("dealDay"))
    try:
        return date(y, m, d) if y and m and d else None
    except ValueError:
        return None


def to_row(item: dict, kind: str) -> dict | None:
    """kind: 'sale' | 'presale'(분양권전매) | 'rent' → real_estate_transactions 행. 해제/비정상 건은 None."""
    cdate = _contract_date(item)
    area = re.sub(r"[,\s]", "", item.get("excluUseAr", ""))
    try:
        area_v = round(float(area), 2)
    except ValueError:
        return None
    if cdate is None or area_v <= 0:
        return None
    base = {
        "exclusive_area": area_v, "area_type": str(round(area_v)),
        "contract_date": cdate.isoformat(), "floor": _int(item.get("floor")), "source": SOURCE,
        "apt_name": (item.get("aptNm") or "").strip(), "legal_dong": (item.get("umdNm") or "").strip(),
        "jibun": (item.get("jibun") or "").strip(), "build_year": _int(item.get("buildYear")),
        "price": None, "deposit": None, "monthly_rent": None,
    }
    if kind in ("sale", "presale"):
        if (item.get("cdealType") or "").strip() or (item.get("cdealDay") or "").strip():
            return None  # 해제된 거래
        price = _int(item.get("dealAmount"))
        if not price:
            return None
        return {**base, "transaction_type": kind, "price": price}
    deposit, rent = _int(item.get("deposit")), _int(item.get("monthlyRent"))
    if deposit is None or rent is None:
        return None
    if rent == 0:
        return {**base, "transaction_type": "jeonse", "deposit": deposit}
    return {**base, "transaction_type": "monthly", "deposit": deposit, "monthly_rent": rent}


def parse_items(xml_text: str) -> tuple[list[dict], int]:
    """(items, totalCount). 오류 응답이면 PermanentError."""
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as e:
        raise PermanentError(f"MOLIT 응답을 해석하지 못했습니다: {xml_text[:200]}") from e
    code = (root.findtext(".//resultCode") or "").strip()
    if root.tag == "OpenAPI_ServiceResponse" or (code and code not in ("00", "000")):
        msg = root.findtext(".//resultMsg") or root.findtext(".//returnAuthMsg") or xml_text[:200]
        raise PermanentError(f"MOLIT API 오류({code or root.findtext('.//returnReasonCode')}): {msg}")
    items = [{c.tag: (c.text or "").strip() for c in it} for it in root.iter("item")]
    return items, _int(root.findtext(".//totalCount")) or len(items)


@dataclass
class MolitStats:
    months: int = 0
    api_calls: int = 0
    fetched: int = 0
    matched: int = 0
    saved: int = 0
    errors: list[str] = field(default_factory=list)


class SupabaseTradeSink:
    """월 단위 교체: 해당 월 molit 거래를 지우고 새로 넣는다 (이후 해제된 거래 반영)."""

    def __init__(self, sb):
        self.sb = sb

    def replace_month(self, ymd: str, rows: list[dict]) -> int:
        y, m = int(ymd[:4]), int(ymd[4:])
        start = date(y, m, 1)
        end = date(y + (m == 12), m % 12 + 1, 1)
        for types in ("sale,jeonse,monthly", "presale"):
            part = [r for r in rows if r["transaction_type"] in types.split(",")]
            self._replace(start, end, types, part)
        return sum(1 for _ in self._dedup(rows))

    def _dedup(self, rows: list[dict]):
        seen = set()
        for r in rows:  # 유니크 인덱스 키와 동일한 항목 중복 제거
            k = tuple(r.get(c) for c in ("transaction_type", "area_type", "exclusive_area", "floor",
                                         "contract_date", "price", "deposit", "monthly_rent"))
            if k not in seen:
                seen.add(k)
                yield r

    def _replace(self, start: date, end: date, types: str, rows: list[dict]) -> None:
        self.sb._rest("DELETE", "real_estate_transactions", params={
            "source": f"eq.{SOURCE}", "transaction_type": f"in.({types})",
            "and": f"(contract_date.gte.{start},contract_date.lt.{end})"})
        uniq = list(self._dedup(rows))
        if uniq:
            keys = set().union(*(r.keys() for r in uniq))
            self.sb._rest("POST", "real_estate_transactions", json=[{k: r.get(k) for k in keys} for r in uniq])

class MolitCollector:
    def __init__(self, settings: Settings, cfg: MolitConfig, *, http: httpx.Client | None = None, sink=None):
        if not cfg.api_key:
            raise PermanentError("MOLIT_API_KEY 가 설정되지 않았습니다 (.env 확인)")
        self.s, self.cfg = settings, cfg
        self.http = http or httpx.Client(timeout=30)
        self.sink = sink  # None 이면 dry-run

    def _fetch(self, url: str, ymd: str, stats: MolitStats) -> list[dict]:
        out: list[dict] = []
        page = 1
        while True:
            params = {"serviceKey": self.cfg.api_key, "LAWD_CD": self.cfg.lawd_cd, "DEAL_YMD": ymd,
                      "pageNo": page, "numOfRows": PAGE_SIZE}

            def call():
                r = self.http.get(url, params=params)
                stats.api_calls += 1
                if r.status_code in (401, 403):
                    raise PermanentError(f"MOLIT 인증 실패 ({r.status_code}). 키/활용신청 상태를 확인하세요")
                r.raise_for_status()
                return r.text

            items, total = parse_items(with_retry(call, what=f"MOLIT {ymd} p{page}", retries=self.s.max_retries,
                                                  base=self.s.retry_base_seconds))
            out += items
            if page * PAGE_SIZE >= total or not items:
                return out
            page += 1

    def collect_month(self, ymd: str, stats: MolitStats) -> list[dict]:
        rows: list[dict] = []
        for kind, url in (("sale", self.cfg.sale_url), ("rent", self.cfg.rent_url), ("presale", self.cfg.presale_url)):
            items = self._fetch(url, ymd, stats)
            stats.fetched += len(items)
            for it in items:
                if matches_target(it, self.cfg):
                    stats.matched += 1
                    row = to_row(it, kind)
                    if row:
                        rows.append(row)
        return rows

    def run(self, months: int, *, today: date | None = None) -> MolitStats:
        today = today or date.today()
        stats = MolitStats()
        y, m = today.year, today.month
        for _ in range(months):
            ymd = f"{y}{m:02d}"
            try:
                rows = self.collect_month(ymd, stats)
            except PermanentError as e:
                stats.errors.append(f"{ymd}: {e}")
                log.error("%s 수집 실패: %s", ymd, e)
                if "인증" in str(e) or "SERVICE" in str(e).upper():
                    break
            else:
                stats.months += 1
                log.info("%s: 대상 단지 거래 %d건", ymd, len(rows))
                if self.sink is not None:
                    stats.saved += self.sink.replace_month(ymd, rows)
                else:
                    stats.saved += len(rows)
            m -= 1
            if m == 0:
                y, m = y - 1, 12
        return stats
