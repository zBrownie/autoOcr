from datetime import datetime, timedelta, timezone
import hashlib
from pathlib import Path
import secrets
import sqlite3
from typing import Any
import uuid


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class SqliteRepository:
    """SQLite implementation of SessionRepository."""

    def __init__(self, db_path: Path, ttl_hours: int = 24) -> None:
        self.db_path = Path(db_path).resolve()
        self.ttl_hours = ttl_hours

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.db_path, timeout=30.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        return conn

    def init(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY,
                    token_hash TEXT UNIQUE NOT NULL,
                    created_at TEXT NOT NULL,
                    last_activity_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS documents (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    size_bytes INTEGER NOT NULL,
                    total_pages INTEGER NOT NULL,
                    text_pages INTEGER NOT NULL,
                    scanned_pages INTEGER NOT NULL,
                    ocr_status TEXT NOT NULL DEFAULT 'idle',
                    processed_pages INTEGER NOT NULL DEFAULT 0,
                    ocr_pages_done INTEGER NOT NULL DEFAULT 0,
                    ocr_error TEXT,
                    has_ocr_pdf INTEGER NOT NULL DEFAULT 0,
                    ocr_started_at TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_documents_session_id ON documents(session_id);

                CREATE TABLE IF NOT EXISTS splits (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    document_id TEXT NOT NULL,
                    part_index INTEGER NOT NULL,
                    start_page INTEGER NOT NULL,
                    end_page INTEGER NOT NULL,
                    pdf_filename TEXT NOT NULL,
                    txt_filename TEXT NOT NULL,
                    pdf_size_bytes INTEGER NOT NULL,
                    txt_size_bytes INTEGER NOT NULL,
                    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
                );
                """
            )
            # Safe migration for existing SQLite databases
            cols = {r["name"] for r in conn.execute("PRAGMA table_info(documents)").fetchall()}
            if "ocr_started_at" not in cols:
                conn.execute("ALTER TABLE documents ADD COLUMN ocr_started_at TEXT")

            # Migrate legacy single-doc-per-session UNIQUE constraint on documents.session_id
            table_sql_row = conn.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='documents'"
            ).fetchone()
            if table_sql_row and "session_id TEXT NOT NULL UNIQUE" in (table_sql_row["sql"] or ""):
                conn.execute("PRAGMA foreign_keys = OFF;")
                conn.executescript(
                    """
                    CREATE TABLE documents_new (
                        id TEXT PRIMARY KEY,
                        session_id TEXT NOT NULL,
                        filename TEXT NOT NULL,
                        size_bytes INTEGER NOT NULL,
                        total_pages INTEGER NOT NULL,
                        text_pages INTEGER NOT NULL,
                        scanned_pages INTEGER NOT NULL,
                        ocr_status TEXT NOT NULL DEFAULT 'idle',
                        processed_pages INTEGER NOT NULL DEFAULT 0,
                        ocr_pages_done INTEGER NOT NULL DEFAULT 0,
                        ocr_error TEXT,
                        has_ocr_pdf INTEGER NOT NULL DEFAULT 0,
                        ocr_started_at TEXT,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
                    );
                    INSERT INTO documents_new SELECT
                        id, session_id, filename, size_bytes, total_pages,
                        text_pages, scanned_pages, ocr_status, processed_pages,
                        ocr_pages_done, ocr_error, has_ocr_pdf, ocr_started_at,
                        created_at, updated_at
                    FROM documents;
                    DROP TABLE documents;
                    ALTER TABLE documents_new RENAME TO documents;
                    CREATE INDEX IF NOT EXISTS idx_documents_session_id ON documents(session_id);
                    """
                )
                conn.execute("PRAGMA foreign_keys = ON;")
            conn.commit()

    def _session_dict(self, row: sqlite3.Row, raw_token: str | None = None) -> dict[str, Any]:
        expires_at: str | None = None
        if self.ttl_hours > 0:
            last_act = datetime.fromisoformat(row["last_activity_at"])
            expires_at = (last_act + timedelta(hours=self.ttl_hours)).isoformat()
        data: dict[str, Any] = {
            "id": row["id"],
            "created_at": row["created_at"],
            "last_activity_at": row["last_activity_at"],
            "expires_at": expires_at,
        }
        if raw_token is not None:
            data["token"] = raw_token
        return data

    def _doc_dict(self, row: sqlite3.Row) -> dict[str, Any]:
        ocr_started_at = row["ocr_started_at"] if "ocr_started_at" in row.keys() else None
        est_remaining: int | None = None
        if (
            row["ocr_status"] == "running"
            and ocr_started_at
            and row["processed_pages"] > 0
            and row["processed_pages"] < row["total_pages"]
        ):
            try:
                elapsed = (_utc_now() - datetime.fromisoformat(ocr_started_at)).total_seconds()
                if elapsed > 0:
                    rate = elapsed / row["processed_pages"]
                    remaining_pages = row["total_pages"] - row["processed_pages"]
                    est_remaining = max(1, int(round(rate * remaining_pages)))
            except Exception:
                est_remaining = None

        return {
            "id": row["id"],
            "session_id": row["session_id"],
            "filename": row["filename"],
            "size_bytes": row["size_bytes"],
            "total_pages": row["total_pages"],
            "text_pages": row["text_pages"],
            "scanned_pages": row["scanned_pages"],
            "ocr_status": row["ocr_status"],
            "processed_pages": row["processed_pages"],
            "ocr_pages_done": row["ocr_pages_done"],
            "ocr_error": row["ocr_error"],
            "has_ocr_pdf": bool(row["has_ocr_pdf"]),
            "estimated_remaining_seconds": est_remaining,
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def create_session(self) -> dict[str, Any]:
        session_id = uuid.uuid4().hex
        raw_token = secrets.token_urlsafe(32)
        now = _utc_now().isoformat()
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO sessions (id, token_hash, created_at, last_activity_at) VALUES (?, ?, ?, ?)",
                (session_id, _hash_token(raw_token), now, now),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        return self._session_dict(row, raw_token=raw_token)

    def get_session_by_token(self, token: str) -> dict[str, Any] | None:
        if not token:
            return None
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM sessions WHERE token_hash = ?",
                (_hash_token(token),),
            ).fetchone()
        if row is None:
            return None
        if self.ttl_hours > 0:
            last_act = datetime.fromisoformat(row["last_activity_at"])
            if _utc_now() >= last_act + timedelta(hours=self.ttl_hours):
                return None
        return self._session_dict(row)

    def touch_session(self, session_id: str) -> dict[str, Any] | None:
        now_dt = _utc_now()
        now = now_dt.isoformat()
        with self._connect() as conn:
            if self.ttl_hours > 0:
                cutoff = (now_dt - timedelta(hours=self.ttl_hours)).isoformat()
                conn.execute(
                    "UPDATE sessions SET last_activity_at = ? WHERE id = ? AND last_activity_at > ?",
                    (now, session_id, cutoff),
                )
            else:
                conn.execute(
                    "UPDATE sessions SET last_activity_at = ? WHERE id = ?",
                    (now, session_id),
                )
            conn.commit()
            row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if row is None:
            return None
        if self.ttl_hours > 0:
            last_act = datetime.fromisoformat(row["last_activity_at"])
            if now_dt >= last_act + timedelta(hours=self.ttl_hours):
                return None
        return self._session_dict(row)

    def create_document(
        self,
        session_id: str,
        filename: str,
        size_bytes: int,
        total_pages: int,
        text_pages: int,
        scanned_pages: int,
        doc_id: str | None = None,
    ) -> dict[str, Any]:
        doc_id = doc_id or uuid.uuid4().hex
        now = _utc_now().isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO documents (
                    id, session_id, filename, size_bytes, total_pages,
                    text_pages, scanned_pages, ocr_status, processed_pages,
                    ocr_pages_done, ocr_error, has_ocr_pdf, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'idle', 0, 0, NULL, 0, ?, ?)
                """,
                (
                    doc_id,
                    session_id,
                    filename,
                    size_bytes,
                    total_pages,
                    text_pages,
                    scanned_pages,
                    now,
                    now,
                ),
            )
            conn.execute(
                "UPDATE sessions SET last_activity_at = ? WHERE id = ?",
                (now, session_id),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
        return self._doc_dict(row)

    def list_documents_for_session(self, session_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM documents WHERE session_id = ? ORDER BY created_at DESC",
                (session_id,),
            ).fetchall()
        return [self._doc_dict(r) for r in rows]

    def get_document_for_session(
        self, session_id: str, doc_id: str | None = None
    ) -> dict[str, Any] | None:
        with self._connect() as conn:
            if doc_id is None:
                row = conn.execute(
                    "SELECT * FROM documents WHERE session_id = ? ORDER BY created_at DESC LIMIT 1",
                    (session_id,),
                ).fetchone()
            else:
                row = conn.execute(
                    "SELECT * FROM documents WHERE session_id = ? AND id = ?",
                    (session_id, doc_id),
                ).fetchone()
        return self._doc_dict(row) if row is not None else None

    def update_ocr_state(
        self,
        doc_id: str,
        status: str,
        processed_pages: int | None = None,
        ocr_pages_done: int | None = None,
        error: str | None = None,
        has_ocr_pdf: bool | None = None,
    ) -> None:
        now = _utc_now().isoformat()
        fields = ["ocr_status = ?", "updated_at = ?"]
        values: list[Any] = [status, now]
        if processed_pages is not None:
            fields.append("processed_pages = ?")
            values.append(processed_pages)
        if ocr_pages_done is not None:
            fields.append("ocr_pages_done = ?")
            values.append(ocr_pages_done)
        if error is not None or status in ("queued", "running", "completed"):
            fields.append("ocr_error = ?")
            values.append(error)
        if has_ocr_pdf is not None:
            fields.append("has_ocr_pdf = ?")
            values.append(1 if has_ocr_pdf else 0)
        if status == "running" and processed_pages == 0:
            fields.append("ocr_started_at = ?")
            values.append(now)
        elif status in ("completed", "cancelled", "failed", "interrupted", "idle"):
            fields.append("ocr_started_at = NULL")
        values.append(doc_id)
        with self._connect() as conn:
            conn.execute(
                f"UPDATE documents SET {', '.join(fields)} WHERE id = ?",
                values,
            )
            conn.commit()

    def save_splits(self, doc_id: str, splits: list[dict[str, Any]]) -> list[dict[str, Any]]:
        with self._connect() as conn:
            conn.execute("DELETE FROM splits WHERE document_id = ?", (doc_id,))
            for item in splits:
                conn.execute(
                    """
                    INSERT INTO splits (
                        document_id, part_index, start_page, end_page,
                        pdf_filename, txt_filename, pdf_size_bytes, txt_size_bytes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        doc_id,
                        item["part_index"],
                        item["start_page"],
                        item["end_page"],
                        item["pdf_filename"],
                        item["txt_filename"],
                        item["pdf_size_bytes"],
                        item["txt_size_bytes"],
                    ),
                )
            conn.commit()
        return self.get_splits(doc_id)

    def get_splits(self, doc_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM splits WHERE document_id = ? ORDER BY part_index ASC",
                (doc_id,),
            ).fetchall()
        return [
            {
                "part_index": r["part_index"],
                "start_page": r["start_page"],
                "end_page": r["end_page"],
                "pdf_filename": r["pdf_filename"],
                "txt_filename": r["txt_filename"],
                "pdf_size_bytes": r["pdf_size_bytes"],
                "txt_size_bytes": r["txt_size_bytes"],
            }
            for r in rows
        ]

    def delete_document(self, session_id: str, doc_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM documents WHERE session_id = ? AND id = ?",
                (session_id, doc_id),
            )
            conn.commit()
            return cur.rowcount > 0

    def mark_interrupted_jobs(self) -> int:
        now = _utc_now().isoformat()
        with self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE documents
                SET ocr_status = 'interrupted',
                    ocr_error = 'Processamento interrompido por reinicialização do servidor. Clique em Tentar novamente.',
                    updated_at = ?
                WHERE ocr_status IN ('queued', 'running')
                """,
                (now,),
            )
            conn.commit()
            return cur.rowcount

    def delete_expired_sessions(self, ttl_hours: int) -> list[str]:
        if ttl_hours <= 0:
            return []
        cutoff = (_utc_now() - timedelta(hours=ttl_hours)).isoformat()
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id FROM sessions WHERE last_activity_at < ?",
                (cutoff,),
            ).fetchall()
            expired_ids = [r["id"] for r in rows]
            if expired_ids:
                placeholders = ",".join("?" for _ in expired_ids)
                conn.execute(f"DELETE FROM sessions WHERE id IN ({placeholders})", expired_ids)
                conn.commit()
        return expired_ids

    def list_active_session_ids(self) -> set[str]:
        with self._connect() as conn:
            rows = conn.execute("SELECT id FROM sessions").fetchall()
        return {r["id"] for r in rows}
