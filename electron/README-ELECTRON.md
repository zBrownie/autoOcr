# AutosOCR Desktop (Electron)

Empacota o **AutosOCR** em um instalador Windows nativo (`AutosOCR-Setup-*.exe`) com janela própria, ícone oficial, sem tela preta de terminal, **Python + React + Tesseract 5.4 em português** 100% embutidos, **múltiplos PDFs com OCR simultâneo**, **sem expiração de 24h** e **atualizador automático via GitHub Releases**.

## Como gerar o instalador localmente

1. Recompile o bundle do backend + frontend + Tesseract em `dist-desktop\AutosOCR\`:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\desktop\build_windows.ps1
   ```
2. Gere o instalador Electron NSIS:
   ```powershell
   cd electron
   npm install
   npm run dist:win
   ```
3. O instalador ficará em `electron\dist\AutosOCR-Setup-<versão>.exe`.

## Como publicar uma nova versão (Automático com Release Please)

1. Faça commits na `main` usando Conventional Commits (`feat:`, `fix:`, `perf:`, `chore:`).
2. O **Release Please** (`.github/workflows/release-please.yml`) abre/atualiza automaticamente um Pull Request de Release no GitHub já com a nova versão em `electron/package.json` e o Changelog preenchido.
3. Clique em **Merge** no Pull Request de Release.
4. O GitHub Actions compila automaticamente o `AutosOCR-Setup-<versão>.exe` e anexa na GitHub Release.
5. Todos os usuários com o app instalado veem automaticamente o banner **"Nova versão disponível — Baixar e atualizar agora"** (ou podem checar a qualquer momento pelo botão **Verificar** ao lado da versão no rodapé da barra lateral).
