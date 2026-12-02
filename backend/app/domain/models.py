from dataclasses import dataclass


@dataclass(frozen=True)
class PdfAnalysis:
    total_pages: int
    text_pages: int
    scanned_pages: int
    scanned_page_indices: list[int]
