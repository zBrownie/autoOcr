from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sqlite3
import threading
import time
from types import SimpleNamespace

import fitz
from fastapi import HTTPException
import pytest

from app.adapters.ocr_tesseract import TesseractOcrEngine
from app.adapters.queue_inprocess import InProcessOcrQueue
from app.adapters.repo_sqlite import SqliteRepository
from app.adapters.storage_local import LocalDiskStorage
from app.api.rate_limit import SlidingWindowRateLimiter, extract_client_ip
from app.api.routes import _build_content_disposition
from app.domain.exceptions import QueueFullError, RangeValidationError
from app.services.cleanup_service import CleanupService
from app.services.ocr_service import OcrService
from app.services.pdf_analyzer import strip_court_stamp_text
from app.services.pdf_splitter import MAX_SPLIT_PARTS, parse_manual_ranges


def test_xff_untrusted_peer_cannot_bypass_rate_limit() -> None:
    limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=3600)
    for i in range(2):
        req = SimpleNamespace(
            headers={"x-forwarded-for": f"203.0.113.{i+1}"},
            client=SimpleNamespace(host="198.51.100.5"),
        )
        limiter.check(req)

    # 3rd request from same peer with spoofed XFF must be rejected
    req3 = SimpleNamespace(
        headers={"x-forwarded-for": "203.0.113.99"},
        client=SimpleNamespace(host="198.51.100.5"),
    )
    with pytest.raises(HTTPException) as exc:
        limiter.check(req3)
    assert exc.value.status_code == 429


def test_xff_trusted_proxy_uses_rightmost_untrusted_hop() -> None:
    req = SimpleNamespace(
        headers={"x-forwarded-for": "1.2.3.4, 198.51.100.42, 10.0.0.1"},
        client=SimpleNamespace(host="10.0.0.1"),
    )
    ip = extract_client_ip(req, trusted_proxies={"10.0.0.1"})
    assert ip == "198.51.100.42"


def test_content_disposition_sanitizes_quotes_and_semicolons() -> None:
    header = _build_content_disposition('autos"; filename*=UTF-8\'\'override.txt')
    assert 'filename="autos___filename__UTF-8__override.txt"' in header
    assert "filename*=utf-8''" in header
    assert header.count("filename*=") == 1


def test_expired_session_rejected_on_lookup_and_not_revived(tmp_path: Path) -> None:
    db = tmp_path / "test.db"
    repo = SqliteRepository(db, ttl_hours=1)
    repo.init()
    session = repo.create_session()
    old_ts = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    with sqlite3.connect(db) as conn:
        conn.execute(
            "UPDATE sessions SET last_activity_at = ? WHERE id = ?",
            (old_ts, session["id"]),
        )
    assert repo.get_session_by_token(session["token"]) is None
    assert repo.touch_session(session["id"]) is None
    assert repo.get_session_by_token(session["token"]) is None


def test_split_ranges_rejects_duplicates_and_excess_parts() -> None:
    with pytest.raises(RangeValidationError):
        parse_manual_ranges("1-5, 1-5", total_pages=10)

    too_many = ",".join(f"{i}" for i in range(1, MAX_SPLIT_PARTS + 2))
    with pytest.raises(RangeValidationError):
        parse_manual_ranges(too_many, total_pages=MAX_SPLIT_PARTS + 10)


def test_court_stamp_regex_is_linear_time() -> None:
    payload = "Para conferir o original " * 2000
    t0 = time.perf_counter()
    strip_court_stamp_text(payload)
    elapsed_ms = (time.perf_counter() - t0) * 1000
    assert elapsed_ms < 100.0


def test_ocr_queue_enforces_per_session_cap() -> None:
    gate = threading.Event()
    dummy_ocr = SimpleNamespace(process_document=lambda *a, **kw: gate.wait(2.0))
    dummy_repo = SimpleNamespace(update_ocr_state=lambda *a, **kw: None)
    queue = InProcessOcrQueue(
        ocr_service=dummy_ocr,
        repo=dummy_repo,
        max_concurrent=1,
        max_queue=5,
        max_jobs_per_session=1,
    )
    try:
        queue.enqueue("sess_a", "doc_a1")
        with pytest.raises(QueueFullError):
            queue.enqueue("sess_a", "doc_a2")
        # Another session can still enqueue within the global queue
        queue.enqueue("sess_b", "doc_b1")
    finally:
        gate.set()
        queue.shutdown()


def test_ocr_mediabox_clamps_rendered_dimensions(tmp_path: Path) -> None:
    storage = LocalDiskStorage(tmp_path)
    repo = SqliteRepository(tmp_path / "app.db", ttl_hours=24)
    repo.init()
    session = repo.create_session()
    doc_id = "doc_mediabox_01"
    orig_path = storage.original_pdf_path(session["id"], doc_id)
    orig_path.parent.mkdir(parents=True, exist_ok=True)

    pdf = fitz.open()
    pdf.new_page(width=7200, height=7200)
    pdf.save(orig_path)
    pdf.close()

    repo.create_document(
        session_id=session["id"],
        filename="huge.pdf",
        size_bytes=orig_path.stat().st_size,
        total_pages=1,
        text_pages=0,
        scanned_pages=1,
        doc_id=doc_id,
    )

    observed_dims: list[tuple[int, int]] = []

    class InspectingEngine:
        def ocr_page(self, image_png_bytes: bytes, lang: str = "por") -> bytes:
            pix = fitz.Pixmap(image_png_bytes)
            observed_dims.append((pix.width, pix.height))
            out = fitz.open()
            out.new_page(width=595, height=842)
            data = out.tobytes()
            out.close()
            return data

    service = OcrService(repo=repo, storage=storage, engine=InspectingEngine(), dpi=150)
    service.process_document(session["id"], doc_id, threading.Event(), force_ocr=True)
    assert observed_dims
    width, height = observed_dims[0]
    assert max(width, height) <= 4096


def test_tesseract_engine_sets_default_timeout() -> None:
    engine = TesseractOcrEngine()
    assert engine.timeout_seconds == 30


def test_cleanup_sweeps_stale_tmp_uploads(tmp_path: Path) -> None:
    storage = LocalDiskStorage(tmp_path)
    repo = SqliteRepository(tmp_path / "app.db", ttl_hours=24)
    repo.init()
    tmp_dir = tmp_path / "_tmp_uploads"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    stale = tmp_dir / "upload_stale.pdf"
    stale.write_bytes(b"%PDF-1.4")
    old_mtime = time.time() - 7200
    os.utime(stale, (old_mtime, old_mtime))

    fresh = tmp_dir / "upload_fresh.pdf"
    fresh.write_bytes(b"%PDF-1.4")

    cleanup = CleanupService(repo=repo, storage=storage, ttl_hours=24)
    cleanup.run_once()
    assert not stale.exists()
    assert fresh.exists()
