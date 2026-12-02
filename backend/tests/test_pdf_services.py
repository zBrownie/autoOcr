from pathlib import Path
import zipfile

import fitz
import pytest

from app.domain.exceptions import InvalidPdfError, RangeValidationError
from app.services.pdf_analyzer import analyze_pdf
from app.services.pdf_splitter import (
    build_fixed_block_ranges,
    build_zip_archive,
    extract_full_text,
    parse_manual_ranges,
    split_pdf,
)
from tests.conftest import create_mixed_pdf


def test_analyze_mixed_pdf(tmp_path: Path) -> None:
    pdf_path = create_mixed_pdf(tmp_path / "autos.pdf", text_pages=3, image_pages=2)
    analysis = analyze_pdf(pdf_path)

    assert analysis.total_pages == 5
    assert analysis.text_pages == 3
    assert analysis.scanned_pages == 2
    assert analysis.scanned_page_indices == [3, 4]


def test_analyze_corrupted_and_encrypted_pdf_raises(tmp_path: Path) -> None:
    bad_file = tmp_path / "corrupt.pdf"
    bad_file.write_bytes(b"not a pdf at all")
    with pytest.raises(InvalidPdfError):
        analyze_pdf(bad_file)

    plain = create_mixed_pdf(tmp_path / "plain.pdf", text_pages=1, image_pages=0)
    enc = tmp_path / "encrypted.pdf"
    doc = fitz.open(plain)
    try:
        doc.save(enc, encryption=fitz.PDF_ENCRYPT_AES_256, user_pw="segredo", owner_pw="dono")
    finally:
        doc.close()

    with pytest.raises(InvalidPdfError):
        analyze_pdf(enc)


def test_parse_manual_ranges_valid_and_invalid() -> None:
    assert parse_manual_ranges("1-2, 3-5", total_pages=5) == [(1, 2), (3, 5)]
    assert parse_manual_ranges("1, 3-4, 5", total_pages=5) == [(1, 1), (3, 4), (5, 5)]

    for bad in ("", "   ", "0-2", "4-2", "1-99", "abc", "1-2-3"):
        with pytest.raises(RangeValidationError):
            parse_manual_ranges(bad, total_pages=5)


def test_build_fixed_block_ranges() -> None:
    assert build_fixed_block_ranges(block_size=2, total_pages=5) == [(1, 2), (3, 4), (5, 5)]
    assert build_fixed_block_ranges(block_size=150, total_pages=10) == [(1, 10)]
    with pytest.raises(RangeValidationError):
        build_fixed_block_ranges(block_size=0, total_pages=5)


def test_split_pdf_creates_pdfs_txts_with_page_markers_and_zip(tmp_path: Path) -> None:
    pdf_path = create_mixed_pdf(tmp_path / "autos.pdf", text_pages=3, image_pages=1)
    out_dir = tmp_path / "splits"

    parts = split_pdf(pdf_path, out_dir, ranges=[(1, 2), (3, 4)])
    assert len(parts) == 2

    part1_pdf = out_dir / parts[0]["pdf_filename"]
    part1_txt = out_dir / parts[0]["txt_filename"]
    assert part1_pdf.exists()
    assert part1_txt.exists()

    with fitz.open(part1_pdf) as d:
        assert len(d) == 2

    txt_content = part1_txt.read_text(encoding="utf-8")
    assert "=== PÁGINA 1 ===" in txt_content
    assert "=== PÁGINA 2 ===" in txt_content
    assert "Folha 1" in txt_content

    full_txt = extract_full_text(pdf_path)
    assert "=== PÁGINA 3 ===" in full_txt

    zip_path = build_zip_archive(
        out_dir,
        [parts[0]["pdf_filename"], parts[1]["pdf_filename"]],
        out_dir / "partes.zip",
    )
    with zipfile.ZipFile(zip_path, "r") as zf:
        assert set(zf.namelist()) == {parts[0]["pdf_filename"], parts[1]["pdf_filename"]}
