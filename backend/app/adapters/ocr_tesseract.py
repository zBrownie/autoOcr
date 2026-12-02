import io

from PIL import Image
import pytesseract


class TesseractOcrEngine:
    """Default local OCR adapter using fast LSTM-only Tesseract (`por`)."""

    def ocr_page(self, image_png_bytes: bytes, lang: str = "por") -> bytes:
        with Image.open(io.BytesIO(image_png_bytes)) as img:
            pdf_bytes = pytesseract.image_to_pdf_or_hocr(
                img,
                lang=lang,
                extension="pdf",
                config="--oem 1 --psm 3",
            )
            return bytes(pdf_bytes)
