from pathlib import Path
import re
import shutil
import time

_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


class LocalDiskStorage:
    """Local filesystem adapter storing files per session and per document."""

    def __init__(self, data_dir: Path) -> None:
        self.data_dir = Path(data_dir).resolve()
        self.sessions_root = self.data_dir / "sessions"
        self.sessions_root.mkdir(parents=True, exist_ok=True)

    def validate_id(self, value: str) -> str:
        if not value or not _ID_PATTERN.match(value):
            raise ValueError("Identificador inválido.")
        return value

    def session_dir(self, session_id: str) -> Path:
        safe_id = self.validate_id(session_id)
        path = (self.sessions_root / safe_id).resolve()
        if path.parent != self.sessions_root:
            raise ValueError("Caminho de sessão inválido.")
        return path

    def doc_dir(self, session_id: str, doc_id: str) -> Path:
        sdir = self.session_dir(session_id)
        safe_doc = self.validate_id(doc_id)
        docs_root = (sdir / "docs").resolve()
        path = (docs_root / safe_doc).resolve()
        if path.parent != docs_root:
            raise ValueError("Caminho de documento inválido.")
        return path

    def original_pdf_path(self, session_id: str, doc_id: str) -> Path:
        return self.doc_dir(session_id, doc_id) / "original.pdf"

    def ocr_pdf_path(self, session_id: str, doc_id: str) -> Path:
        return self.doc_dir(session_id, doc_id) / "ocr.pdf"

    def ocr_tmp_path(self, session_id: str, doc_id: str) -> Path:
        return self.doc_dir(session_id, doc_id) / "ocr.tmp.pdf"

    def ocr_chunks_dir(self, session_id: str, doc_id: str) -> Path:
        return self.doc_dir(session_id, doc_id) / "ocr_chunks"

    def splits_dir(self, session_id: str, doc_id: str) -> Path:
        return self.doc_dir(session_id, doc_id) / "splits"

    def has_enough_disk_space(self, min_free_mb: int) -> bool:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        usage = shutil.disk_usage(self.data_dir)
        free_mb = usage.free / (1024 * 1024)
        return free_mb >= min_free_mb

    def delete_document_files(self, session_id: str, doc_id: str) -> None:
        ddir = self.doc_dir(session_id, doc_id)
        if ddir.exists():
            shutil.rmtree(ddir, ignore_errors=True)

    def delete_session_files(self, session_id: str) -> None:
        sdir = self.session_dir(session_id)
        if sdir.exists():
            shutil.rmtree(sdir, ignore_errors=True)

    def clear_splits_dir(self, session_id: str, doc_id: str) -> None:
        sdir = self.splits_dir(session_id, doc_id)
        if sdir.exists():
            shutil.rmtree(sdir, ignore_errors=True)
        sdir.mkdir(parents=True, exist_ok=True)

    def cleanup_orphan_dirs(self, active_session_ids: set[str]) -> int:
        removed = 0
        if self.sessions_root.exists():
            for child in self.sessions_root.iterdir():
                if child.is_dir() and child.name not in active_session_ids:
                    shutil.rmtree(child, ignore_errors=True)
                    removed += 1
        tmp_root = self.data_dir / "_tmp_uploads"
        if tmp_root.exists():
            cutoff = time.time() - 3600
            for child in tmp_root.iterdir():
                try:
                    if child.is_file() and child.stat().st_mtime < cutoff:
                        child.unlink(missing_ok=True)
                        removed += 1
                except OSError:
                    pass
        return removed
