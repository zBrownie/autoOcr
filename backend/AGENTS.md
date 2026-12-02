# Regras do Backend (`backend/`)

## Arquitetura Ports & Adapters
- `domain/` não importa FastAPI, SQLite, PyMuPDF nem bibliotecas de I/O.
- `services/` depende apenas de `ports/` (`SessionRepository`, `FileStorage`, `OcrEngine`, `JobQueue`), recebidos por injeção de dependência via `container.py`.
- Novas implementações de infraestrutura (ex.: PostgreSQL, S3/R2, RapidOCR, Redis/Celery) entram apenas em `adapters/` e são conectadas em `container.py`.
- Nunca instanciar `app = create_app()` no escopo de módulo de `main.py` — usar sempre o padrão factory (`uvicorn app.main:create_app --factory`) para evitar efeitos colaterais em testes.

## PDFs Jurídicos Brasileiros e Baixa Memória
- Sempre fechar todo `fitz.Document` em blocos `with` ou `try/finally` (evita lock de arquivos no Windows e vazamento de RAM).
- **Detecção de páginas escaneadas (`pdf_analyzer.py`):** preservar o tratamento de tarjas digitais do e-SAJ (TJSP) / PJe e verificação de cobertura de imagem; manter regex de carimbos restritas a uma linha quando necessário para não engolir corpo de texto nativo.
- **OCR em lotes (`ocr_service.py`):** nunca manter 1.000+ páginas em um único `fitz.Document` em memória; salvar em `ocr_chunks/chunk_XXXX.pdf` com rename atômico (`chunk_XXXX.tmp.pdf -> chunk_XXXX.pdf`) para suportar retomada real após falhas.
- **Proteção de disco/fila:** nunca apagar sessões ativas antes de 24h; recusar com HTTP `503` quando espaço livre `< MIN_FREE_DISK_MB` ou fila `>= MAX_OCR_QUEUE`.

## Testes no Windows
- Testes de API (`TestClient` / `asyncio`) precisam rodar fora da sandbox restrita do Windows devido ao `socketpair` de loopback do `asyncio`.
- Sempre cobrir novos fluxos em `backend/tests/` usando `OcrEngine` fake para testes rápidos e determinísticos.
