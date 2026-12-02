# AutosOCR Desktop (Electron v2.0.0)

Empacota o **AutosOCR** em um instalador Windows nativo (`AutosOCR-Setup-2.0.0.exe`) com janela própria, sem tela preta de terminal, com **Python + React + Tesseract em português** 100% embutidos e **verificador automático de atualizações via GitHub Releases**.

## Como gerar o instalador

1. Gere primeiro o bundle do backend/frontend/Tesseract em `dist-desktop\AutosOCR\`:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\desktop\build_windows.ps1
   ```
2. Gere o instalador Electron:
   ```powershell
   cd electron
   npm install
   npm run dist:win
   ```
3. O instalador ficará em:
   ```text
   electron\dist\AutosOCR-Setup-2.0.0.exe
   ```

## Como publicar uma nova versão (Auto-Update)

Sempre que quiser distribuir uma atualização (ex.: `2.1.0`) para todos os usuários do Electron:
1. Atualize `"version"` em `electron/package.json` para `"2.1.0"`.
2. Gere o novo instalador (`npm run dist:win`) → `electron\dist\AutosOCR-Setup-2.1.0.exe`.
3. No GitHub (`https://github.com/zBrownie/autoOcr/releases`), clique em **Draft a new release**:
   - Crie a tag **`v2.1.0`**;
   - Anexe o arquivo **`AutosOCR-Setup-2.1.0.exe`** nos assets da release;
   - Clique em **Publish release**.
4. Da próxima vez que qualquer advogado abrir o AutosOCR Desktop, aparecerá automaticamente o aviso **"Nova versão disponível: v2.1.0 — Baixar e atualizar agora"**.
