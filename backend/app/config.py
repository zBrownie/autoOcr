from dataclasses import dataclass, field
import os
from pathlib import Path


def _parse_csv(raw: str) -> list[str]:
    return [item.strip() for item in raw.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    data_dir: Path = field(default_factory=lambda: Path(os.getenv("DATA_DIR", "./data")).resolve())
    max_upload_mb: int = field(default_factory=lambda: int(os.getenv("MAX_UPLOAD_MB", "100")))
    min_free_disk_mb: int = field(default_factory=lambda: int(os.getenv("MIN_FREE_DISK_MB", "500")))
    max_ocr_queue: int = field(default_factory=lambda: int(os.getenv("MAX_OCR_QUEUE", "5")))
    max_ocr_jobs_per_session: int = field(
        default_factory=lambda: int(os.getenv("MAX_OCR_JOBS_PER_SESSION", "2"))
    )
    max_concurrent_ocr_jobs: int = field(
        default_factory=lambda: int(os.getenv("MAX_CONCURRENT_OCR_JOBS", "1"))
    )
    trusted_proxies: list[str] = field(
        default_factory=lambda: _parse_csv(os.getenv("TRUSTED_PROXIES", ""))
    )
    session_ttl_hours: int = field(default_factory=lambda: int(os.getenv("SESSION_TTL_HOURS", "24")))
    cleanup_interval_seconds: int = field(
        default_factory=lambda: int(os.getenv("CLEANUP_INTERVAL_SECONDS", "900"))
    )
    ocr_engine: str = field(default_factory=lambda: os.getenv("OCR_ENGINE", "tesseract"))
    ocr_language: str = field(default_factory=lambda: os.getenv("OCR_LANGUAGE", "por"))
    ocr_dpi: int = field(default_factory=lambda: int(os.getenv("OCR_DPI", "150")))
    ocr_chunk_size: int = field(default_factory=lambda: int(os.getenv("OCR_CHUNK_SIZE", "50")))
    cors_origins: list[str] = field(
        default_factory=lambda: _parse_csv(os.getenv("CORS_ORIGINS", ""))
    )
    rate_limit_sessions_per_hour: int = field(
        default_factory=lambda: int(os.getenv("RATE_LIMIT_SESSIONS_PER_HOUR", "30"))
    )
    rate_limit_uploads_per_hour: int = field(
        default_factory=lambda: int(os.getenv("RATE_LIMIT_UPLOADS_PER_HOUR", "20"))
    )
    static_dir: Path | None = field(
        default_factory=lambda: Path(os.getenv("STATIC_DIR")).resolve()
        if os.getenv("STATIC_DIR")
        else None
    )

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024
