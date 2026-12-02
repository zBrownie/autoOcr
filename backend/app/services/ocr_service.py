import gc
import os
import shutil
import threading

import fitz

from app.ports.ocr import OcrEngine
from app.ports.repository import SessionRepository
from app.ports.storage import FileStorage
from app.services.pdf_analyzer import page_needs_ocr


class OcrService:
    """Chunked, low-RAM, resumable smart OCR service decoupled from queue and HTTP."""

    def __init__(
        self,
        repo: SessionRepository,
        storage: FileStorage,
        engine: OcrEngine,
        lang: str = "por",
        dpi: int = 150,
        chunk_size: int = 50,
    ) -> None:
        self.repo = repo
        self.storage = storage
        self.engine = engine
        self.lang = lang
        self.dpi = dpi
        self.chunk_size = max(1, chunk_size)

    def process_document(
        self,
        session_id: str,
        doc_id: str,
        cancel_event: threading.Event,
        force_ocr: bool = False,
        start_page: int | None = None,
        end_page: int | None = None,
    ) -> None:
        original_pdf = self.storage.original_pdf_path(session_id, doc_id)
        tmp_pdf = self.storage.ocr_tmp_path(session_id, doc_id)
        final_pdf = self.storage.ocr_pdf_path(session_id, doc_id)
        chunks_dir = self.storage.ocr_chunks_dir(session_id, doc_id)
        ddir = self.storage.doc_dir(session_id, doc_id)

        if not original_pdf.exists():
            self.repo.update_ocr_state(
                doc_id,
                status="failed",
                error="Arquivo original não encontrado.",
            )
            return

        if cancel_event.is_set() or not ddir.exists():
            return

        if tmp_pdf.exists():
            tmp_pdf.unlink(missing_ok=True)

        chunks_dir.mkdir(parents=True, exist_ok=True)
        mode_marker = chunks_dir / ".mode"
        expected_mode = (
            f"force={int(force_ocr)}:dpi={self.dpi}:chunk={self.chunk_size}"
            f":range={start_page or 1}-{end_page or 'end'}"
        )
        if mode_marker.exists() and mode_marker.read_text(encoding="utf-8").strip() != expected_mode:
            shutil.rmtree(chunks_dir, ignore_errors=True)
            chunks_dir.mkdir(parents=True, exist_ok=True)
        mode_marker.write_text(expected_mode, encoding="utf-8")

        self.repo.update_ocr_state(
            doc_id,
            status="running",
            processed_pages=0,
            ocr_pages_done=0,
            error=None,
        )

        ocr_pages_done = 0
        src_doc = None
        try:
            src_doc = fitz.open(original_pdf)
            total_pages = len(src_doc)
            chunk_paths = []

            num_chunks = (total_pages + self.chunk_size - 1) // self.chunk_size

            for chunk_idx in range(num_chunks):
                chunk_start = chunk_idx * self.chunk_size
                chunk_end = min(chunk_start + self.chunk_size, total_pages)
                chunk_path = chunks_dir / f"chunk_{chunk_idx:04d}.pdf"
                chunk_tmp = chunks_dir / f"chunk_{chunk_idx:04d}.tmp.pdf"
                chunk_paths.append(chunk_path)

                if cancel_event.is_set() or not ddir.exists() or self.repo.get_document_for_session(session_id, doc_id) is None:
                    self._abort_cleanup(doc_id, tmp_pdf, chunks_dir, ddir.exists(), clear_chunks=True)
                    return

                # Resume: skip already-completed chunk on disk
                if chunk_path.exists() and chunk_path.stat().st_size > 0:
                    self.repo.update_ocr_state(
                        doc_id,
                        status="running",
                        processed_pages=chunk_end,
                        ocr_pages_done=ocr_pages_done,
                    )
                    continue

                chunk_doc = fitz.open()
                try:
                    for idx in range(chunk_start, chunk_end):
                        if (
                            cancel_event.is_set()
                            or not ddir.exists()
                            or self.repo.get_document_for_session(session_id, doc_id) is None
                        ):
                            chunk_tmp.unlink(missing_ok=True)
                            self._abort_cleanup(
                                doc_id, tmp_pdf, chunks_dir, ddir.exists(), clear_chunks=True
                            )
                            return

                        page = src_doc[idx]
                        page_num = idx + 1
                        in_range = (
                            (start_page is None or page_num >= start_page)
                            and (end_page is None or page_num <= end_page)
                        )
                        if not in_range or (not force_ocr and not page_needs_ocr(page)):
                            chunk_doc.insert_pdf(src_doc, from_page=idx, to_page=idx)
                        else:
                            max_render_dim = 4096
                            scale = self.dpi / 72.0
                            rect = page.rect
                            max_side = max(rect.width, rect.height, 1.0)
                            if max_side * scale > max_render_dim:
                                scale = max_render_dim / max_side
                            pix = page.get_pixmap(
                                matrix=fitz.Matrix(scale, scale),
                                colorspace=fitz.csGRAY,
                            )
                            png_bytes = pix.tobytes("png")
                            del pix

                            ocr_page_pdf_bytes = self.engine.ocr_page(png_bytes, lang=self.lang)
                            del png_bytes

                            if cancel_event.is_set() or not ddir.exists():
                                chunk_tmp.unlink(missing_ok=True)
                                self._abort_cleanup(
                                    doc_id, tmp_pdf, chunks_dir, ddir.exists(), clear_chunks=True
                                )
                                return

                            with fitz.open(stream=ocr_page_pdf_bytes, filetype="pdf") as ocr_single:
                                chunk_doc.insert_pdf(ocr_single)
                            del ocr_page_pdf_bytes
                            ocr_pages_done += 1

                        self.repo.update_ocr_state(
                            doc_id,
                            status="running",
                            processed_pages=idx + 1,
                            ocr_pages_done=ocr_pages_done,
                        )

                    if (
                        cancel_event.is_set()
                        or not ddir.exists()
                        or self.repo.get_document_for_session(session_id, doc_id) is None
                    ):
                        chunk_tmp.unlink(missing_ok=True)
                        self._abort_cleanup(
                            doc_id, tmp_pdf, chunks_dir, ddir.exists(), clear_chunks=True
                        )
                        return

                    chunk_doc.save(chunk_tmp, garbage=2, deflate=True)
                finally:
                    chunk_doc.close()

                if cancel_event.is_set() or not ddir.exists():
                    chunk_tmp.unlink(missing_ok=True)
                    self._abort_cleanup(doc_id, tmp_pdf, chunks_dir, ddir.exists(), clear_chunks=True)
                    return

                os.replace(chunk_tmp, chunk_path)
                gc.collect()

            src_doc.close()
            src_doc = None

            if cancel_event.is_set() or not ddir.exists():
                self._abort_cleanup(doc_id, tmp_pdf, chunks_dir, ddir.exists(), clear_chunks=True)
                return

            # Merge completed chunks into final searchable PDF
            merged = fitz.open()
            try:
                for cpath in chunk_paths:
                    with fitz.open(cpath) as part:
                        merged.insert_pdf(part)
                merged.save(tmp_pdf, garbage=3, deflate=True)
            finally:
                merged.close()

            if cancel_event.is_set() or not ddir.exists():
                self._abort_cleanup(doc_id, tmp_pdf, chunks_dir, ddir.exists(), clear_chunks=True)
                return

            os.replace(tmp_pdf, final_pdf)
            shutil.rmtree(chunks_dir, ignore_errors=True)
            self.repo.update_ocr_state(
                doc_id,
                status="completed",
                processed_pages=total_pages,
                ocr_pages_done=ocr_pages_done,
                error=None,
                has_ocr_pdf=True,
            )
            self.repo.touch_session(session_id)
        except Exception as exc:
            tmp_pdf.unlink(missing_ok=True)
            if ddir.exists():
                # Keep completed chunks on disk so clicking "Tentar novamente" resumes where it left off
                self.repo.update_ocr_state(
                    doc_id,
                    status="failed",
                    error=f"Falha ao executar OCR (o progresso em lotes foi salvo; clique em Tentar novamente para continuar): {exc}",
                )
        finally:
            if src_doc is not None:
                src_doc.close()
            gc.collect()

    def _abort_cleanup(
        self, doc_id: str, tmp_pdf, chunks_dir, session_exists: bool, clear_chunks: bool = False
    ) -> None:
        tmp_pdf.unlink(missing_ok=True)
        if clear_chunks and chunks_dir.exists():
            shutil.rmtree(chunks_dir, ignore_errors=True)
        if session_exists:
            self.repo.update_ocr_state(doc_id, status="cancelled")
