# Changelog — AutosOCR

Todas as alterações relevantes do **AutosOCR** (Web e Desktop) são registradas aqui.

---

## [2.0.1] — Layout Desktop Ultrawide e Botão de Atualização
### Novidades
- Rodapé minimalista na barra lateral exibindo a versão atual (`v2.0.1`) e botão discreto **Verificar** no app Electron para checar atualizações manualmente.
- Regras hierárquicas (`AGENTS.md`) e skills do projeto (`.agents/skills/`) para releases, build desktop e verificação local.

### Correções
- Barra lateral agora fica sempre ancorada à borda esquerda em monitores ultrawide (`w-full` no shell e conteúdo fluido centralizado à direita).
- Aviso secundário do Passo 3 suavizado para não competir visualmente com a barra de progresso ativa do OCR.

---

## [2.0.0] — Desktop (Electron para Windows)
### Novidades
- Aplicativo desktop nativo em **Electron** com janela própria (sem tela de terminal) e instalador Windows (`AutosOCR-Setup-2.0.0.exe`).
- Empacotamento **100% autônomo**: já inclui backend FastAPI, frontend React, PyMuPDF e **Tesseract 5.4 portátil com idioma português (`por`)** — sem exigir Node, Python, Docker ou Tesseract instalados.
- **Verificador e atualizador automático via GitHub Releases:** avisa dentro do app quando houver uma nova versão, mostra o resumo das novidades e baixa/inicia o novo instalador com 1 clique.
- Workflow automatizado do **GitHub Actions** (`.github/workflows/release-desktop.yml`) para compilar o instalador Windows e gerar o changelog automaticamente a cada tag `v2.*`.

---

## [1.2.0] — UX Guiada para Advogados
### Novidades
- Fluxo guiado em **3 passos** (1. Enviar PDF → 2. Ler páginas escaneadas → 3. Dividir e baixar para IA) com linguagem simples sem jargões técnicos.
- **Leitura (OCR) por intervalo de páginas** (*"Ler processo inteiro"* ou *"Ler apenas um trecho"*).
- **Estimativa de tempo restante em tempo real** durante o OCR + notificação discreta do navegador ao concluir.
- **Presets prontos por IA** (*ChatGPT / Claude 150 págs*, *Google Gemini 300 págs*, *Personalizado*) + botão **"Copiar prompt para a IA"**.
- Lembrete de sigilo após o download oferecendo exclusão imediata dos arquivos.
- Script de empacotamento desktop Windows (`desktop/launcher.py` e `desktop/build_windows.ps1`).

---

## [1.1.0] — Design Mesa Técnica, Detecção e-SAJ e OCR em Lotes
### Novidades
- Novo design **Mesa Técnica** (baseado na skill `unslop`) com alternância entre **Tema Escuro (Dark)** e **Tema Claro (Light)** persistida no navegador.
- Versionamento semântico (`VERSION`) e endpoint `/version` exibindo versão, commit e configuração ativa.
- Opção **"Forçar OCR em todas as páginas"** para PDFs com carimbos digitais atípicos.

### Correções e Desempenho
- **Detecção inteligente de páginas escaneadas do e-SAJ (TJSP) e PJe:** ignora tarjas de assinatura digital e avalia cobertura de imagem para não pular páginas digitalizadas.
- **OCR em lotes de 50 páginas com retomada automática:** reduz drasticamente o consumo de RAM em processos de 1.200+ páginas e retoma do último lote concluído em caso de interrupção.
- Ajuste para **150 DPI** + Tesseract LSTM rápido (`--oem 1 --psm 3`).

---

## [1.0.0] — Lançamento Inicial (Web + Docker + Render)
### Novidades
- Arquitetura modular **Ports & Adapters** (`OcrEngine`, `FileStorage`, `SessionRepository`, `JobQueue`).
- Sessão privada por navegador (`X-Session-Token`) sem necessidade de cadastro, com exclusão imediata e expiração automática após **24 horas sem atividade**.
- Divisor de PDF por blocos fixos ou intervalos manuais gerando PDFs pesquisáveis, `.txt` com marcadores `=== PÁGINA X ===` e `.zip`.
- `Dockerfile` multi-target, `docker-compose.yml` e `render.yaml` prontos para deploy no Render.
