# AutosOCR — OCR e Divisão de Processos Jurídicos

Aplicação web voltada para advogados prepararem processos judiciais extensos (1.200+ páginas) para análise em ferramentas de IA.

## Recursos
- **Sem cadastro / sem login:** cada navegador recebe um token criptográfico privado (`X-Session-Token` salvo no `localStorage`). Ninguém mais consegue acessar seus arquivos.
- **OCR inteligente em português (`por`):** analisa o PDF e aplica Tesseract **apenas nas páginas escaneadas**, preservando as páginas que já possuem texto.
- **Processamento em background e baixa memória:** roda página a página em 200 DPI; você pode fechar a aba e voltar depois no mesmo navegador.
- **Divisão orientada a IA:** por blocos fixos (ex.: a cada 150 páginas) ou intervalos manuais (`1-292, 293-500`), gerando PDFs pesquisáveis, `.txt` com marcadores `=== PÁGINA X ===` e `.zip`.
- **Exclusão imediata e TTL de 24h:** botão **Excluir processo agora** + limpeza automática após 24 horas sem atividade.

## Arquitetura Modular (Ports & Adapters)
```
backend/app/
  domain/     # Modelos e exceções puras
  ports/      # Interfaces plugáveis: OcrEngine, FileStorage, SessionRepository, JobQueue
  adapters/   # Implementações atuais: Tesseract, LocalDisk, SQLite, InProcessQueue
  services/   # Casos de uso (análise, OCR, divisão, documentos, limpeza 24h)
  api/        # Camada fina FastAPI (/api/v1/*) + rate limit por IP + CORS
  container.py# Composition root (injeção de dependências)
frontend/src/
  services/   # apiClient.ts (suporta VITE_API_BASE_URL para deploy separado)
  hooks/      # useWorkspace.ts (sessão, polling, ações)
  components/ # Header, UploadZone, OcrPanel, SplitPanel
```

## Como rodar localmente

### Opção 1: Com Docker (recomendado — já inclui Tesseract em português)
```bash
docker compose up --build
```
Acesse: `http://localhost:8000`

### Opção 2: Desenvolvimento local (Frontend + Backend separados)
**Backend** (requer Python 3.10+ e Tesseract com pacote `por` instalado para OCR real):
```bash
cd backend
.\.venv\Scripts\activate
uvicorn app.main:create_app --factory --reload --port 8000
```
**Frontend:**
```bash
cd frontend
npm install
npm run dev
```
Acesse: `http://localhost:5173`

## Como hospedar no Render
1. Suba este repositório no GitHub/GitLab.
2. No painel do Render, clique em **New → Blueprint** e aponte para o repositório (o Render lerá automaticamente o arquivo `render.yaml`).
3. O Blueprint cria um **Docker Web Service** com **Persistent Disk de 10 GB** montado em `/data` e health check em `/api/health`.
4. **Dica de desempenho:** para múltiplos advogados simultâneos com autos de 1.000+ páginas, recomenda-se plano com 1–2 GB de RAM (ou subir `MAX_CONCURRENT_OCR_JOBS` conforme a CPU).

### Hospedar o Frontend separado (ex.: Vercel)
- No backend (Render): use o target `backend-only` do `Dockerfile` e defina `CORS_ORIGINS=https://seu-frontend.vercel.app`.
- No frontend (Vercel): defina `VITE_API_BASE_URL=https://seu-backend.onrender.com`.

## Testes
```bash
cd backend
.\.venv\Scripts\pytest.exe tests -v
```
