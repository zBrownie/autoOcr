from pathlib import Path
import shutil
import tempfile
from typing import Any
import uuid

from app.config import Settings
from app.domain.exceptions import (
    DiskFullError,
    InvalidPdfError,
    NotFoundError,
    RangeValidationError,
)
from app.ports.queue import JobQueue
from app.ports.repository import SessionRepository
from app.ports.storage import FileStorage
from app.services.pdf_analyzer import analyze_pdf
from app.services.pdf_splitter import (
    build_fixed_block_ranges,
    build_zip_archive,
    extract_full_text,
    parse_manual_ranges,
    split_pdf,
)


class DocumentService:
    """Framework-agnostic use cases for document upload, OCR, splitting, download, and deletion."""

    def __init__(
        self,
        settings: Settings,
        repo: SessionRepository,
        storage: FileStorage,
        queue: JobQueue,
    ) -> None:
        self.settings = settings
        self.repo = repo
        self.storage = storage
        self.queue = queue

    def register_uploaded_pdf(
        self, session_id: str, filename: str, temp_pdf_path: Path, size_bytes: int
    ) -> dict[str, Any]:
        if not self.storage.has_enough_disk_space(self.settings.min_free_disk_mb):
            raise DiskFullError(
                "Servidor temporariamente cheio, tente novamente em alguns minutos."
            )

        analysis = analyze_pdf(temp_pdf_path)

        doc_id = uuid.uuid4().hex
        ddir = self.storage.doc_dir(session_id, doc_id)
        ddir.mkdir(parents=True, exist_ok=True)
        dest_pdf = self.storage.original_pdf_path(session_id, doc_id)
        shutil.move(str(temp_pdf_path), str(dest_pdf))

        doc = self.repo.create_document(
            session_id=session_id,
            doc_id=doc_id,
            filename=filename or "documento.pdf",
            size_bytes=size_bytes,
            total_pages=analysis.total_pages,
            text_pages=analysis.text_pages,
            scanned_pages=analysis.scanned_pages,
        )
        return doc

    def start_ocr(
        self,
        session_id: str,
        doc_id: str,
        force_ocr: bool = False,
        start_page: int | None = None,
        end_page: int | None = None,
    ) -> dict[str, Any]:
        doc = self._require_doc(session_id, doc_id)
        total = doc["total_pages"]
        if start_page is not None or end_page is not None:
            s = start_page if start_page is not None else 1
            e = end_page if end_page is not None else total
            if s < 1 or e < 1 or s > e or e > total:
                raise RangeValidationError(
                    f"Intervalo de leitura inválido ({s} a {e}). Informe páginas entre 1 e {total}."
                )
            start_page, end_page = s, e
        if not self.storage.has_enough_disk_space(self.settings.min_free_disk_mb):
            raise DiskFullError(
                "Servidor temporariamente cheio, tente novamente em alguns minutos."
            )
        self.queue.enqueue(
            session_id,
            doc["id"],
            force_ocr=force_ocr,
            start_page=start_page,
            end_page=end_page,
        )
        self.repo.touch_session(session_id)
        return self._require_doc(session_id, doc_id)

    def cancel_ocr(self, session_id: str, doc_id: str) -> dict[str, Any]:
        self._require_doc(session_id, doc_id)
        self.queue.cancel(doc_id, wait=False)
        self.repo.touch_session(session_id)
        return self._require_doc(session_id, doc_id)

    def split_document(
        self,
        session_id: str,
        doc_id: str,
        mode: str,
        block_size: int | None = None,
        ranges_spec: str | None = None,
    ) -> list[dict[str, Any]]:
        doc = self._require_doc(session_id, doc_id)
        if not self.storage.has_enough_disk_space(self.settings.min_free_disk_mb):
            raise DiskFullError(
                "Servidor temporariamente cheio, tente novamente em alguns minutos."
            )

        if mode == "blocks":
            ranges = build_fixed_block_ranges(block_size or 150, doc["total_pages"])
        elif mode == "ranges":
            ranges = parse_manual_ranges(ranges_spec or "", doc["total_pages"])
        else:
            raise InvalidPdfError("Modo de divisão inválido. Use 'blocks' ou 'ranges'.")

        source_pdf = self.get_best_pdf_path(session_id, doc)
        splits_dir = self.storage.splits_dir(session_id, doc["id"])
        parts = split_pdf(
            source_pdf,
            splits_dir,
            ranges,
            check_disk_space=lambda: self.storage.has_enough_disk_space(
                self.settings.min_free_disk_mb
            ),
        )
        saved = self.repo.save_splits(doc["id"], parts)
        self.repo.touch_session(session_id)
        return saved

    def get_best_pdf_path(self, session_id: str, doc: dict[str, Any]) -> Path:
        ocr_pdf = self.storage.ocr_pdf_path(session_id, doc["id"])
        if doc["has_ocr_pdf"] and ocr_pdf.exists():
            return ocr_pdf
        orig_pdf = self.storage.original_pdf_path(session_id, doc["id"])
        if not orig_pdf.exists():
            raise NotFoundError("Arquivo PDF não encontrado.")
        return orig_pdf

    def get_full_pdf_path(self, session_id: str, doc_id: str) -> tuple[Path, str]:
        doc = self._require_doc(session_id, doc_id)
        pdf_path = self.get_best_pdf_path(session_id, doc)
        self.repo.touch_session(session_id)
        suffix = "_ocr.pdf" if doc["has_ocr_pdf"] else ".pdf"
        stem = Path(doc["filename"]).stem or "processo"
        return pdf_path, f"{stem}{suffix}"

    def get_full_text(self, session_id: str, doc_id: str) -> tuple[str, str]:
        doc = self._require_doc(session_id, doc_id)
        pdf_path = self.get_best_pdf_path(session_id, doc)
        text = extract_full_text(pdf_path)
        self.repo.touch_session(session_id)
        stem = Path(doc["filename"]).stem or "processo"
        return text, f"{stem}.txt"

    def get_split_file(
        self, session_id: str, doc_id: str, part_index: int, kind: str
    ) -> tuple[Path, str]:
        self._require_doc(session_id, doc_id)
        splits = self.repo.get_splits(doc_id)
        match = next((s for s in splits if s["part_index"] == part_index), None)
        if match is None:
            raise NotFoundError("Parte do documento não encontrada.")
        filename = match["pdf_filename"] if kind == "pdf" else match["txt_filename"]
        path = self.storage.splits_dir(session_id, doc_id) / filename
        if not path.exists():
            raise NotFoundError("Arquivo da parte não encontrado.")
        self.repo.touch_session(session_id)
        return path, filename

    def build_splits_zip(
        self, session_id: str, doc_id: str, include_txt: bool = False
    ) -> tuple[Path, str]:
        doc = self._require_doc(session_id, doc_id)
        splits = self.repo.get_splits(doc_id)
        if not splits:
            raise NotFoundError("Nenhuma divisão gerada para este documento.")
        filenames: list[str] = []
        for item in splits:
            filenames.append(item["pdf_filename"])
            if include_txt:
                filenames.append(item["txt_filename"])
        splits_dir = self.storage.splits_dir(session_id, doc_id)
        zip_path = splits_dir / ("partes_pdf_e_txt.zip" if include_txt else "partes_pdf.zip")
        build_zip_archive(splits_dir, filenames, zip_path)
        self.repo.touch_session(session_id)
        stem = Path(doc["filename"]).stem or "processo"
        return zip_path, f"{stem}_partes.zip"

    def delete_document(self, session_id: str, doc_id: str) -> None:
        self._require_doc(session_id, doc_id)
        self.queue.cancel(doc_id, wait=True)
        self.repo.delete_document(session_id, doc_id)
        self.storage.delete_document_files(session_id, doc_id)
        self.repo.touch_session(session_id)

    def _require_doc(self, session_id: str, doc_id: str) -> dict[str, Any]:
        doc = self.repo.get_document_for_session(session_id, doc_id)
        if doc is None:
            raise NotFoundError("Documento não encontrado nesta sessão.")
        return doc


def create_temp_upload_path(data_dir: Path) -> Path:
    tmp_dir = data_dir / "_tmp_uploads"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    fd, raw_path = tempfile.mkstemp(prefix="upload_", suffix=".pdf", dir=str(tmp_dir))
    import os

    os.close(fd)
    return Path(raw_path)
