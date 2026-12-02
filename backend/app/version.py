import os
from pathlib import Path
import subprocess

_FALLBACK_VERSION = "1.1.0"


def read_app_version() -> str:
    env_ver = os.getenv("APP_VERSION", "").strip()
    if env_ver:
        return env_ver

    candidates = [
        Path(__file__).resolve().parents[2] / "VERSION",  # repo root: <root>/VERSION
        Path("/app/VERSION"),  # Docker container path
    ]
    for path in candidates:
        if path.is_file():
            text = path.read_text(encoding="utf-8").strip()
            if text:
                return text
    return _FALLBACK_VERSION


def read_git_commit() -> str:
    for env_key in ("RENDER_GIT_COMMIT", "GIT_COMMIT"):
        val = os.getenv(env_key, "").strip()
        if val:
            return val[:7]
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=str(Path(__file__).resolve().parents[2]),
            stderr=subprocess.DEVNULL,
            timeout=2,
            text=True,
        ).strip()
        if out:
            return out
    except Exception:
        pass
    return "local"


def get_version_info(ocr_dpi: int, ocr_chunk_size: int) -> dict[str, object]:
    return {
        "name": "AutosOCR",
        "version": read_app_version(),
        "commit": read_git_commit(),
        "environment": "render" if os.getenv("RENDER") else os.getenv("APP_ENV", "local"),
        "ocr_dpi": ocr_dpi,
        "ocr_chunk_size": ocr_chunk_size,
    }
