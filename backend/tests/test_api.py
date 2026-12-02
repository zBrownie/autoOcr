import io
from pathlib import Path
import time
import zipfile

from fastapi.testclient import TestClient
import fitz

from app.config import Settings
from app.main import create_app
from tests.conftest import create_mixed_pdf


class FastFakeOcrEngine:
    def ocr_page(self, image_png_bytes: bytes, lang: str = "por") -> bytes:
        doc = fitz.open()
        try:
            page = doc.new_page(width=595, height=842)
            page.insert_text(
                (72, 100),
                f"Sentenca homologatoria de partilha reconhecida via OCR ({lang}).",
                fontsize=12,
            )
            return doc.tobytes()
        finally:
            doc.close()


def _make_client(tmp_path: Path, **overrides) -> TestClient:
    settings = Settings(
        data_dir=tmp_path / "data",
        min_free_disk_mb=overrides.get("min_free_disk_mb", 1),
        rate_limit_sessions_per_hour=overrides.get("rate_limit_sessions_per_hour", 100),
        rate_limit_uploads_per_hour=overrides.get("rate_limit_uploads_per_hour", 100),
        max_ocr_queue=overrides.get("max_ocr_queue", 5),
        cleanup_interval_seconds=3600,
    )
    app = create_app(settings=settings, ocr_engine=FastFakeOcrEngine())
    return TestClient(app)


def test_health_and_session_creation_and_restore(tmp_path: Path) -> None:
    pdf_path = create_mixed_pdf(tmp_path / "autos.pdf", text_pages=2, image_pages=2)
    with _make_client(tmp_path) as client:
        assert client.get("/api/health").json() == {"status": "ok"}
        ver = client.get("/version")
        assert ver.status_code == 200
        ver_body = ver.json()
        assert ver_body["name"] == "AutosOCR"
        assert ver_body["version"] == "1.2.0"
        assert "commit" in ver_body

        sess = client.post("/api/v1/session").json()
        token = sess["token"]
        headers = {"X-Session-Token": token}

        with pdf_path.open("rb") as fh:
            up = client.post(
                "/api/v1/documents",
                headers=headers,
                files={"file": ("autos.pdf", fh, "application/pdf")},
            )
        assert up.status_code == 200
        doc = up.json()["document"]
        assert doc["total_pages"] == 4
        assert doc["text_pages"] == 2
        assert doc["scanned_pages"] == 2

        restored = client.get("/api/v1/session", headers=headers).json()
        assert restored["document"]["id"] == doc["id"]
        assert restored["document"]["filename"] == "autos.pdf"


def test_cross_session_isolation(tmp_path: Path) -> None:
    pdf_path = create_mixed_pdf(tmp_path / "sigiloso.pdf", text_pages=2, image_pages=0)
    with _make_client(tmp_path) as client:
        token_a = client.post("/api/v1/session").json()["token"]
        token_b = client.post("/api/v1/session").json()["token"]

        with pdf_path.open("rb") as fh:
            doc_id = client.post(
                "/api/v1/documents",
                headers={"X-Session-Token": token_a},
                files={"file": ("sigiloso.pdf", fh, "application/pdf")},
            ).json()["document"]["id"]

        headers_b = {"X-Session-Token": token_b}
        assert client.get(f"/api/v1/documents/{doc_id}/status", headers=headers_b).status_code == 404
        assert (
            client.post(
                f"/api/v1/documents/{doc_id}/split",
                headers=headers_b,
                json={"mode": "blocks", "block_size": 1},
            ).status_code
            == 404
        )
        assert (
            client.get(f"/api/v1/documents/{doc_id}/download/full-pdf", headers=headers_b).status_code
            == 404
        )
        assert client.delete(f"/api/v1/documents/{doc_id}", headers=headers_b).status_code == 404


def test_corrupted_pdf_upload_returns_400_and_leaves_no_files(tmp_path: Path) -> None:
    with _make_client(tmp_path) as client:
        token = client.post("/api/v1/session").json()["token"]
        res = client.post(
            "/api/v1/documents",
            headers={"X-Session-Token": token},
            files={"file": ("fake.pdf", io.BytesIO(b"not a pdf"), "application/pdf")},
        )
        assert res.status_code == 400
        assert "PDF" in res.json()["detail"] or "inválido" in res.json()["detail"]
        sess = client.get("/api/v1/session", headers={"X-Session-Token": token}).json()
        assert sess["document"] is None


