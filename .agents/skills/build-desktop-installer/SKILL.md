---
name: build-desktop-installer
description: >-
  Builds the 100% self-contained Windows desktop installer (AutosOCR-Setup-X.Y.Z.exe)
  bundling the React frontend, Python FastAPI backend, PyMuPDF, and portable
  Tesseract 5.4 with Portuguese (por.traineddata) — without requiring admin/UAC.
  Use when generating or testing the Windows .exe locally.
---

# Build Desktop Installer (Windows)

Use this procedure to build the standalone `AutosOCR-Setup-<version>.exe` locally on Windows.

## 1. Ensure Portable Tesseract + Portuguese (`por`) Exists
Check if `desktop\tesseract\tesseract.exe` and `desktop\tesseract\tessdata\por.traineddata` exist:
```powershell
Test-Path C:\Users\bruno\projetos\autos-ocr\desktop\tesseract\tesseract.exe
Test-Path C:\Users\bruno\projetos\autos-ocr\desktop\tesseract\tessdata\por.traineddata
```

If missing, download and extract without Windows UAC (using Docker `debian:trixie-slim` + `p7zip-full`):
```powershell
$installer = "$env:TEMP\tesseract-setup.exe"
Invoke-WebRequest -Uri "https://github.com/UB-Mannheim/tesseract/releases/download/v5.4.0.20240606/tesseract-ocr-w64-setup-5.4.0.20240606.exe" -OutFile $installer
New-Item -ItemType Directory -Force desktop\tesseract\tessdata | Out-Null
docker run --rm -v "$($env:TEMP):/in:ro" -v "C:\Users\bruno\projetos\autos-ocr\desktop\tesseract:/out" debian:trixie-slim sh -c "apt-get update -qq && apt-get install -y -qq p7zip-full >/dev/null && 7z x -y -o/out /in/tesseract-setup.exe >/dev/null && rm -rf /out/'`$PLUGINSDIR'"
Invoke-WebRequest -Uri "https://github.com/tesseract-ocr/tessdata_fast/raw/main/por.traineddata" -OutFile "desktop\tesseract\tessdata\por.traineddata"
```

Verify `por` is listed:
```powershell
$env:TESSDATA_PREFIX = "C:\Users\bruno\projetos\autos-ocr\desktop\tesseract\tessdata"
& C:\Users\bruno\projetos\autos-ocr\desktop\tesseract\tesseract.exe --list-langs
```

## 2. Build the Standalone Backend Bundle (`dist-desktop\AutosOCR\`)
```powershell
powershell -ExecutionPolicy Bypass -File C:\Users\bruno\projetos\autos-ocr\desktop\build_windows.ps1
```
Verify output includes `Incluindo Tesseract portátil de desktop\tesseract\` and generates `dist-desktop\AutosOCR\AutosOCR.exe`.

## 3. Build the Electron NSIS Installer (`electron\dist\AutosOCR-Setup-*.exe`)
```powershell
npm --prefix C:\Users\bruno\projetos\autos-ocr\electron install
npm --prefix C:\Users\bruno\projetos\autos-ocr\electron run dist:win
```

## 4. Verify Output
Confirm `electron\dist\AutosOCR-Setup-<version>.exe` exists and check its size (~200 MB).
