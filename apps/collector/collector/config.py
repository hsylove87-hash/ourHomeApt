"""환경변수 기반 설정. 비밀값은 .env 에만 두고 Git 에 올리지 않는다."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def load_dotenv(path: Path) -> None:
    if not path.is_file():
        return
    raw = path.read_bytes()
    lines = []
    for b in raw.splitlines():  # 줄 단위로 판별: UTF-8/CP949 가 섞인 파일도 처리
        try:
            lines.append(b.decode("utf-8-sig"))
        except UnicodeDecodeError:
            lines.append(b.decode("cp949", errors="replace"))
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


@dataclass(frozen=True)
class Settings:
    supabase_url: str = ""
    supabase_service_key: str = ""
    bucket: str = "notice-attachments"
    author_salt: str = ""
    data_dir: Path = Path("data")
    max_retries: int = 3
    retry_base_seconds: float = 1.0
    max_attachment_mb: int = 20
    collect_attachments: bool = True
    request_delay_seconds: float = 1.0  # 서버 부담을 줄이기 위한 요청 간 지연

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv(Path(".env"))
        return cls(
            supabase_url=os.getenv("SUPABASE_URL", "").rstrip("/"),
            supabase_service_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", ""),
            bucket=os.getenv("SUPABASE_STORAGE_BUCKET", "notice-attachments"),
            author_salt=os.getenv("AUTHOR_HASH_SALT", ""),
            data_dir=Path(os.getenv("COLLECTOR_DATA_DIR", "data")),
            max_retries=int(os.getenv("COLLECTOR_MAX_RETRIES", "3")),
            retry_base_seconds=float(os.getenv("COLLECTOR_RETRY_BASE_SECONDS", "1")),
            max_attachment_mb=int(os.getenv("MAX_UPLOAD_MB", "20")),
            collect_attachments=os.getenv("COLLECT_ATTACHMENTS", "0") == "1",
            request_delay_seconds=float(os.getenv("COLLECTOR_REQUEST_DELAY", "1")),
        )
