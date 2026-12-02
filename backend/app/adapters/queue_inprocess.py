from concurrent.futures import Future, ThreadPoolExecutor
import threading

from app.domain.exceptions import QueueFullError
from app.ports.repository import SessionRepository
from app.services.ocr_service import OcrService


class InProcessOcrQueue:
    """Bounded in-process FIFO job queue implementing JobQueue port."""

    def __init__(
        self,
        ocr_service: OcrService,
        repo: SessionRepository,
        max_concurrent: int = 1,
        max_queue: int = 5,
        max_jobs_per_session: int = 2,
    ) -> None:
        self.ocr_service = ocr_service
        self.repo = repo
        self.max_concurrent = max(1, max_concurrent)
        self.max_queue = max(1, max_queue)
        self.max_jobs_per_session = max(1, max_jobs_per_session)
        self._executor = ThreadPoolExecutor(
            max_workers=self.max_concurrent,
            thread_name_prefix="ocr-worker",
        )
        self._lock = threading.Lock()
        self._active: dict[str, tuple[str, threading.Event, Future]] = {}

    def enqueue(
        self,
        session_id: str,
        doc_id: str,
        force_ocr: bool = False,
        start_page: int | None = None,
        end_page: int | None = None,
    ) -> None:
        with self._lock:
            if doc_id in self._active:
                return
            session_active = sum(1 for sid, _, _ in self._active.values() if sid == session_id)
            if session_active >= self.max_jobs_per_session:
                raise QueueFullError(
                    "Limite de documentos em OCR simultâneos para esta sessão atingido. Aguarde a conclusão."
                )
            if len(self._active) >= self.max_queue:
                raise QueueFullError(
                    "Servidor temporariamente cheio, tente novamente em alguns minutos."
                )

            cancel_event = threading.Event()
            self.repo.update_ocr_state(
                doc_id,
                status="queued",
                processed_pages=0,
                ocr_pages_done=0,
                error=None,
            )

            def _run() -> None:
                try:
                    if cancel_event.is_set():
                        self.repo.update_ocr_state(doc_id, status="cancelled")
                        return
                    self.ocr_service.process_document(
                        session_id,
                        doc_id,
                        cancel_event,
                        force_ocr=force_ocr,
                        start_page=start_page,
                        end_page=end_page,
                    )
                finally:
                    with self._lock:
                        self._active.pop(doc_id, None)

            future = self._executor.submit(_run)
            self._active[doc_id] = (session_id, cancel_event, future)

    def cancel(self, doc_id: str, wait: bool = False) -> None:
        future_to_wait: Future | None = None
        with self._lock:
            entry = self._active.get(doc_id)
            if entry is not None:
                _, cancel_event, future = entry
                cancel_event.set()
                if future.cancel():
                    self._active.pop(doc_id, None)
                    self.repo.update_ocr_state(doc_id, status="cancelled")
                elif wait:
                    future_to_wait = future
        if future_to_wait is not None:
            try:
                future_to_wait.result(timeout=15.0)
            except Exception:
                pass

    def cancel_session(self, session_id: str, wait: bool = True) -> None:
        with self._lock:
            doc_ids = [did for did, (sid, _, _) in self._active.items() if sid == session_id]
        for did in doc_ids:
            self.cancel(did, wait=wait)

    def is_active(self, doc_id: str) -> bool:
        with self._lock:
            return doc_id in self._active

    def queue_size(self) -> int:
        with self._lock:
            return len(self._active)

    def shutdown(self) -> None:
        with self._lock:
            for _, cancel_event, _ in self._active.values():
                cancel_event.set()
        self._executor.shutdown(wait=True, cancel_futures=True)
