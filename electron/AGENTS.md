# Regras do App Desktop Electron (`electron/`)

## Isolamento
- O app Electron é um wrapper desktop independente (trilha `v2.x.y`). Não alterar arquivos de runtime web/Render (`backend/`, `frontend/`, `Dockerfile`, `render.yaml`, `VERSION`) ao fazer manutenção exclusiva do Electron.

## Processo Backend Embutido
- Sempre iniciar o backend empacotado (`AutosOCR.exe`) com `windowsHide: true`, `AUTOS_OCR_NO_BROWSER=1`, porta livre local (`127.0.0.1:<port>`) e `APP_VERSION` vindo de `electron/package.json`.
- Sempre encerrar toda a árvore de processos do backend (`taskkill /pid <pid> /T /F` no Windows) em `before-quit` e `window-all-closed` para nunca deixar processos órfãos.

## Empacotamento e Auto-Updater
- Manter `"signAndEditExecutable": false` e `"publish": []` em `electron/package.json` para builds Windows sem certificado pago (evita erro de symlink do `winCodeSign` e erro de canal do `electron-builder`).
- O atualizador (`updater.js` + `preload.js`) consulta `https://api.github.com/repos/zBrownie/autoOcr/releases/latest` e suporta instaladores NSIS não assinados — nunca quebrar a compatibilidade com releases sem assinatura digital.
- Nunca commitar `electron/dist/` nem `electron/node_modules/` (já no `.gitignore`).
