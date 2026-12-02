from pathlib import Path

import fitz

from app.domain.exceptions import InvalidPdfError
from app.domain.models import PdfAnalysis

TEXT_CHAR_THRESHOLD = 20


def analyze_pdf(pdf_path: Path) -> PdfAnalysis:
    """Inspect a PDF quickly and classify pages with extractable text vs. scanned images."""
    try:
        doc = fitz.open(pdf_path)
    except Exception as exc:
        raise InvalidPdfError(
            "Arquivo inválido ou corrompido. Envie um PDF legível."
        ) from exc

    try:
        if doc.needs_pass or doc.is_encrypted:
            raise InvalidPdfError(
                "Este PDF está protegido por senha. Remova a senha antes de enviar."
            )

        total_pages = len(doc)
        if total_pages == 0:
            raise InvalidPdfError("O PDF enviado não possui páginas.")

        scanned_indices: list[int] = []
        for idx in range(total_pages):
            text = doc[idx].get_text("text").strip()
            if len(text) < TEXT_CHAR_THRESHOLD:
                scanned_indices.append(idx)

        scanned_pages = len(scanned_indices)
        text_pages = total_pages - scanned_pages
        return PdfAnalysis(
            total_pages=total_pages,
            text_pages=text_pages,
            scanned_pages=scanned_pages,
            scanned_page_indices=scanned_indices,
        )
    finally:
        doc.close()
