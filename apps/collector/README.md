# 수집기 (apps/collector)

빌리진아이 **아파트 소식 / 도란도란** 게시글을 Supabase 로 수집하는 Python 프로그램. 이 PC(+ 본인 Android 폰)에서 실행한다.

## 원칙 (준수 사항)
- 본인 계정·본인 기기에서, 허용된 방식(공식/승인 API 또는 본인이 로그인한 앱 화면 읽기)만 사용한다.
- 인증 우회, 암호화·인증서 고정(pinning) 해제, 트래픽 가로채기(MITM), 비공개 API 역공학은 **하지 않는다**.
- 401/403/404 는 재시도·우회 없이 중단하고 기록한다. 요청 간 지연(기본 1초)을 둔다.
- 도란도란 작성자는 솔트 해시로만 저장한다. 첨부 저장은 아파트 소식만 지원한다.
- 이용약관(ToS)상 자동 수집이 허용되는지 **먼저 확인**한다. 불명확하면 관리사무소/운영사에 서면 문의 후 진행한다.

## 구조
```
collector/
  sources/      fixture(테스트) · http_api(설정 기반 API) · appium_source(대안, 앱 분석 후 구현)
  extractors/   pdf · docx · xlsx · hwp/hwpx · image(OCR, 선택) · text   → 형식별 분리, 실패/미지원은 상태만 기록
  sinks/        supabase(실서비스) · memory(테스트/--dry-run)
  pipeline.py   목록→중복판단→상세→저장→첨부(다운로드·추출) / 재시도 / 수집 이력
  adb_probe.py  ADB 로 앱 구조 점검(읽기 전용)
  cli.py        run · watch · extract · probe · history
```
중복 방지: ① `external_id`(앱 글 ID) 이미 있으면 건너뜀 ② 같은 내용 `content_hash`(제목+본문+작성일)가 있으면 건너뜀(DB 유니크 제약이 최종 방어선) ③ 첨부는 `sha256`으로 동일 파일 재처리 안 함.
수정된 글은 `--recheck N`(최근 N개 재확인) 시 갱신된다.

## 설치
```powershell
cd apps\collector
python -m venv .venv
.\.venv\Scripts\python -m pip install -e ".[dev]"     # OCR: ".[ocr]" + Tesseract(kor) 설치
copy .env.example .env                               # 값 채우기 (service_role 키는 이 파일에만)
```
DB: `supabase/migrations/20261211000008_collector.sql` 을 SQL Editor 에서 실행(필수).

## 사용
```powershell
.\.venv\Scripts\python -m pytest -q                                   # 테스트 (15개)
.\.venv\Scripts\python -m collector run --dry-run                      # fixtures/ 테스트 데이터, DB 미사용
.\.venv\Scripts\python -m collector run --source fixture               # 테스트 데이터를 실제 Supabase 에 저장([TEST] 접두)
.\.venv\Scripts\python -m collector extract 파일.hwp                   # 첨부 추출만 시험
.\.venv\Scripts\python -m collector run --source http_api --board notice --limit 5   # 실제 수집(단계별: 1건→5건→전체)
.\.venv\Scripts\python -m collector watch --source http_api --interval 60            # 주기 자동 수집
.\.venv\Scripts\python -m collector history                            # 수집 이력
```
무인 스케줄은 `run_scheduled.bat` + Windows 작업 스케줄러 권장(PC 가 켜져 있어야 함).

## 1단계: 앱 구조 기술 검증 (ADB, 읽기 전용)
1. 폰: 설정 → 개발자 옵션 → **USB 디버깅** 켜기, PC 연결 후 "허용". (`adb` 는 winget 으로 설치됨)
2. `python -m collector probe --keyword billy` (패키지명을 모르면 `--keyword` 에 앱 이름 일부; `adb shell pm list packages -3` 로도 확인)
   → 패키지/버전/권한/프레임워크 힌트(OkHttp, Flutter, React Native, Cordova 등).
3. 빌리진아이 앱에서 **아파트 소식 목록**을 열어 둔 채 `python -m collector probe --package <패키지> --screen`
   → WebView 인지 네이티브인지 판정 + `data/probe/screen.xml` 저장. 상세 글 화면에서도 반복.
4. 결과에 따른 접근 선택
   | 결과 | 접근 |
   |---|---|
   | 운영사가 공식/승인 API 를 제공 | `http_api` 소스 (`source_config.json` 작성, 토큰은 환경변수) |
   | API 없음 + 네이티브 화면 | Appium+UiAutomator2 (`ui_config.json` 셀렉터) — 본인이 로그인한 상태에서 읽기 전용 |
   | WebView | 화면 DOM 은 UIAutomator 로 일부만 보임 → 앱 내 "내보내기/알림 메일" 등 공식 기능 우선 검토 |
   | 약관상 자동 수집 금지 | 수집 중단. 관리사무소가 올리는 원본 공지(PDF 등)를 관리자 업로드 화면으로 직접 등록 |

## 단계별 실검증 순서
1. (완료) 테스트 데이터 + 15개 테스트 · `--dry-run`
2. `--source fixture` 로 Supabase 에 저장 → 프론트 확인 → `[TEST]` 데이터 삭제
3. 실제 소스 연결: 목록만(`--limit 1`) → 상세 1건 → 첨부 1건 → 5건 → 전체
4. `watch`/스케줄러 등록, `history` 로 모니터링

## 한계
- HWP 는 5.x 본문 파서(암호·배포용 문서는 `unsupported`로 기록). 구형 `.doc/.xls/.ppt`, `.dwg`, `.zip` 은 `unsupported` 로 원본만 보존.
- 이미지 OCR 은 Tesseract 설치 시에만 동작.
- 실제 앱(빌리진아이) 연동 코드는 앱 구조 분석 결과가 나온 뒤에 작성한다.
