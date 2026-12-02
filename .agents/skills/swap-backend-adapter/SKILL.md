---
name: swap-backend-adapter
description: >-
  Guides adding or swapping a backend infrastructure adapter (OcrEngine, FileStorage,
  SessionRepository, or JobQueue) using the project's Ports & Adapters architecture
  without modifying domain or service business logic. Use when migrating to RapidOCR,
  cloud OCR, PostgreSQL, S3/R2, or Redis/Celery.
---

# Swap Backend Adapter (Ports & Adapters)

AutosOCR's backend isolates infrastructure behind four `Protocol` ports in `backend/app/ports/`:

| Port | File | Current Adapter | Common Future Swaps |
|---|---|---|---|
| `OcrEngine` | `ports/ocr.py` | `adapters/ocr_tesseract.py` | RapidOCR/ONNX, PaddleOCR, Mistral/Google Document AI |
| `FileStorage` | `ports/storage.py` | `adapters/storage_local.py` | S3, Cloudflare R2, Backblaze B2 |
| `SessionRepository` | `ports/repository.py` | `adapters/repo_sqlite.py` | PostgreSQL (Render Managed Postgres) |
| `JobQueue` | `ports/queue.py` | `adapters/queue_inprocess.py` | Redis + Celery / RQ worker |

## Procedure
1. **Read the target port** in `backend/app/ports/<port>.py` and match every method signature and return type exactly.
2. **Create the new adapter** in `backend/app/adapters/<port>_<impl>.py` implementing all methods of the protocol. Do not import FastAPI or change `services/`.
3. **Add configuration selector** in `backend/app/config.py` (env var with sensible default keeping existing behavior unchanged).
4. **Wire in Composition Root** (`backend/app/container.py`) based on `Settings`.
5. **Write contract tests** in `backend/tests/` verifying the new adapter satisfies all behavioral expectations (isolation, atomic writes, cancellation, TTL cleanup).
6. **Run the full test suite:**
   ```powershell
   cd backend
   .\.venv\Scripts\pytest.exe tests -v
   ```
