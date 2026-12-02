import gc
import os
import threading

import fitz

from app.ports.ocr import OcrEngine
from app.ports.repository import SessionRepository
from app.ports.storage import FileStorage
from app.services.pdf_analyzer import TEXT_CHAR_THRESHOLD


class OcrService:
    """Page-by-page low-RAM smart OCR service decoupled from queue and HTTP."""

    def __init__(
        self,
        repo: SessionRepository,
        storage: FileStorage,
        engine: OcrEngine,
        lang: str = "por",
        dpi: int = 200,
    ) -> None:
        self.repo = repo
        self.storage = storage
        self.engine = engine
        self.lang = lang
        self.dpi = dpi

    def process_document(
        self,
        session_id: str,
        doc_id: str,
        cancel_event: threading.Event,
    ) -> None:
        original_pdf = self.storage.original_pdf_path(session_id)
        tmp_pdf = self.storage.ocr_tmp_path(session_id)
        final_pdf = self.storage.ocr_pdf_path(session_id)
        sdir = self.storage.session_dir(session_id)

        if not original_pdf.exists():
            self.repo.update_ocr_state(
                doc_id,
                status="failed",
                error="Arquivo original não encontrado.",
            )
            return

        if tmp_pdf.exists():
            tmp_pdf.unlink(missing_ok=True)

        self.repo.update_ocr_state(
            doc_id,
            status="running",
            processed_pages=0,
            ocr_pages_done=0,
            error=None,
        )

        ocr_pages_done = 0
        out_doc = fitz.open()
        src_doc = None
        try:
            src_doc = fitz.open(original_pdf)
            total_pages = len(src_doc)

            for idx in range(total_pages):
                if cancel_event.is_set() or not sdir.exists() or self.repo.get_document_for_session(session_id, doc_id) is None:
                    self._abort_cleanup(doc_id, tmp_pdf, sdir.exists())
                    return

                page = src_doc[idx]
                existing_text = page.get_text("text").strip()
                if len(existing_text) >= TEXT_CHAR_THRESHOLD:
                    out_doc.insert_pdf(src_doc, from_page=idx, to_page=idx)
                else:
                    pix = page.get_pixmap(dpi=self.dpi, colorspace=fitz.csGRAY)
                    png_bytes = pix.tobytes("png")
                    del pix

                    ocr_page_pdf_bytes = self.engine.ocr_page(png_bytes, lang=self.lang)
                    del png_bytes

                    if cancel_event.is_set() or not sdir.exists():
                        self._abort_cleanup(doc_id, tmp_pdf, sdir.exists())
                        return

                    with fitz.open(stream=ocr_page_pdf_bytes, filetype="pdf") as ocr_single:
                        out_doc.insert_pdf(ocr_single)
                    del ocr_page_pdf_bytes
                    ocr_pages_done += 1

                self.repo.update_ocr_state(
                    doc_id,
                    status="running",
                    processed_pages=idx + 1,
                    ocr_pages_done=ocr_pages_done,
                )

                if (idx + 1) % 25 == 0:
                    gc.collect()

            if cancel_event.is_set() or not sdir.exists():
                self._abort_cleanup(doc_id, tmp_pdf, sdir.exists())
                return

            out_doc.save(tmp_pdf, garbage=3, deflate=True)
            out_doc.close()
            out_doc = None
            src_doc.close()
            src_doc = None

            if cancel_event.is_set() or not sdir.exists():
                tmp_pdf.unlink(missing_ok=True)
                if sdir.exists():
                    self.repo.update_ocr_state(doc_id, status="cancelled")
                return

            os.replace(tmp_pdf, final_pdf)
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
            if sdir.exists():
                self.repo.update_ocr_state(
                    doc_id,
                    status="failed",
                    error=f"Falha ao executar OCR: {exc}",
                )
        finally:
            if out_doc is not None:
                out_doc.close()
            if src_doc is not None:
                src_doc.close()
            gc.collect()

    def _abort_cleanup(self, doc_id: str, tmp_pdf, session_exists: bool) -> None:
        tmp_pdf.unlink(missing_ok=True)
        if session_exists:
            self.repo.update_ocr_state(doc_id, status="cancelled")
