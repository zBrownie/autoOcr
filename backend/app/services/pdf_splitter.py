from collections.abc import Callable
from pathlib import Path
import re
import shutil
from typing import Any
import zipfile

import fitz

from app.domain.exceptions import DiskFullError, RangeValidationError

_SINGLE_OR_RANGE_RE = re.compile(r"^(\d+)(?:\s*-\s*(\d+))?$")
MAX_SPLIT_PARTS = 50


def parse_manual_ranges(spec: str, total_pages: int) -> list[tuple[int, int]]:
    """Parse 1-based inclusive page ranges like '1-292, 293-500, 501'."""
    if not spec or not spec.strip():
        raise RangeValidationError("Informe ao menos um intervalo de páginas (ex.: 1-150, 151-300).")

    ranges: list[tuple[int, int]] = []
    seen: set[tuple[int, int]] = set()
    tokens = [part.strip() for part in spec.split(",") if part.strip()]
    if not tokens:
        raise RangeValidationError("Informe ao menos um intervalo de páginas válido.")
    if len(tokens) > MAX_SPLIT_PARTS:
        raise RangeValidationError(
            f"Máximo de {MAX_SPLIT_PARTS} intervalos permitidos por divisão."
        )

    total_output_pages = 0
    max_output_pages = max(total_pages * 2, total_pages + 50)

    for token in tokens:
        match = _SINGLE_OR_RANGE_RE.match(token)
        if not match:
            raise RangeValidationError(
                f"Intervalo inválido: '{token}'. Use o formato '1-150, 151-300'."
            )
        start = int(match.group(1))
        end = int(match.group(2)) if match.group(2) is not None else start

        if start < 1:
            raise RangeValidationError(f"Página inicial inválida em '{token}': deve ser >= 1.")
        if start > end:
            raise RangeValidationError(
                f"Intervalo invertido em '{token}': a página inicial deve ser menor ou igual à final."
            )
        if end > total_pages:
            raise RangeValidationError(
                f"Intervalo '{token}' excede o total de páginas do documento ({total_pages})."
            )
        pair = (start, end)
        if pair in seen:
            raise RangeValidationError(f"Intervalo duplicado: '{token}'.")
        seen.add(pair)
        total_output_pages += end - start + 1
        if total_output_pages > max_output_pages:
            raise RangeValidationError(
                "Os intervalos informados excedem o limite máximo de páginas geradas por divisão."
            )
        ranges.append(pair)

    return ranges


def build_fixed_block_ranges(block_size: int, total_pages: int) -> list[tuple[int, int]]:
    if block_size < 1:
        raise RangeValidationError("O tamanho do bloco deve ser de pelo menos 1 página.")
    if total_pages < 1:
        raise RangeValidationError("O documento não possui páginas para dividir.")

    ranges: list[tuple[int, int]] = []
    start = 1
    while start <= total_pages:
        end = min(start + block_size - 1, total_pages)
        ranges.append((start, end))
        start = end + 1
    return ranges


def _extract_pages_text(doc: fitz.Document, start_idx: int, end_idx: int) -> str:
    chunks: list[str] = []
    for idx in range(start_idx, end_idx + 1):
        page_num = idx + 1
        page_text = doc[idx].get_text("text").strip()
        chunks.append(f"=== PÁGINA {page_num} ===\n{page_text}\n")
    return "\n".join(chunks)


def extract_full_text(source_pdf: Path) -> str:
    with fitz.open(source_pdf) as doc:
        if len(doc) == 0:
            return ""
        return _extract_pages_text(doc, 0, len(doc) - 1)


def split_pdf(
    source_pdf: Path,
    output_dir: Path,
    ranges: list[tuple[int, int]],
    check_disk_space: Callable[[], bool] | None = None,
) -> list[dict[str, Any]]:
    """Split source PDF into PDF + TXT pairs with page markers."""
    if len(ranges) > MAX_SPLIT_PARTS:
        raise RangeValidationError(
            f"Máximo de {MAX_SPLIT_PARTS} partes permitidas por divisão."
        )
    if output_dir.exists():
        shutil.rmtree(output_dir, ignore_errors=True)
    output_dir.mkdir(parents=True, exist_ok=True)

    results: list[dict[str, Any]] = []
    with fitz.open(source_pdf) as src:
        for idx, (start_page, end_page) in enumerate(ranges, start=1):
            if check_disk_space is not None and not check_disk_space():
                raise DiskFullError(
                    "Servidor temporariamente sem espaço em disco. Tente novamente mais tarde."
                )
            base_name = f"parte_{idx:02d}_p{start_page}-{end_page}"
            pdf_filename = f"{base_name}.pdf"
            txt_filename = f"{base_name}.txt"
            pdf_out = output_dir / pdf_filename
            txt_out = output_dir / txt_filename

            part_doc = fitz.open()
            try:
                part_doc.insert_pdf(src, from_page=start_page - 1, to_page=end_page - 1)
                part_doc.save(pdf_out, garbage=3, deflate=True)
            finally:
                part_doc.close()

            txt_content = _extract_pages_text(src, start_page - 1, end_page - 1)
            txt_out.write_text(txt_content, encoding="utf-8")

            results.append(
                {
                    "part_index": idx,
                    "start_page": start_page,
                    "end_page": end_page,
                    "pdf_filename": pdf_filename,
                    "txt_filename": txt_filename,
                    "pdf_size_bytes": pdf_out.stat().st_size,
                    "txt_size_bytes": txt_out.stat().st_size,
                }
            )
    return results


def build_zip_archive(output_dir: Path, filenames: list[str], zip_path: Path) -> Path:
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name in filenames:
            file_path = output_dir / name
            if file_path.exists():
                zf.write(file_path, arcname=name)
    return zip_path
