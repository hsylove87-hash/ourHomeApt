@echo off
rem Windows 작업 스케줄러 등록 예 (60분마다 신규 글 수집, 로그는 data\logs\collector.log)
rem   schtasks /Create /SC MINUTE /MO 60 /TN "OurAptCollector" /TR "\"%~f0\"" 
cd /d %~dp0
.venv\Scripts\python -m collector run --source http_api --board all --recheck 5 >> data\logs\scheduler.out 2>&1
