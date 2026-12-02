from dataclasses import dataclass

from app.adapters.ocr_tesseract import TesseractOcrEngine
from app.adapters.queue_inprocess import InProcessOcrQueue
from app.adapters.repo_sqlite import SqliteRepository
from app.adapters.storage_local import LocalDiskStorage
from app.config import Settings
from app.ports.ocr import OcrEngine
from app.ports.queue import JobQueue
from app.ports.repository import SessionRepository
from app.ports.storage import FileStorage
from app.services.cleanup_service import CleanupService
from app.services.document_service import DocumentService
from app.services.ocr_service import OcrService


@dataclass
class AppContainer:
    """Composition root wiring swappable adapters into domain services."""

    settings: Settings
    repo: SessionRepository
    storage: FileStorage
    ocr_engine: OcrEngine
    ocr_service: OcrService
    queue: JobQueue
    documents: DocumentService
    cleanup: CleanupService


def build_container(
    settings: Settings | None = None,
    ocr_engine: OcrEngine | None = None,
    repo: SessionRepository | None = None,
    storage: FileStorage | None = None,
    queue: JobQueue | None = None,
) -> AppContainer:
    cfg = settings or Settings()
    cfg.data_dir.mkdir(parents=True, exist_ok=True)

    storage_impl: FileStorage = storage or LocalDiskStorage(cfg.data_dir)
    repo_impl: SessionRepository = repo or SqliteRepository(
        cfg.data_dir / "app.db", ttl_hours=cfg.session_ttl_hours
    )
    repo_impl.init()

    engine_impl: OcrEngine = ocr_engine or _build_ocr_engine(cfg.ocr_engine)
    ocr_service = OcrService(
        repo=repo_impl,
        storage=storage_impl,
        engine=engine_impl,
        lang=cfg.ocr_language,
        dpi=cfg.ocr_dpi,
        chunk_size=cfg.ocr_chunk_size,
    )
    queue_impl: JobQueue = queue or InProcessOcrQueue(
        ocr_service=ocr_service,
        repo=repo_impl,
        max_concurrent=cfg.max_concurrent_ocr_jobs,
        max_queue=cfg.max_ocr_queue,
        max_jobs_per_session=cfg.max_ocr_jobs_per_session,
    )
    documents = DocumentService(
        settings=cfg,
        repo=repo_impl,
        storage=storage_impl,
        queue=queue_impl,
    )
    cleanup = CleanupService(
        repo=repo_impl,
        storage=storage_impl,
        ttl_hours=cfg.session_ttl_hours,
        queue=queue_impl,
    )
    return AppContainer(
        settings=cfg,
        repo=repo_impl,
        storage=storage_impl,
        ocr_engine=engine_impl,
        ocr_service=ocr_service,
        queue=queue_impl,
        documents=documents,
        cleanup=cleanup,
    )


def _build_ocr_engine(engine_name: str) -> OcrEngine:
    normalized = (engine_name or "tesseract").strip().lower()
    if normalized == "tesseract":
        return TesseractOcrEngine()
    raise ValueError(f"Motor de OCR não suportado: '{engine_name}'.")
