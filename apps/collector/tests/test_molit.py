from datetime import date

import httpx

from collector.config import Settings
from collector.molit import MolitCollector, MolitConfig, matches_target, parse_items, to_row

XML = """<?xml version="1.0" encoding="UTF-8"?><response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header>
<body><items>
<item><aptNm>광명자이더샵포레나</aptNm><umdNm>광명동</umdNm><jibun>1</jibun><excluUseAr>84.97</excluUseAr><dealAmount>120,000</dealAmount><dealYear>2026</dealYear><dealMonth>11</dealMonth><dealDay>5</dealDay><floor>12</floor><cdealType></cdealType></item>
<item><aptNm>광명자이더샵포레나</aptNm><umdNm>광명동</umdNm><excluUseAr>59.9</excluUseAr><dealAmount>90,000</dealAmount><dealYear>2026</dealYear><dealMonth>11</dealMonth><dealDay>7</dealDay><floor>3</floor><cdealType>O</cdealType></item>
<item><aptNm>다른아파트</aptNm><umdNm>광명동</umdNm><excluUseAr>84.9</excluUseAr><dealAmount>80,000</dealAmount><dealYear>2026</dealYear><dealMonth>11</dealMonth><dealDay>7</dealDay><floor>3</floor></item>
</items><totalCount>3</totalCount></body></response>"""

RENT = """<response><header><resultCode>000</resultCode></header><body><items>
<item><aptNm>광명 자이더샵포레나</aptNm><umdNm>광명동</umdNm><excluUseAr>84.97</excluUseAr><deposit>60,000</deposit><monthlyRent>0</monthlyRent><dealYear>2026</dealYear><dealMonth>11</dealMonth><dealDay>9</dealDay><floor>5</floor></item>
<item><aptNm>광명자이더샵포레나</aptNm><umdNm>광명동</umdNm><excluUseAr>59.9</excluUseAr><deposit>10,000</deposit><monthlyRent>120</monthlyRent><dealYear>2026</dealYear><dealMonth>11</dealMonth><dealDay>10</dealDay><floor>7</floor></item>
</items><totalCount>2</totalCount></body></response>"""

CFG = MolitConfig(api_key="k")


def test_parse_and_filter():
    items, total = parse_items(XML)
    assert total == 3 and len(items) == 3
    assert [matches_target(i, CFG) for i in items] == [True, True, False]
    sale = to_row(items[0], "sale")
    assert sale["price"] == 120000 and sale["area_type"] == "85" and sale["contract_date"] == "2026-11-05"
    assert to_row(items[1], "sale") is None  # 해제 거래


def test_rent_types_and_dong_filter():
    items, _ = parse_items(RENT)
    assert to_row(items[0], "rent")["transaction_type"] == "jeonse"
    r = to_row(items[1], "rent")
    assert r["transaction_type"] == "monthly" and r["deposit"] == 10000 and r["monthly_rent"] == 120
    assert matches_target(items[0], CFG)  # 공백 차이 허용
    assert not matches_target(items[0], MolitConfig(api_key="k", legal_dong="철산동"))


def test_run_collects_only_target_and_no_interpolation():
    def handler(req: httpx.Request):
        return httpx.Response(200, text=XML if "AptTrade" in req.url.path else "<response><body><items></items><totalCount>0</totalCount></body></response>" if "Silv" in req.url.path else RENT)

    saved = {}

    class Sink:
        def replace_month(self, ymd, rows):
            saved[ymd] = rows
            return len(rows)

    c = MolitCollector(Settings.from_env(), CFG, http=httpx.Client(transport=httpx.MockTransport(handler)), sink=Sink())
    st = c.run(2, today=date(2026, 12, 15))
    assert sorted(saved) == ["202611", "202612"] and st.months == 2
    assert len(saved["202612"]) == 3  # 매매1(해제·타단지 제외) + 전세1 + 월세1
