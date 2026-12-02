$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$FrontendDir = Join-Path $Root "frontend"
$BackendDir = Join-Path $Root "backend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$VenvPip = Join-Path $BackendDir ".venv\Scripts\pip.exe"
$DistOut = Join-Path $Root "dist-desktop"

Write-Host "==> 1/4 Compilando frontend React..." -ForegroundColor Cyan
npm --prefix $FrontendDir run build

Write-Host "==> 2/4 Garantindo PyInstaller na venv..." -ForegroundColor Cyan
& $VenvPip install --quiet pyinstaller

Write-Host "==> 3/4 Empacotando AutosOCR.exe..." -ForegroundColor Cyan
$AddDataArgs = @(
    "--add-data", "$($FrontendDir)\dist;static",
    "--add-data", "$($Root)\VERSION;."
)

$PortableTesseract = Join-Path $PSScriptRoot "tesseract"
if (Test-Path (Join-Path $PortableTesseract "tesseract.exe")) {
    Write-Host "    Incluindo Tesseract portátil de desktop\tesseract\" -ForegroundColor Green
    $AddDataArgs += @("--add-data", "$PortableTesseract;tesseract")
} else {
    Write-Host "    [Nota] Pasta desktop\tesseract\ não encontrada; o .exe usará o Tesseract instalado no Windows." -ForegroundColor Yellow
}

$IconPath = Join-Path $PSScriptRoot "icon.ico"
$IconArgs = @()
if (Test-Path $IconPath) {
    $IconArgs = @("--icon", $IconPath)
}

& $VenvPython -m PyInstaller `
    --noconfirm `
    --clean `
    --onedir `
    --name "AutosOCR" `
    --paths $BackendDir `
    --distpath $DistOut `
    --workpath (Join-Path $Root "build-desktop") `
    --specpath $PSScriptRoot `
    @IconArgs `
    @AddDataArgs `
    (Join-Path $PSScriptRoot "launcher.py")

Write-Host "==> 4/4 Concluído!" -ForegroundColor Green
Write-Host "Executável gerado em: $DistOut\AutosOCR\AutosOCR.exe"
