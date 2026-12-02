---
name: verify-local-stack
description: >-
  Runs full local verification of AutosOCR on Windows: backend pytest suite,
  frontend TypeScript/Vite build, Electron updater unit check, icon asset checks,
  and optional Docker Compose health + /version probe. Use before releasing or
  after major changes.
---

# Verify Local Stack — AutosOCR

Run these verification checks from `C:\Users\bruno\projetos\autos-ocr`:

## 1. Backend Unit & Integration Tests
```powershell
cd C:\Users\bruno\projetos\autos-ocr\backend
.\.venv\Scripts\pytest.exe tests -v
```
Expected: all tests pass (`26+ passed`, `0 failed`).

## 2. Frontend Typecheck & Production Build
```powershell
npm --prefix C:\Users\bruno\projetos\autos-ocr\frontend run build
```
Expected: `tsc --noEmit` and `vite build` exit with code `0` (and `dist/favicon.ico`, `dist/icon-192.png` exist).

## 3. Electron Updater SemVer & Assets Check
```powershell
node -e "const u = require('C:/Users/bruno/projetos/autos-ocr/electron/updater.js'); console.assert(u.isNewerVersion('v2.2.0', '2.1.0') === true); console.assert(u.isNewerVersion('2.1.0', '2.1.0') === false); console.log('UPDATER_OK');"
Test-Path C:\Users\bruno\projetos\autos-ocr\electron\build\icon.ico
Test-Path C:\Users\bruno\projetos\autos-ocr\desktop\icon.ico
```
Expected: `UPDATER_OK` and `True` for both icon paths.

## 4. Local Docker Fullstack Smoke Test (requires Docker Desktop running)
```powershell
docker compose -f C:\Users\bruno\projetos\autos-ocr\docker-compose.yml up --build -d
Invoke-RestMethod http://localhost:8000/api/health
Invoke-RestMethod http://localhost:8000/version | ConvertTo-Json
```
Expected: `status: ok` and valid JSON version payload with `ocr_dpi: 150` and `ocr_chunk_size: 50`.
