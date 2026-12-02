from pathlib import Path
import threading
import time

import fitz
import pytest

from app.adapters.queue_inprocess import InProcessOcrQueue
from app.adapters.repo_sqlite import SqliteRepository
from app.adapters.storage_local import LocalDiskStorage
from app.domain.exceptions import QueueFullError
from app.services.ocr_service import OcrService
from tests.conftest import create_mixed_pdf


class FakeOcrEngine:
    def __init__(self, delay_seconds: float = 0.0) -> None:
        self.calls = 0
        self.delay_seconds = delay_seconds
        self.lock = threading.Lock()

    def ocr_page(self, image_png_bytes: bytes, lang: str = "por") -> bytes:
        if self.delay_seconds > 0:
            time.sleep(self.delay_seconds)
        with self.lock:
            self.calls += 1
            n = self.calls
        doc = fitz.open()
        try:
            page = doc.new_page(width=595, height=842)
            page.insert_text(
                (72, 100),
                f"Texto reconhecido via OCR na pagina escaneada {n} ({lang}).",
                fontsize=12,
            )
            return doc.tobytes()
        finally:
            doc.close()


def _setup_doc(temp_data_dir: Path, text_pages: int = 2, image_pages: int = 2):
    storage = LocalDiskStorage(temp_data_dir)
    repo = SqliteRepository(temp_data_dir / "app.db")
    repo.init()
    session = repo.create_session()
    doc = repo.create_document(
        session_id=session["id"],
        filename="autos.pdf",
        size_bytes=100,
        total_pages=text_pages + image_pages,
        text_pages=text_pages,
        scanned_pages=image_pages,
    )
    ddir = storage.doc_dir(session["id"], doc["id"])
    ddir.mkdir(parents=True, exist_ok=True)
    create_mixed_pdf(storage.original_pdf_path(session["id"], doc["id"]), text_pages, image_pages)
    return storage, repo, session, doc


def test_ocr_skips_text_pages_and_ocrs_scanned_pages(temp_data_dir: Path) -> None:
    storage, repo, session, doc = _setup_doc(temp_data_dir, text_pages=2, image_pages=2)
    engine = FakeOcrEngine()
    service = OcrService(repo=repo, storage=storage, engine=engine)

    service.process_document(session["id"], doc["id"], threading.Event())

    assert engine.calls == 2
    ocr_pdf = storage.ocr_pdf_path(session["id"], doc["id"])
    assert ocr_pdf.exists()
    assert not storage.ocr_tmp_path(session["id"], doc["id"]).exists()

    with fitz.open(ocr_pdf) as out:
        assert len(out) == 4
        for idx in range(4):
            assert len(out[idx].get_text("text").strip()) >= 20

    updated = repo.get_document_for_session(session["id"], doc["id"])
    assert updated is not None
    assert updated["ocr_status"] == "completed"
    assert updated["has_ocr_pdf"] is True
    assert updated["processed_pages"] == 4
    assert updated["ocr_pages_done"] == 2


def test_ocr_force_ocr_processes_all_pages(temp_data_dir: Path) -> None:
    storage, repo, session, doc = _setup_doc(temp_data_dir, text_pages=2, image_pages=2)
    engine = FakeOcrEngine()
    service = OcrService(repo=repo, storage=storage, engine=engine)

    service.process_document(session["id"], doc["id"], threading.Event(), force_ocr=True)

    assert engine.calls == 4
    updated = repo.get_document_for_session(session["id"], doc["id"])
    assert updated is not None
    assert updated["ocr_status"] == "completed"
    assert updated["ocr_pages_done"] == 4


def test_ocr_chunked_resumes_from_completed_chunks(temp_data_dir: Path) -> None:
    storage, repo, session, doc = _setup_doc(temp_data_dir, text_pages=0, image_pages=4)

    class FailOnThirdCallEngine(FakeOcrEngine):
        def ocr_page(self, image_png_bytes: bytes, lang: str = "por") -> bytes:
            if self.calls == 2:
                raise RuntimeError("Simulated crash on page 3")
            return super().ocr_page(image_png_bytes, lang=lang)

    failing_engine = FailOnThirdCallEngine()
    service1 = OcrService(repo=repo, storage=storage, engine=failing_engine, chunk_size=2)
    service1.process_document(session["id"], doc["id"], threading.Event())

    mid = repo.get_document_for_session(session["id"], doc["id"])
    assert mid is not None
    assert mid["ocr_status"] == "failed"
    assert (storage.ocr_chunks_dir(session["id"], doc["id"]) / "chunk_0000.pdf").exists()

    # Resume with healthy engine: should skip pages 1-2 (chunk 0) and only OCR pages 3-4
    resume_engine = FakeOcrEngine()
    service2 = OcrService(repo=repo, storage=storage, engine=resume_engine, chunk_size=2)
    service2.process_document(session["id"], doc["id"], threading.Event())

    assert resume_engine.calls == 2
    final = repo.get_document_for_session(session["id"], doc["id"])
    assert final is not None
    assert final["ocr_status"] == "completed"
    assert final["has_ocr_pdf"] is True
    assert not storage.ocr_chunks_dir(session["id"], doc["id"]).exists()
    with fitz.open(storage.ocr_pdf_path(session["id"], doc["id"])) as out:
        assert len(out) == 4


