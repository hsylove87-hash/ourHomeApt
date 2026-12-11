from collector.sources.adb_ui_source import make_external_id, parse_date, parse_detail, parse_list, parse_nodes

PKG = "com.mobile.apt.villizine"


def _n(rid, text, b, cls="android.widget.TextView"):
    t = text.replace("&", "&amp;").replace("\n", "&#10;")
    return f'<node class="{cls}" package="{PKG}" resource-id="{PKG}:id/{rid}" text="{t}" bounds="{b}"/>'


def _xml(*nodes):
    return '<?xml version="1.0"?><hierarchy>' + "".join(nodes) + "</hierarchy>"


def test_parse_date_formats():
    assert parse_date("26년 12월 11일").date().isoformat() == "2026-12-11"
    d = parse_date("26.12.11.오후 01:06")
    assert (d.hour, d.minute) == (13, 6)
    assert parse_date("26.12.11 12:21").hour == 12
    assert parse_date("26.12.11.오전 12:05").hour == 0
    assert parse_date("어제") is None


def test_parse_list_skips_partially_visible_items():
    xml = _xml(
        _n("txtv_subject", "[TEST] 정기 소독 안내", "[265,435][727,494]"), _n("txtv_date", "26년 12월 11일", "[265,1127][482,1174]"),
        _n("txtv_subject", "[TEST] 잘린 항목", "[265,2247][501,2340]"), _n("txtv_date", "26년 12월 8일", "[265,2380][463,2400]"),
    )
    assert parse_list(parse_nodes(xml)) == [("[TEST] 정기 소독 안내", "26년 12월 11일")]


def test_parse_detail_notice_with_attachment_and_community_author():
    xml = _xml(
        _n("txtv_subject", "[TEST] 공고", "[28,282][1052,345]"), _n("txtv_date", "26.12.11.오후 01:06", "[152,412][474,464]"),
        _n("txtv_contents", "첫 줄\n둘째 줄", "[56,562][1024,621]"),
        _n("txtv_file_name", "회의록.pdf", "[118,2192][877,2244]"), _n("txtv_file_size", "1.6 MB ", "[118,2244][877,2282]"),
        _n("txtv_usernickname", "테스트닉", "[112,412][561,467]"),
    )
    d = parse_detail(parse_nodes(xml), "notice")
    assert d["content"] == "첫 줄\n둘째 줄" and d["files"] == [("회의록.pdf", "1.6 MB")] and d["author"] == "테스트닉"


def test_external_id_is_stable():
    assert make_external_id("notice", "제목 ", "26년 12월 11일") == make_external_id("notice", "제목", "26년 12월 11일")
    assert make_external_id("notice", "제목", "26년 12월 11일") != make_external_id("community", "제목", "26년 12월 11일")
