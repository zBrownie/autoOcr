# ==========================================
# Stage 1: Build Frontend (React + Vite)
# ==========================================
FROM node:22-slim AS frontend-build
WORKDIR /frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

# ==========================================
# Stage 2: Backend-Only Target (API + OCR)
# Use `--target backend-only` if hosting frontend separately (e.g. Vercel)
# ==========================================
FROM python:3.11-slim AS backend-only

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DATA_DIR=/data \
    MAX_UPLOAD_MB=100 \
    MIN_FREE_DISK_MB=500 \
    MAX_CONCURRENT_OCR_JOBS=1 \
    MAX_OCR_QUEUE=5 \
    SESSION_TTL_HOURS=24 \
    OCR_ENGINE=tesseract \
    OCR_LANGUAGE=por \
    OCR_DPI=150 \
    OCR_CHUNK_SIZE=50

RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-por \
    gosu \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY VERSION /app/VERSION
COPY backend/app ./app
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN useradd --create-home --uid 10001 appuser \
    && sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh \
    && chmod +x /usr/local/bin/docker-entrypoint.sh \
    && mkdir -p /data \
    && chown -R appuser:appuser /app /data

EXPOSE 8000
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["sh", "-c", "exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port ${PORT:-8000}"]

# ==========================================
# Stage 3: Fullstack Default Target (Render)
# Serves both /api/v1/* and the compiled React SPA
# ==========================================
FROM backend-only AS fullstack
COPY --chown=appuser:appuser --from=frontend-build /frontend/dist /app/static
ENV STATIC_DIR=/app/static
