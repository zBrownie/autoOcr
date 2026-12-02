from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3

import pytest

from app.adapters.repo_sqlite import SqliteRepository
from app.adapters.storage_local import LocalDiskStorage


def test_validate_id_rejects_path_traversal(temp_data_dir: Path) -> None:
    storage = LocalDiskStorage(temp_data_dir)
    for bad in ("", "../etc", "a/b", "a\\b", "short", "has space!!"):
        with pytest.raises(ValueError):
            storage.validate_id(bad)

    valid = "abc12345-6789-0def-1234-567890abcdef"
    assert storage.validate_id(valid) == valid


def test_session_lifecycle_and_ttl_expiry(temp_data_dir: Path) -> None:
    repo = SqliteRepository(temp_data_dir / "app.db")
    repo.init()

    session = repo.create_session()
    assert session["id"]
    assert len(session["token"]) >= 32

    found = repo.get_session_by_token(session["token"])
    assert found is not None
    assert found["id"] == session["id"]

    # Backdate last_activity_at by 25 hours
    expired_ts = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
    with sqlite3.connect(temp_data_dir / "app.db") as conn:
        conn.execute(
            "UPDATE sessions SET last_activity_at = ? WHERE id = ?",
            (expired_ts, session["id"]),
        )
        conn.commit()

    deleted_ids = repo.delete_expired_sessions(ttl_hours=24)
    assert deleted_ids == [session["id"]]
    assert repo.get_session_by_token(session["token"]) is None


def test_ttl_zero_disables_auto_expiration(temp_data_dir: Path) -> None:
    repo = SqliteRepository(temp_data_dir / "app.db", ttl_hours=0)
    repo.init()

    session = repo.create_session()
    assert session["expires_at"] is None

    old_ts = (datetime.now(timezone.utc) - timedelta(days=10)).isoformat()
    with sqlite3.connect(temp_data_dir / "app.db") as conn:
        conn.execute(
            "UPDATE sessions SET last_activity_at = ? WHERE id = ?",
            (old_ts, session["id"]),
        )
        conn.commit()

    assert repo.delete_expired_sessions(ttl_hours=0) == []
    assert repo.get_session_by_token(session["token"]) is not None


def test_multiple_documents_coexist_in_same_session(temp_data_dir: Path) -> None:
    repo = SqliteRepository(temp_data_dir / "app.db")
    repo.init()

    session = repo.create_session()
    doc1 = repo.create_document(
        session_id=session["id"],
        filename="processo1.pdf",
        size_bytes=1024,
        total_pages=10,
        text_pages=4,
        scanned_pages=6,
    )
    repo.save_splits(
        doc1["id"],
        [
            {
                "part_index": 1,
                "start_page": 1,
                "end_page": 10,
                "pdf_filename": "parte_01_p1-10.pdf",
                "txt_filename": "parte_01_p1-10.txt",
                "pdf_size_bytes": 500,
                "txt_size_bytes": 100,
            }
        ],
    )
    assert len(repo.get_splits(doc1["id"])) == 1

    doc2 = repo.create_document(
        session_id=session["id"],
        filename="processo2.pdf",
        size_bytes=2048,
        total_pages=20,
        text_pages=20,
        scanned_pages=0,
    )
    assert doc2["id"] != doc1["id"]
    docs = repo.list_documents_for_session(session["id"])
    assert {d["id"] for d in docs} == {doc1["id"], doc2["id"]}
    assert len(repo.get_splits(doc1["id"])) == 1

    # Deleting doc1 preserves doc2
    assert repo.delete_document(session["id"], doc1["id"]) is True
    assert repo.get_document_for_session(session["id"], doc1["id"]) is None
    assert repo.get_splits(doc1["id"]) == []
    assert repo.get_document_for_session(session["id"], doc2["id"]) is not None


def test_cleanup_orphan_dirs(temp_data_dir: Path) -> None:
    storage = LocalDiskStorage(temp_data_dir)
    active_id = "active1234567890"
    orphan_id = "orphan1234567890"

    storage.session_dir(active_id).mkdir(parents=True, exist_ok=True)
    storage.session_dir(orphan_id).mkdir(parents=True, exist_ok=True)
    (storage.session_dir(orphan_id) / "original.pdf").write_bytes(b"old")

    removed = storage.cleanup_orphan_dirs({active_id})
    assert removed == 1
    assert storage.session_dir(active_id).exists()
    assert not storage.session_dir(orphan_id).exists()


def test_mark_interrupted_jobs(temp_data_dir: Path) -> None:
    repo = SqliteRepository(temp_data_dir / "app.db")
    repo.init()

    session = repo.create_session()
    doc = repo.create_document(
        session_id=session["id"],
        filename="autos.pdf",
        size_bytes=5000,
        total_pages=100,
        text_pages=20,
        scanned_pages=80,
    )
    repo.update_ocr_state(doc["id"], status="running", processed_pages=30, ocr_pages_done=10)

    count = repo.mark_interrupted_jobs()
    assert count == 1
    updated = repo.get_document_for_session(session["id"], doc["id"])
    assert updated is not None
    assert updated["ocr_status"] == "interrupted"
