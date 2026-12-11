"""ADB 기반 앱 구조 점검 (읽기 전용).

하는 일: 기기 연결/패키지 정보/권한/네이티브 라이브러리/WebView 사용 여부/현재 화면 계층(uiautomator dump) 확인.
하지 않는 일: 트래픽 가로채기(MITM), 인증서 고정 우회, 앱 변조·디컴파일 재배포, 인증 우회, 다른 사용자의 데이터 접근.
"""
from __future__ import annotations

import re
import shutil
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

WEBVIEW_CLASSES = ("android.webkit.WebView", "org.chromium.", "com.tencent.smtt", "org.mozilla.geckoview")
NET_LIB_HINTS = {"okhttp": "OkHttp", "retrofit": "Retrofit", "cronet": "Cronet", "flutter": "Flutter", "react": "React Native",
                 "reactnative": "React Native", "xamarin": "Xamarin", "ionic": "Ionic/Cordova", "cordova": "Ionic/Cordova", "capacitor": "Capacitor"}


def adb_path() -> str | None:
    p = shutil.which("adb")
    if p:
        return p
    for c in (Path.home() / "AppData/Local/Microsoft/WinGet/Links/adb.exe", Path.home() / "AppData/Local/Android/Sdk/platform-tools/adb.exe"):
        if c.is_file():
            return str(c)
    pkgs = Path.home() / "AppData/Local/Microsoft/WinGet/Packages"
    for c in pkgs.glob("Google.PlatformTools*/platform-tools/adb.exe") if pkgs.is_dir() else []:
        return str(c)
    return None


def screencap(serial: str | None = None) -> bytes:
    """현재 화면 PNG (읽기 전용)."""
    exe = adb_path()
    if not exe:
        raise RuntimeError("adb 를 찾을 수 없습니다 (winget install Google.PlatformTools)")
    cmd = [exe] + (["-s", serial] if serial else []) + ["exec-out", "screencap", "-p"]
    r = subprocess.run(cmd, capture_output=True, timeout=60)
    if r.returncode or not r.stdout.startswith(b"\x89PNG"):
        raise RuntimeError("화면 캡처 실패")
    return r.stdout


def adb(args: list[str], serial: str | None = None, timeout: int = 60) -> str:
    exe = adb_path()
    if not exe:
        raise RuntimeError("adb 를 찾을 수 없습니다 (winget install Google.PlatformTools)")
    cmd = [exe] + (["-s", serial] if serial else []) + args
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    return (r.stdout or "") + (r.stderr if r.returncode else "")


def devices() -> list[dict]:
    out = adb(["devices", "-l"])
    res = []
    for line in out.splitlines()[1:]:
        parts = line.split()
        if len(parts) >= 2:
            res.append({"serial": parts[0], "state": parts[1], "info": " ".join(parts[2:])})
    return res


def find_packages(serial: str | None, keyword: str) -> list[str]:
    out = adb(["shell", "pm", "list", "packages", "-3"], serial)
    return [l.split(":", 1)[1].strip() for l in out.splitlines() if l.startswith("package:") and keyword.lower() in l.lower()]


def package_summary(serial: str | None, pkg: str) -> dict:
    dump = adb(["shell", "dumpsys", "package", pkg], serial, timeout=90)
    perms = sorted(set(re.findall(r"android\.permission\.[A-Z_]+", dump)))
    ver = re.search(r"versionName=(\S+)", dump)
    paths = re.findall(r"codePath=(\S+)", dump)
    apk_listing = adb(["shell", "pm", "path", pkg], serial)
    libs = adb(["shell", "ls", "-R", paths[0]], serial) if paths else ""
    hints = sorted({v for k, v in NET_LIB_HINTS.items() if k in (libs + dump).lower()})
    return {"package": pkg, "version": ver.group(1) if ver else None, "permissions": perms, "apk_paths": apk_listing.split(), "framework_hints": hints,
            "uses_cleartext": "usesCleartextTraffic=true" in dump.replace(" ", "")}


def screen_hierarchy(serial: str | None, save_to: Path | None = None) -> str:
    """현재 화면의 UI 계층(XML). 사용자가 앱에서 원하는 화면을 열어 둔 상태에서 실행."""
    adb(["shell", "uiautomator", "dump", "/sdcard/_ui.xml"], serial)
    xml = adb(["exec-out", "cat", "/sdcard/_ui.xml"], serial)
    adb(["shell", "rm", "/sdcard/_ui.xml"], serial)
    if save_to:
        save_to.parent.mkdir(parents=True, exist_ok=True)
        save_to.write_text(xml, encoding="utf-8")
    return xml


def analyze_hierarchy(xml: str) -> dict:
    """WebView 여부 / 네이티브 위젯 비율 / 리스트·텍스트 요소 요약."""
    start = xml.find("<?xml")
    root = ET.fromstring(xml[start:] if start >= 0 else xml)
    classes: dict[str, int] = {}
    texts = 0
    for n in root.iter("node"):
        c = n.get("class", "")
        classes[c] = classes.get(c, 0) + 1
        if n.get("text") or n.get("content-desc"):
            texts += 1
    webviews = {c: k for c, k in classes.items() if any(c.startswith(w) for w in WEBVIEW_CLASSES)}
    native = {c: k for c, k in classes.items() if c.startswith(("android.widget.", "androidx.", "android.view.ViewGroup")) and c not in webviews}
    return {"webview_nodes": webviews, "native_widget_nodes": sum(native.values()), "nodes_with_text": texts, "total_nodes": sum(classes.values()),
            "verdict": ("WebView 포함(내용은 웹 DOM 이라 UIAutomator 에서 일부만 보일 수 있음)" if webviews else "네이티브 화면(UIAutomator 로 요소 읽기 가능)"),
            "top_classes": sorted(classes.items(), key=lambda kv: -kv[1])[:8]}


def has_webview_activity(serial: str | None, pkg: str) -> bool:
    out = adb(["shell", "dumpsys", "activity", "top"], serial, timeout=60)
    return pkg in out and any(w in out for w in WEBVIEW_CLASSES)
