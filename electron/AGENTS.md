# Regras do App Desktop Electron (`electron/`)

## Isolamento e Configuração Offline
- O app Electron é um wrapper desktop independente (trilha `v2.x.y`, versionada por `electron/package.json` e `.release-please-manifest.json`). Não quebrar o runtime Web/Render (`Dockerfile`, `render.yaml`, `VERSION`).
- Sempre iniciar o backend empacotado (`AutosOCR.exe`) com:
  - `windowsHide: true` (sem janela preta de terminal)
  - `AUTOS_OCR_NO_BROWSER=1` e porta livre local (`127.0.0.1:<port>`)
  - `SESSION_TTL_HOURS=0` (sem expiração de 24h no modo offline)
  - `MAX_CONCURRENT_OCR_JOBS=2` e `MAX_OCR_QUEUE=20` (OCR simultâneo local)
  - `APP_VERSION` vindo de `electron/package.json`
- Sempre encerrar toda a árvore de processos do backend (`taskkill /pid <pid> /T /F` no Windows) em `before-quit` e `window-all-closed` para nunca deixar processos órfãos.

## Identidade Visual e Empacotamento
- Preservar o ícone oficial em `electron/build/icon.ico` e `electron/build/icon.png` (janela, barra de tarefas, splash e instalador NSIS).
- Manter `"signAndEditExecutable": false`, `"publish": []` e `--publish never` em `electron/package.json` para builds Windows sem certificado pago.
- Antes de rodar `npm --prefix electron run dist:win` localmente, sempre executar `desktop/build_windows.ps1` para atualizar `dist-desktop/AutosOCR/` com o frontend/backend mais recentes.
- Nunca commitar `electron/dist/` nem `electron/node_modules/` (já no `.gitignore`).

## Auto-Updater e Releases
- O atualizador (`updater.js` + `preload.js`) consulta `https://api.github.com/repos/zBrownie/autoOcr/releases/latest`, suporta verificação manual via botão **Verificar** no rodapé da barra lateral (`updater:check-manual`) e funciona com instaladores NSIS não assinados.
- As releases oficiais são gerenciadas via **Release Please** (`.github/workflows/release-please.yml`) usando `package-name: "autos-ocr-desktop"` (sem espaços).
