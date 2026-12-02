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


def test_analyze_detects_esaj_stamped_scanned_page_as_scanned(tmp_path: Path) -> None:
    import io
    from PIL import Image

    pdf_path = tmp_path / "esaj_stamped.pdf"
    doc = fitz.open()
    try:
        # Page 1: Full-page scanned image + typical TJSP e-SAJ digital signature stamp (> 200 chars)
        p1 = doc.new_page(width=595, height=842)
        img = Image.new("RGB", (500, 700), color="white")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        p1.insert_image(fitz.Rect(20, 20, 575, 820), stream=buf.getvalue())
        p1.insert_text(
            (30, 810),
            "Para conferir o original, acesse o site https://esaj.tjsp.jus.br/pastadigital/pg/abrirConferenciaDocumento.do, "
            "informe o processo 0871630-17.1999.8.26.0100 e codigo 1A2B3C4D. Este documento e copia do original, "
            "assinado digitalmente por MAURICIO ANTONIO CARNEIRO, liberado nos autos em 20/10/2020. fls. 14",
            fontsize=8,
        )

        # Page 2: Real native text page with small court logo (< 5% area)
        p2 = doc.new_page(width=595, height=842)
        logo = Image.new("RGB", (60, 60), color="gray")
        lbuf = io.BytesIO()
        logo.save(lbuf, format="PNG")
        p2.insert_image(fitz.Rect(20, 20, 80, 80), stream=lbuf.getvalue())
        p2.insert_text(
            (72, 120),
            "SENTENCA DE HOMOLOGACAO DA PARTILHA. Vistos. Homologo por sentenca, para que produza "
            "seus juridicos e legais efeitos, a partilha amigavel apresentada as fls. 890/915 nestes autos "
            "de inventario dos bens deixados pelo falecimento de Fulano de Tal. Expeca-se formal de partilha "
            "e alvara judicial em favor dos herdeiros habilitados. Custas na forma da lei. P.R.I.C. "
            "Sao Paulo, 20 de outubro de 2008. Juiz de Direito.",
            fontsize=11,
        )
        doc.save(pdf_path)
    finally:
        doc.close()

    analysis = analyze_pdf(pdf_path)
    assert analysis.total_pages == 2
    assert analysis.scanned_pages == 1
    assert analysis.scanned_page_indices == [0]
    assert analysis.text_pages == 1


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
