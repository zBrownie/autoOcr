"""1-click desktop launcher for AutosOCR on Windows (and macOS/Linux)."""

from __future__ import annotations

import os
from pathlib import Path
import shutil
import socket
import sys
import threading
import time
import urllib.request
import webbrowser


def _base_dir() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)  # type: ignore[attr-defined]
    return Path(__file__).resolve().parents[1]


def _configure_paths() -> tuple[Path, Path]:
    base = _base_dir()
    backend_dir = base / "backend"
    if backend_dir.exists() and str(backend_dir) not in sys.path:
        sys.path.insert(0, str(backend_dir))

    # Locate bundled static frontend
    static_candidates = [
        base / "static",
        base / "frontend" / "dist",
    ]
    static_dir = next((p for p in static_candidates if (p / "index.html").is_file()), base / "static")

    # Store user data in %LOCALAPPDATA%\AutosOCR\data
    local_app_data = os.getenv("LOCALAPPDATA") or str(Path.home())
    data_dir = Path(local_app_data) / "AutosOCR" / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    os.environ["STATIC_DIR"] = str(static_dir)
    os.environ["DATA_DIR"] = str(data_dir)
    os.environ.setdefault("APP_ENV", "desktop")
    os.environ.setdefault("OCR_DPI", "150")
    os.environ.setdefault("OCR_CHUNK_SIZE", "50")

    # Auto-detect bundled or installed Tesseract on Windows
    exe_dir = Path(sys.executable).resolve().parent if getattr(sys, "frozen", False) else base
    tesseract_candidates = [
        exe_dir / "tesseract" / "tesseract.exe",
        base / "tesseract" / "tesseract.exe",
        Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe"),
        Path(r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"),
    ]
    for cand in tesseract_candidates:
        if cand.is_file():
            import pytesseract

            pytesseract.pytesseract.tesseract_cmd = str(cand)
            tessdata = cand.parent / "tessdata"
            if tessdata.is_dir():
                os.environ.setdefault("TESSDATA_PREFIX", str(tessdata))
            break
    else:
        if shutil.which("tesseract") is None:
            print(
                "[Aviso] Tesseract OCR não encontrado. Instale o Tesseract ou coloque a pasta "
                "'tesseract/' ao lado do AutosOCR.exe para habilitar OCR em páginas escaneadas."
            )

    return static_dir, data_dir


def _find_free_port(preferred: int = 8000) -> int:
    for port in range(preferred, preferred + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    return preferred


def _open_browser_when_ready(url: str) -> None:
    health_url = f"{url}/api/health"
    for _ in range(60):
        try:
            with urllib.request.urlopen(health_url, timeout=1) as resp:
                if resp.status == 200:
                    webbrowser.open(url)
                    return
        except Exception:
            time.sleep(0.25)


def main() -> None:
    _configure_paths()
    forced_port = os.getenv("AUTOS_OCR_PORT", "").strip()
    port = int(forced_port) if forced_port.isdigit() else _find_free_port(8000)
    url = f"http://127.0.0.1:{port}"
    no_browser = os.getenv("AUTOS_OCR_NO_BROWSER", "").strip() == "1"

    print("=" * 56)
    print(f"  AutosOCR iniciado em {url}")
    print("  Seus processos ficam salvos apenas neste computador.")
    print("  Mantenha esta janela aberta enquanto estiver usando.")
    print("  Feche esta janela para encerrar o AutosOCR.")
    print("=" * 56)

    if not no_browser:
        threading.Thread(target=_open_browser_when_ready, args=(url,), daemon=True).start()

    import uvicorn
    from app.main import create_app

    uvicorn.run(create_app(), host="127.0.0.1", port=port, log_level="warning")


if __name__ == "__main__":
    main()
