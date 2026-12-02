import io

from PIL import Image
import pytesseract


class TesseractOcrEngine:
    """Default local OCR adapter using fast LSTM-only Tesseract (`por`)."""

    def __init__(self, timeout_seconds: int = 30) -> None:
        self.timeout_seconds = max(5, timeout_seconds)

    def ocr_page(self, image_png_bytes: bytes, lang: str = "por") -> bytes:
        with Image.open(io.BytesIO(image_png_bytes)) as img:
            pdf_bytes = pytesseract.image_to_pdf_or_hocr(
                img,
                lang=lang,
                extension="pdf",
                config="--oem 1 --psm 3",
                timeout=self.timeout_seconds,
            )
            return bytes(pdf_bytes)
