import re
from typing import Any, Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from app.api.rate_limit import SlidingWindowRateLimiter
from app.container import AppContainer
from app.domain.exceptions import (
    DiskFullError,
    InvalidPdfError,
    NotFoundError,
    QueueFullError,
    RangeValidationError,
)
from app.services.document_service import create_temp_upload_path


class SplitRequest(BaseModel):
    mode: Literal["blocks", "ranges"]
    block_size: int | None = None
    ranges: str | None = None


def _build_content_disposition(filename: str) -> str:
    safe_ascii = re.sub(r"[^A-Za-z0-9._-]", "_", filename).strip("._") or "processo.txt"
    encoded = quote(filename, safe="")
    return f"attachment; filename=\"{safe_ascii}\"; filename*=utf-8''{encoded}"


def build_v1_router(container: AppContainer) -> APIRouter:
    router = APIRouter(prefix="/api/v1", tags=["v1"])
    session_limiter = SlidingWindowRateLimiter(
        max_requests=container.settings.rate_limit_sessions_per_hour,
        trusted_proxies=container.settings.trusted_proxies,
    )
    upload_limiter = SlidingWindowRateLimiter(
        max_requests=container.settings.rate_limit_uploads_per_hour,
        trusted_proxies=container.settings.trusted_proxies,
    )

    def require_session(
        x_session_token: str | None = Header(default=None, alias="X-Session-Token"),
    ) -> dict[str, Any]:
        if not x_session_token:
            raise HTTPException(status_code=401, detail="Sessão não informada.")
        session = container.repo.get_session_by_token(x_session_token)
        if session is None:
            raise HTTPException(
                status_code=401,
                detail="Sessão expirada ou inválida. Uma nova sessão será iniciada.",
            )
        return session

    @router.post("/session")
    def create_session(request: Request) -> dict[str, Any]:
        session_limiter.check(request)
        session = container.repo.create_session()
        return {
            "token": session["token"],
            "expires_at": session["expires_at"],
            "document": None,
            "documents": [],
            "splits": [],
        }

    @router.get("/session")
    def get_session(session: dict[str, Any] = Depends(require_session)) -> dict[str, Any]:
        docs = container.repo.list_documents_for_session(session["id"])
        doc = docs[0] if docs else None
        splits = container.repo.get_splits(doc["id"]) if doc else []
        return {
            "expires_at": session["expires_at"],
            "document": doc,
            "documents": docs,
            "splits": splits,
        }

    @router.post("/documents")
    async def upload_document(
        request: Request,
        file: UploadFile = File(...),
        session: dict[str, Any] = Depends(require_session),
    ) -> dict[str, Any]:
        upload_limiter.check(request)

        if not container.storage.has_enough_disk_space(container.settings.min_free_disk_mb):
            raise HTTPException(
                status_code=503,
                detail="Servidor temporariamente cheio, tente novamente em alguns minutos.",
            )

        temp_path = create_temp_upload_path(container.settings.data_dir)
        total_bytes = 0
        max_bytes = container.settings.max_upload_bytes
        try:
            with temp_path.open("wb") as out_fh:
                while True:
                    chunk = await file.read(1024 * 1024)
                    if not chunk:
                        break
                    total_bytes += len(chunk)
                    if total_bytes > max_bytes:
                        raise HTTPException(
                            status_code=413,
                            detail=f"O arquivo excede o limite de {container.settings.max_upload_mb} MB.",
                        )
                    out_fh.write(chunk)

            if total_bytes == 0:
                raise HTTPException(status_code=400, detail="O arquivo enviado está vazio.")

            doc = await run_in_threadpool(
                container.documents.register_uploaded_pdf,
                session_id=session["id"],
                filename=file.filename or "processo.pdf",
                temp_pdf_path=temp_path,
                size_bytes=total_bytes,
            )
            updated_session = container.repo.get_session_by_token(
                request.headers.get("X-Session-Token", "")
            )
            docs = container.repo.list_documents_for_session(session["id"])
            return {
                "expires_at": updated_session["expires_at"] if updated_session else session["expires_at"],
                "document": doc,
                "documents": docs,
                "splits": [],
            }
        except HTTPException:
            temp_path.unlink(missing_ok=True)
            raise
        except InvalidPdfError as exc:
            temp_path.unlink(missing_ok=True)
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except DiskFullError as exc:
            temp_path.unlink(missing_ok=True)
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        except Exception as exc:
            temp_path.unlink(missing_ok=True)
            raise HTTPException(
                status_code=500, detail="Erro interno ao processar upload."
            ) from exc
        except BaseException:
            temp_path.unlink(missing_ok=True)
            raise

    @router.post("/documents/{doc_id}/ocr")
    def start_ocr(
        doc_id: str,
        request: Request,
        force_ocr: bool = Query(default=False),
        start_page: int | None = Query(default=None),
        end_page: int | None = Query(default=None),
        session: dict[str, Any] = Depends(require_session),
    ) -> dict[str, Any]:
        try:
            doc = container.documents.start_ocr(
                session["id"],
                doc_id,
                force_ocr=force_ocr,
                start_page=start_page,
                end_page=end_page,
            )
            updated = container.repo.get_session_by_token(
                request.headers.get("X-Session-Token", "")
            )
            return {
                "expires_at": updated["expires_at"] if updated else session["expires_at"],
                "document": doc,
            }
        except NotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except RangeValidationError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except (DiskFullError, QueueFullError) as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

    @router.post("/documents/{doc_id}/ocr/cancel")
    def cancel_ocr(
        doc_id: str,
        session: dict[str, Any] = Depends(require_session),
    ) -> dict[str, Any]:
        try:
            doc = container.documents.cancel_ocr(session["id"], doc_id)
            return {"document": doc}
        except NotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @router.get("/documents/{doc_id}/status")
    def get_status(
        doc_id: str,
        session: dict[str, Any] = Depends(require_session),
    ) -> dict[str, Any]:
        doc = container.repo.get_document_for_session(session["id"], doc_id)
        if doc is None:
            raise HTTPException(status_code=404, detail="Documento não encontrado nesta sessão.")
        splits = container.repo.get_splits(doc["id"])
        return {
            "expires_at": session["expires_at"],
            "document": doc,
            "splits": splits,
        }

    @router.post("/documents/{doc_id}/split")
    def split_document(
        doc_id: str,
        payload: SplitRequest,
        request: Request,
        session: dict[str, Any] = Depends(require_session),
    ) -> dict[str, Any]:
        try:
            splits = container.documents.split_document(
                session_id=session["id"],
                doc_id=doc_id,
                mode=payload.mode,
                block_size=payload.block_size,
                ranges_spec=payload.ranges,
            )
            updated = container.repo.get_session_by_token(
                request.headers.get("X-Session-Token", "")
            )
            return {
                "expires_at": updated["expires_at"] if updated else session["expires_at"],
                "splits": splits,
            }
        except NotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except (RangeValidationError, InvalidPdfError) as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except DiskFullError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

    @router.get("/documents/{doc_id}/download/full-pdf")
    def download_full_pdf(
        doc_id: str,
        session: dict[str, Any] = Depends(require_session),
    ) -> FileResponse:
        try:
            path, filename = container.documents.get_full_pdf_path(session["id"], doc_id)
            return FileResponse(path=path, media_type="application/pdf", filename=filename)
        except NotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @router.get("/documents/{doc_id}/download/full-txt")
    def download_full_txt(
        doc_id: str,
        session: dict[str, Any] = Depends(require_session),
    ) -> PlainTextResponse:
        try:
            text, filename = container.documents.get_full_text(session["id"], doc_id)
            return PlainTextResponse(
                content=text,
                media_type="text/plain; charset=utf-8",
                headers={"Content-Disposition": _build_content_disposition(filename)},
            )
        except NotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @router.get("/documents/{doc_id}/download/zip")
    def download_zip(
        doc_id: str,
        include_txt: bool = Query(default=False),
        session: dict[str, Any] = Depends(require_session),
    ) -> FileResponse:
        try:
            path, filename = container.documents.build_splits_zip(
                session["id"], doc_id, include_txt=include_txt
            )
            return FileResponse(path=path, media_type="application/zip", filename=filename)
        except NotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @router.get("/documents/{doc_id}/splits/{part_index}/pdf")
    def download_split_pdf(
        doc_id: str,
        part_index: int,
        session: dict[str, Any] = Depends(require_session),
    ) -> FileResponse:
        try:
            path, filename = container.documents.get_split_file(
                session["id"], doc_id, part_index, kind="pdf"
            )
            return FileResponse(path=path, media_type="application/pdf", filename=filename)
        except NotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @router.get("/documents/{doc_id}/splits/{part_index}/txt")
    def download_split_txt(
        doc_id: str,
        part_index: int,
        session: dict[str, Any] = Depends(require_session),
    ) -> FileResponse:
        try:
            path, filename = container.documents.get_split_file(
                session["id"], doc_id, part_index, kind="txt"
            )
            return FileResponse(
                path=path, media_type="text/plain; charset=utf-8", filename=filename
            )
        except NotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    @router.delete("/documents/{doc_id}")
    def delete_document(
        doc_id: str,
        session: dict[str, Any] = Depends(require_session),
    ) -> dict[str, bool]:
        try:
            container.documents.delete_document(session["id"], doc_id)
            return {"deleted": True}
        except NotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    return router
