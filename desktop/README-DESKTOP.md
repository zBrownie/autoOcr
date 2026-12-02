# AutosOCR Desktop — Executável de 1 Clique para Windows

Esta pasta permite gerar um pacote **`AutosOCR.exe`** para advogados rodarem o AutosOCR no próprio computador **sem precisar instalar Python, Node ou Docker**.

## Como gerar o `AutosOCR.exe`

1. **(Opcional, recomendado para distribuição 100% autônoma):**
   Copie a pasta do Tesseract portátil (contendo `tesseract.exe`, DLLs e `tessdata/por.traineddata`) para:
   ```text
   desktop\tesseract\
   ```
   *(Se omitido, o `AutosOCR.exe` detecta automaticamente o Tesseract instalado em `C:\Program Files\Tesseract-OCR\`.)*

2. Execute o script de build no PowerShell:
   ```powershell
   cd C:\Users\bruno\projetos\autos-ocr
   powershell -ExecutionPolicy Bypass -File .\desktop\build_windows.ps1
   ```

3. O executável ficará pronto em:
   ```text
   dist-desktop\AutosOCR\AutosOCR.exe
   ```

## Como o advogado usa
1. Dê **dois cliques em `AutosOCR.exe`** (você pode criar um atalho dele na Área de Trabalho).
2. O navegador abre automaticamente no endereço local do AutosOCR.
3. Todos os arquivos ficam apenas no computador do escritório (`%LOCALAPPDATA%\AutosOCR\data`) com exclusão imediata ou automática em 24h.
4. Para encerrar, basta fechar a janela do AutosOCR.
