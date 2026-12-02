---
name: verify-local-stack
description: >-
  Runs full local verification of AutosOCR on Windows: backend pytest suite,
  frontend TypeScript/Vite build, Electron updater unit check, and optional Docker
  Compose health + /version probe. Use before releasing or after major changes.
---

# Verify Local Stack — AutosOCR

Run these verification checks from `C:\Users\bruno\projetos\autos-ocr`:

## 1. Backend Unit & Integration Tests
```powershell
cd C:\Users\bruno\projetos\autos-ocr\backend
.\.venv\Scripts\pytest.exe tests -v
```
Expected: all tests pass (`0 failed`).

## 2. Frontend Typecheck & Production Build
```powershell
npm --prefix C:\Users\bruno\projetos\autos-ocr\frontend run build
```
Expected: `tsc --noEmit` and `vite build` exit with code `0`.

## 3. Electron Updater SemVer Check
```powershell
node -e "const u = require('C:/Users/bruno/projetos/autos-ocr/electron/updater.js'); console.assert(u.isNewerVersion('v2.1.0', '2.0.0') === true); console.assert(u.isNewerVersion('2.0.0', '2.0.0') === false); console.log('UPDATER_OK');"
```
Expected: `UPDATER_OK`.

## 4. Local Docker Fullstack Smoke Test (requires Docker Desktop running)
```powershell
docker compose -f C:\Users\bruno\projetos\autos-ocr\docker-compose.yml up --build -d
Invoke-RestMethod http://localhost:8000/api/health
Invoke-RestMethod http://localhost:8000/version | ConvertTo-Json
```
Expected: `status: ok` and valid JSON version payload with `ocr_dpi: 150` and `ocr_chunk_size: 50`.