def test_ocr_page_range_only_processes_selected_pages(temp_data_dir: Path) -> None:
    storage, repo, session, doc = _setup_doc(temp_data_dir, text_pages=0, image_pages=4)
    engine = FakeOcrEngine()
    service = OcrService(repo=repo, storage=storage, engine=engine)

    service.process_document(
        session["id"],
        doc["id"],
        threading.Event(),
        start_page=3,
        end_page=4,
    )

    assert engine.calls == 2
    with fitz.open(storage.ocr_pdf_path(session["id"], doc["id"])) as out:
        assert len(out) == 4
        assert len(out[0].get_text("text").strip()) == 0
        assert len(out[1].get_text("text").strip()) == 0
        assert "Texto reconhecido via OCR" in out[2].get_text("text")
        assert "Texto reconhecido via OCR" in out[3].get_text("text")


def test_ocr_parallel_two_documents_simultaneously(temp_data_dir: Path) -> None:
    storage, repo, session, d1 = _setup_doc(temp_data_dir, text_pages=0, image_pages=2)
    d2 = repo.create_document(session["id"], "autos2.pdf", 100, 2, 0, 2)
    storage.doc_dir(session["id"], d2["id"]).mkdir(parents=True, exist_ok=True)
    create_mixed_pdf(storage.original_pdf_path(session["id"], d2["id"]), 0, 2)

    engine = FakeOcrEngine(delay_seconds=0.05)
    service = OcrService(repo=repo, storage=storage, engine=engine)
    queue = InProcessOcrQueue(ocr_service=service, repo=repo, max_concurrent=2, max_queue=10)
    try:
        queue.enqueue(session["id"], d1["id"])
        queue.enqueue(session["id"], d2["id"])
        deadline = time.time() + 10
        while (queue.is_active(d1["id"]) or queue.is_active(d2["id"])) and time.time() < deadline:
            time.sleep(0.05)

        u1 = repo.get_document_for_session(session["id"], d1["id"])
        u2 = repo.get_document_for_session(session["id"], d2["id"])
        assert u1 is not None and u1["ocr_status"] == "completed"
        assert u2 is not None and u2["ocr_status"] == "completed"
        assert storage.ocr_pdf_path(session["id"], d1["id"]).exists()
        assert storage.ocr_pdf_path(session["id"], d2["id"]).exists()
    finally:
        queue.shutdown()


def test_ocr_cancellation_during_processing(temp_data_dir: Path) -> None:
    storage, repo, session, doc = _setup_doc(temp_data_dir, text_pages=0, image_pages=4)
    engine = FakeOcrEngine(delay_seconds=0.15)
    service = OcrService(repo=repo, storage=storage, engine=engine)
    queue = InProcessOcrQueue(ocr_service=service, repo=repo, max_concurrent=1, max_queue=5)
    try:
        queue.enqueue(session["id"], doc["id"])
        time.sleep(0.1)
        queue.cancel(doc["id"])
        # Wait for worker thread to exit cleanly
        deadline = time.time() + 5
        while queue.is_active(doc["id"]) and time.time() < deadline:
            time.sleep(0.05)

        updated = repo.get_document_for_session(session["id"], doc["id"])
        assert updated is not None
        assert updated["ocr_status"] == "cancelled"
        assert not storage.ocr_pdf_path(session["id"], doc["id"]).exists()
        assert not storage.ocr_tmp_path(session["id"], doc["id"]).exists()
    finally:
        queue.shutdown()


def test_ocr_queue_full_raises(temp_data_dir: Path) -> None:
    storage, repo, s1, d1 = _setup_doc(temp_data_dir, text_pages=0, image_pages=3)
    s2 = repo.create_session()
    d2 = repo.create_document(s2["id"], "b.pdf", 100, 2, 0, 2)
    storage.doc_dir(s2["id"], d2["id"]).mkdir(parents=True, exist_ok=True)
    create_mixed_pdf(storage.original_pdf_path(s2["id"], d2["id"]), 0, 2)

    engine = FakeOcrEngine(delay_seconds=0.2)
    service = OcrService(repo=repo, storage=storage, engine=engine)
    queue = InProcessOcrQueue(ocr_service=service, repo=repo, max_concurrent=1, max_queue=1)
    try:
        queue.enqueue(s1["id"], d1["id"])
        with pytest.raises(QueueFullError):
            queue.enqueue(s2["id"], d2["id"])
    finally:
        queue.cancel(d1["id"])
        queue.shutdown()


def test_ocr_handles_delete_during_processing_cleanly(temp_data_dir: Path) -> None:
    storage, repo, session, doc = _setup_doc(temp_data_dir, text_pages=0, image_pages=3)
    engine = FakeOcrEngine(delay_seconds=0.1)
    service = OcrService(repo=repo, storage=storage, engine=engine)
    queue = InProcessOcrQueue(ocr_service=service, repo=repo, max_concurrent=1, max_queue=5)
    try:
        queue.enqueue(session["id"], doc["id"])
        time.sleep(0.08)
        queue.cancel(doc["id"], wait=True)
        repo.delete_document(session["id"], doc["id"])
        storage.delete_document_files(session["id"], doc["id"])

        assert not storage.doc_dir(session["id"], doc["id"]).exists()
        assert repo.get_document_for_session(session["id"], doc["id"]) is None
    finally:
        queue.shutdown()