def test_full_flow_upload_ocr_split_download_and_delete(tmp_path: Path) -> None:
    pdf_path = create_mixed_pdf(tmp_path / "processo.pdf", text_pages=2, image_pages=2)
    with _make_client(tmp_path) as client:
        token = client.post("/api/v1/session").json()["token"]
        headers = {"X-Session-Token": token}

        with pdf_path.open("rb") as fh:
            doc_id = client.post(
                "/api/v1/documents",
                headers=headers,
                files={"file": ("processo.pdf", fh, "application/pdf")},
            ).json()["document"]["id"]

        # Trigger OCR
        ocr_res = client.post(f"/api/v1/documents/{doc_id}/ocr", headers=headers)
        assert ocr_res.status_code == 200
        assert "estimated_remaining_seconds" in ocr_res.json()["document"]

        # Invalid OCR page range returns 400
        bad_ocr = client.post(
            f"/api/v1/documents/{doc_id}/ocr?start_page=4&end_page=2",
            headers=headers,
        )
        assert bad_ocr.status_code == 400

        # Poll until completed
        status = None
        for _ in range(50):
            status = client.get(f"/api/v1/documents/{doc_id}/status", headers=headers).json()
            if status["document"]["ocr_status"] == "completed":
                break
            time.sleep(0.05)
        assert status is not None
        assert status["document"]["ocr_status"] == "completed"
        assert status["document"]["has_ocr_pdf"] is True

        # Split by manual ranges
        split_res = client.post(
            f"/api/v1/documents/{doc_id}/split",
            headers=headers,
            json={"mode": "ranges", "ranges": "1-2, 3-4"},
        )
        assert split_res.status_code == 200
        splits = split_res.json()["splits"]
        assert len(splits) == 2

        # Download split PDF & TXT (verify OCR text present on part 2)
        p2_pdf = client.get(f"/api/v1/documents/{doc_id}/splits/2/pdf", headers=headers)
        assert p2_pdf.status_code == 200
        assert p2_pdf.content.startswith(b"%PDF")

        p2_txt = client.get(f"/api/v1/documents/{doc_id}/splits/2/txt", headers=headers)
        assert p2_txt.status_code == 200
        assert "=== PÁGINA 3 ===" in p2_txt.text
        assert "Sentenca homologatoria" in p2_txt.text

        # Download ZIP
        zip_res = client.get(f"/api/v1/documents/{doc_id}/download/zip?include_txt=true", headers=headers)
        assert zip_res.status_code == 200
        with zipfile.ZipFile(io.BytesIO(zip_res.content), "r") as zf:
            assert len(zf.namelist()) == 4

        # Delete immediately
        del_res = client.delete(f"/api/v1/documents/{doc_id}", headers=headers)
        assert del_res.status_code == 200
        assert del_res.json()["deleted"] is True

        # Confirm gone
        assert client.get(f"/api/v1/documents/{doc_id}/download/full-pdf", headers=headers).status_code == 404
        assert client.get("/api/v1/session", headers=headers).json()["document"] is None


def test_malformed_ranges_and_multiple_documents_in_session(tmp_path: Path) -> None:
    pdf1 = create_mixed_pdf(tmp_path / "doc1.pdf", text_pages=3, image_pages=0)
    pdf2 = create_mixed_pdf(tmp_path / "doc2.pdf", text_pages=2, image_pages=0)
    with _make_client(tmp_path) as client:
        token = client.post("/api/v1/session").json()["token"]
        headers = {"X-Session-Token": token}

        with pdf1.open("rb") as fh:
            doc1_id = client.post(
                "/api/v1/documents",
                headers=headers,
                files={"file": ("doc1.pdf", fh, "application/pdf")},
            ).json()["document"]["id"]

        bad_split = client.post(
            f"/api/v1/documents/{doc1_id}/split",
            headers=headers,
            json={"mode": "ranges", "ranges": "0-5"},
        )
        assert bad_split.status_code == 400

        # Upload a second PDF in the same session: both coexist
        with pdf2.open("rb") as fh:
            up2 = client.post(
                "/api/v1/documents",
                headers=headers,
                files={"file": ("doc2.pdf", fh, "application/pdf")},
            ).json()
            doc2_id = up2["document"]["id"]

        assert doc2_id != doc1_id
        assert len(up2["documents"]) == 2
        assert client.get(f"/api/v1/documents/{doc1_id}/status", headers=headers).status_code == 200
        assert client.get(f"/api/v1/documents/{doc2_id}/status", headers=headers).status_code == 200

        # Deleting doc1 preserves doc2
        assert client.delete(f"/api/v1/documents/{doc1_id}", headers=headers).status_code == 200
        assert client.get(f"/api/v1/documents/{doc1_id}/status", headers=headers).status_code == 404
        assert client.get(f"/api/v1/documents/{doc2_id}/status", headers=headers).status_code == 200


def test_disk_full_returns_503_and_rate_limit_returns_429(tmp_path: Path) -> None:
    pdf_path = create_mixed_pdf(tmp_path / "small.pdf", text_pages=1, image_pages=0)
    with _make_client(tmp_path, min_free_disk_mb=999_999_999) as client:
        token = client.post("/api/v1/session").json()["token"]
        with pdf_path.open("rb") as fh:
            res = client.post(
                "/api/v1/documents",
                headers={"X-Session-Token": token},
                files={"file": ("small.pdf", fh, "application/pdf")},
            )
        assert res.status_code == 503

    with _make_client(tmp_path, rate_limit_sessions_per_hour=2) as client:
        headers = {"X-Forwarded-For": "203.0.113.10"}
        assert client.post("/api/v1/session", headers=headers).status_code == 200
        assert client.post("/api/v1/session", headers=headers).status_code == 200
        assert client.post("/api/v1/session", headers=headers).status_code == 429
