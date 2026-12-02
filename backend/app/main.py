import asyncio
from contextlib import asynccontextmanager
import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api.routes import build_v1_router
from app.config import Settings
from app.container import build_container
from app.ports.ocr import OcrEngine
from app.version import get_version_info, read_app_version


def create_app(
    settings: Settings | None = None,
    ocr_engine: OcrEngine | None = None,
) -> FastAPI:
    container = build_container(settings=settings, ocr_engine=ocr_engine)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        container.repo.mark_interrupted_jobs()
        container.cleanup.run_once()

        stop_event = asyncio.Event()

        async def _cleanup_loop() -> None:
            while not stop_event.is_set():
                try:
                    await asyncio.wait_for(
                        stop_event.wait(),
                        timeout=container.settings.cleanup_interval_seconds,
                    )
                except asyncio.TimeoutError:
                    container.cleanup.run_once()

        cleanup_task = asyncio.create_task(_cleanup_loop())
        try:
            yield
        finally:
            stop_event.set()
            cleanup_task.cancel()
            try:
                await cleanup_task
            except asyncio.CancelledError:
                pass
            container.queue.shutdown()

    app = FastAPI(
        title="AutosOCR API",
        version=read_app_version(),
        lifespan=lifespan,
    )

    if os.getenv("APP_ENV", "").strip().lower() in {"desktop", "electron"}:
        app.add_middleware(
            TrustedHostMiddleware,
            allowed_hosts=["127.0.0.1", "localhost"],
        )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; "
            "script-src 'self' 'unsafe-inline'; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com; "
            "img-src 'self' data: blob:; "
            "connect-src 'self'; "
            "frame-ancestors 'none'; "
            "base-uri 'self'; "
            "form-action 'self'",
        )
        return response

    if container.settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=container.settings.cors_origins,
            allow_credentials=False,
            allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
            allow_headers=["X-Session-Token", "Content-Type"],
            expose_headers=["Content-Disposition"],
        )

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/version")
    @app.get("/api/version")
    def version() -> dict[str, object]:
        return get_version_info(
            ocr_dpi=container.settings.ocr_dpi,
            ocr_chunk_size=container.settings.ocr_chunk_size,
        )

    app.include_router(build_v1_router(container))

    static_dir = container.settings.static_dir
    if static_dir and Path(static_dir).exists():
        assets_dir = Path(static_dir) / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        index_html = Path(static_dir) / "index.html"

        @app.get("/{full_path:path}")
        def spa_fallback(full_path: str) -> FileResponse:
            candidate = (Path(static_dir) / full_path).resolve()
            if (
                full_path
                and candidate.is_file()
                and Path(static_dir).resolve() in candidate.parents
            ):
                return FileResponse(candidate)
            return FileResponse(index_html)

    return app

