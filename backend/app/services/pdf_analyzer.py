from pathlib import Path
import re

import fitz

from app.domain.exceptions import InvalidPdfError
from app.domain.models import PdfAnalysis

TEXT_CHAR_THRESHOLD = 20
SCANNED_IMAGE_COVERAGE_THRESHOLD = 0.45
SCANNED_IMAGE_MAX_CLEAN_TEXT = 400

# Common Brazilian court digital-signature / e-SAJ / PJe margin stamps
_COURT_STAMP_PATTERNS = (
    re.compile(
        r"Para\s+conferir\s+o\s+original.*?c[oó]digo\s+[A-Za-z0-9\-/]+\.?",
        re.IGNORECASE | re.DOTALL,
    ),
    re.compile(
        r"Este\s+documento\s+[eé]\s+c[oó]pia\s+do\s+original.*?(?:fls\.?\s*\d+|$)",
        re.IGNORECASE | re.DOTALL,
    ),
    re.compile(
        r"Assinado\s+(?:digitalmente|eletronicamente)\s+por\s+[^\n]+",
        re.IGNORECASE,
    ),
    re.compile(
        r"N[uú]mero\s+do\s+documento\s*:\s*[A-Za-z0-9\-]+",
        re.IGNORECASE,
    ),
    re.compile(r"\bfls?\.?\s*\d+\b", re.IGNORECASE),
    re.compile(r"https?://\S+", re.IGNORECASE),
)


def strip_court_stamp_text(raw_text: str) -> str:
    cleaned = raw_text
    for pattern in _COURT_STAMP_PATTERNS:
        cleaned = pattern.sub(" ", cleaned)
    return " ".join(cleaned.split()).strip()


def max_image_coverage_ratio(page: fitz.Page) -> float:
    page_area = page.rect.get_area()
    if page_area <= 0:
        return 0.0
    max_ratio = 0.0
    for info in page.get_image_info(xrefs=False):
        bbox = info.get("bbox")
        if not bbox or len(bbox) != 4:
            continue
        rect = fitz.Rect(bbox) & page.rect
        if rect.is_empty:
            continue
        ratio = rect.get_area() / page_area
        if ratio > max_ratio:
            max_ratio = ratio
    return min(1.0, max_ratio)


def page_needs_ocr(page: fitz.Page) -> bool:
    """Return True if a page is scanned (no meaningful text, or full-page scan with only court stamps)."""
    raw_text = page.get_text("text").strip()
    cleaned = strip_court_stamp_text(raw_text)
    if len(cleaned) < TEXT_CHAR_THRESHOLD:
        return True
    if (
        max_image_coverage_ratio(page) >= SCANNED_IMAGE_COVERAGE_THRESHOLD
        and len(cleaned) < SCANNED_IMAGE_MAX_CLEAN_TEXT
    ):
        return True
    return False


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
            if page_needs_ocr(doc[idx]):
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
