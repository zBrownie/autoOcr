from typing import Protocol


class OcrEngine(Protocol):
    def ocr_page(self, image_png_bytes: bytes, lang: str = "por") -> bytes:
        """Run OCR on a single PNG-encoded page image and return single-page searchable PDF bytes."""
        ...
