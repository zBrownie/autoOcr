import io
from pathlib import Path
import sys

import fitz
from PIL import Image, ImageDraw
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))


@pytest.fixture
def temp_data_dir(tmp_path: Path) -> Path:
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir


def create_mixed_pdf(path: Path, text_pages: int = 2, image_pages: int = 2) -> Path:
    """Create a synthetic PDF with `text_pages` text pages followed by `image_pages` scanned image-only pages."""
    doc = fitz.open()
    try:
        for i in range(1, text_pages + 1):
            page = doc.new_page(width=595, height=842)
            page.insert_text(
                (72, 100),
                f"Autos do Processo Judicial - Folha {i} com texto extraivel suficiente para deteccao.",
                fontsize=12,
            )

        for j in range(1, image_pages + 1):
            page = doc.new_page(width=595, height=842)
            img = Image.new("RGB", (400, 120), color="white")
            draw = ImageDraw.Draw(img)
            draw.rectangle([10, 10, 390, 110], outline="black", width=2)
            draw.text((30, 50), f"Imagem escaneada {j}", fill="black")
            buf = io.BytesIO()
            img.save(buf, format="PNG")
            page.insert_image(fitz.Rect(72, 100, 472, 220), stream=buf.getvalue())

        path.parent.mkdir(parents=True, exist_ok=True)
        doc.save(path)
    finally:
        doc.close()
    return path
