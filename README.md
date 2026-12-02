# AutosOCR — OCR e Divisão de Processos Jurídicos

Aplicação **Desktop (Windows / Electron)** e **Web (Docker / Render)** voltada para advogados prepararem processos judiciais extensos (1.200+ páginas) para análise em ferramentas de IA (ChatGPT, Claude e Google Gemini).

## Recursos Principais
- **App Desktop 100% offline (Electron para Windows):** instalador único `AutosOCR-Setup-*.exe` com Python, React, PyMuPDF e **Tesseract 5.4 portátil (`por`)** embutidos — sem exigir Node, Python, Docker nem Tesseract instalados. Inclui atualização automática via **GitHub Releases** e botão manual **Verificar** no rodapé.
- **Múltiplos processos e OCR simultâneo:** envie vários PDFs de uma vez, acompanhe o progresso em paralelo na barra lateral (`MAX_CONCURRENT_OCR_JOBS=2` no Electron) e exclua cada processo individualmente.
- **Detecção inteligente para e-SAJ (TJSP) e PJe:** identifica páginas escaneadas mesmo quando contêm tarja de assinatura digital e pula páginas que já possuem texto nativo.
- **OCR em lotes de baixa memória com retomada:** processa em lotes de 50 páginas (150 DPI LSTM), calcula **tempo estimado restante**, permite ler **apenas um trecho de páginas** e retoma do último lote concluído em caso de interrupção.
- **Fluxo guiado em 3 passos (Design Mesa Técnica Dark/Light):** linguagem simples para advogados, presets prontos por IA (*ChatGPT/Claude 150 págs*, *Google Gemini 300 págs*, *Personalizado*), botão **Copiar prompt para a IA**, download de PDF pesquisável, `.txt` com marcadores `=== PÁGINA X ===` e `.zip`.
- **Privacidade:**
  - **Desktop Electron:** 100% local neste computador, sem expiração automática (`SESSION_TTL_HOURS=0`), exclusão manual sob demanda.
  - **Web / Render:** sem cadastro, acesso exclusivo do navegador (`X-Session-Token`), exclusão imediata e limpeza automática após **24 horas sem atividade**.

## Arquitetura Modular (Ports & Adapters)
```text
backend/app/
  domain/      # Modelos e exceções puras
  ports/       # Interfaces plugáveis: OcrEngine, FileStorage, SessionRepository, JobQueue
  adapters/    # Implementações atuais: Tesseract, LocalDisk (por documento), SQLite, InProcessQueue
  services/    # Casos de uso (análise e-SAJ/PJe, OCR em lotes, divisão, documentos, limpeza)
  api/         # Camada fina FastAPI (/api/v1/*, /api/health, /version) + rate limit + CORS
  container.py # Composition root (injeção de dependências)
frontend/src/
  services/    # apiClient.ts (suporta VITE_API_BASE_URL para deploy separado)
  hooks/       # useWorkspace.ts (multi-documento, polling paralelo), useTheme.ts (Dark/Light)
  components/  # Sidebar, StepGuide, UploadZone, OcrPanel, SplitPanel
desktop/       # Launcher Python + script PyInstaller (bundle autônomo com Tesseract por)
electron/      # App desktop Windows, ícone próprio, instalador NSIS e auto-updater GitHub
```

## Como usar / rodar

### 1. App Desktop Windows (para advogados)
Baixe o instalador `AutosOCR-Setup-*.exe` na aba **Releases** do GitHub (`https://github.com/zBrownie/autoOcr/releases/latest`) e instale normalmente.

### 2. Local com Docker (Web + Tesseract `por`)
```powershell
docker compose up --build -d
```
Acesse `http://localhost:8000` (e `http://localhost:8000/version` para ver versão e configuração).

### 3. Desenvolvimento local (Frontend + Backend)
```powershell
# Backend
cd backend
.\.venv\Scripts\uvicorn.exe app.main:create_app --factory --reload --port 8000

# Frontend
cd frontend
npm install
npm run dev
```

### 4. Deploy Web no Render
Conecte o repositório no Render via **New → Blueprint** usando o [render.yaml](file:///C:/Users/bruno/projetos/autos-ocr/render.yaml) (Docker Web Service com Persistent Disk em `/data` e health check `/api/health`).

### 5. Releases Automáticas do Desktop (Release Please)
Todo commit na `main` seguindo Conventional Commits (`feat:`, `fix:`, `perf:`, `chore:`) atualiza automaticamente um Pull Request de Release via **Release Please** (`.github/workflows/release-please.yml`). Ao fazer **Merge** no PR, o GitHub Actions compila o novo `AutosOCR-Setup-*.exe`, gera o Changelog e publica a Release — notificando todos os apps instalados.

## Testes
```powershell
cd backend
.\.venv\Scripts\pytest.exe tests -v

npm --prefix frontend run build
```
