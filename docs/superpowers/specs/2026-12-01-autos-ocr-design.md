# Design Document — AutosOCR (OCR e Divisor de Processos Jurídicos)

## 1. Intenção e Motivação (Intent & Why)
Advogados frequentemente precisam analisar processos judiciais digitalizados com centenas ou milhares de páginas (ex.: 30 MB+, 1.200+ páginas) usando ferramentas de IA (ChatGPT, Claude, Gemini). O problema recorrente é que autos antigos ou mistos contêm apenas parte das páginas com camada de texto extraível, enquanto o restante consiste em imagens escaneadas sem OCR — o que impede as IAs de lerem o processo completo —, além de excederem os limites de tamanho/páginas de upload das IAs.

O objetivo é criar uma **aplicação web pública** voltada para advogados que permita:
1. Enviar um PDF jurídico grande;
2. Aplicar OCR de forma inteligente (apenas nas páginas escaneadas, preservando o texto nativo onde já existe);
3. Dividir o PDF em partes menores prontas para envio em ferramentas de IA (PDF pesquisável e/ou `.txt` com marcação de páginas);
4. Garantir **isolamento total por usuário sem necessidade de cadastro**, com continuidade ao fechar e reabrir o navegador, exclusão imediata sob demanda e **exclusão automática definitiva após 24 horas de inatividade**.

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos (Goals)
- **Sem cadastro / sem login:** acesso imediato, com sessão privada vinculada ao navegador do usuário.
- **Privacidade estrita:** um arquivo enviado só pode ser visto, processado, baixado ou excluído pelo navegador que o enviou.
- **OCR inteligente em português (`por`):** detectar automaticamente quais páginas já têm texto e rodar OCR apenas nas páginas escaneadas, evitando retrabalho e reduzindo drasticamente o tempo de processamento.
- **Resiliência a fechamento de aba:** se o advogado fechar o navegador durante ou após o OCR, ao voltar no mesmo navegador ele recupera o andamento e os arquivos.
- **Controle total de retenção:** botão visível de exclusão imediata ("Excluir agora") + rotina automática que apaga tudo após **24 horas sem alteração/atividade**.
- **Divisão orientada a IA:** dividir por blocos fixos de páginas (ex.: a cada 150 ou 200 páginas) ou por intervalos manuais (ex.: `1-292, 293-500`), baixando PDFs pesquisáveis (individuais ou `.zip`) e/ou arquivos `.txt` com marcadores de página.
- **Pronto para Render:** empacotado em Docker com `render.yaml`, otimizado para baixo consumo de memória RAM.

### Não-Objetivos (Non-Goals)
- Não é um sistema de gestão de processos (CRM jurídico) nem armazenamento de longo prazo.
- Não possui contas de usuário, login por senha/OAuth, compartilhamento de arquivos entre usuários ou painel administrativo para visualizar documentos de clientes.
- Não integra chat com IA dentro da própria aplicação (o foco é preparar os arquivos para o advogado levar à IA de sua preferência).

### Anti-Objetivos (Anti-Goals)
- **Vazamento entre usuários:** URLs previsíveis ou listagem global de arquivos seria uma falha crítica.
- **Arquivos órfãos retidos no servidor:** falhar em apagar arquivos após exclusão manual ou após 24h de inatividade viola a premissa central de privacidade.
- **Travamento por falta de memória (OOM):** carregar um PDF de 1.200 páginas inteiro em memória durante o OCR derrubaria o container no Render.

---

## 3. Restrições (Constraints)
- **Hospedagem alvo:** Render (Docker Web Service).
  - Para manter arquivos e estado por 24 horas entre reinicializações, exige **Render Persistent Disk** (plano pago com disco montado, ex.: `/data`). No plano Free funciona apenas para testes (disco efêmero e *sleep* após 15 min).
  - Memória RAM limitada (1–2 GB recomendados em produção; mínimo funcional de 512 MB com processamento página a página e concorrência controlada).
- **Tamanho dos arquivos:** suportar PDFs jurídicos grandes (pelo menos até 100 MB e 1.500+ páginas).
- **Idioma principal:** Português do Brasil (`por`), tanto na interface quanto no modelo do Tesseract.
- **Sigilo:** nenhum dado de PDF é enviado a APIs externas de terceiros.

---

## 4. Abordagens Consideradas (Approaches)

| Abordagem | Descrição | Trade-offs |
|---|---|---|
| **1. Full-Stack Docker (React + FastAPI + OCR local PyMuPDF/Tesseract)** *(Escolhida)* | Backend Python processa OCR em background página a página e serve a API + frontend React em um único container Docker pronto para Render. | **Prós:** suporta 1.200+ páginas, continua rodando se o usuário fechar a aba, custo zero por página, sem APIs externas. **Contras:** requer servidor com CPU/RAM e disco persistente para produção. |
| **2. 100% Client-Side (WebAssembly / Tesseract.js)** | Todo o OCR e divisão rodam no navegador do usuário, usando IndexedDB. | **Prós:** arquivo nunca sai do PC, hospedagem gratuita. **Contras:** muito lento e instável em RAM para 1.200 páginas; fecha a aba = processamento interrompido. |
| **3. Servidor leve + API de OCR em Nuvem (Google/Azure/Mistral)** | Envia páginas escaneadas para API paga de OCR. | **Prós:** OCR muito rápido e preciso em digitalizações ruins. **Contras:** custo por página e envio de autos sigilosos a terceiros. |

**Escolha do usuário:** **Abordagem 1**, com suporte a hospedagem no **Render**.

---

## 5. Experiência do Usuário e Fluxos Principais

### 5.1 Sessão Privada no Navegador (Decisão do usuário + proposta técnica)
- No primeiro acesso, o frontend solicita (ou gera via backend `POST /api/session`) um **token criptográfico opaco** (`secrets.token_urlsafe(32)`) salvo no `localStorage` do navegador.
- Todas as requisições da API exigem o cabeçalho `X-Session-Token` (sem URLs públicas diretas de download; downloads usam `fetch` autenticado via cabeçalho e criam Blob local no navegador).
- Se o usuário fechar a aba/navegador e voltar dentro de 24h, o frontend lê o token salvo, consulta `GET /api/session` e restaura automaticamente o documento ativo, o progresso do OCR (se ainda estiver rodando) e as partes já divididas.
- Cada ação relevante do usuário (upload, iniciar OCR, configurar/executar divisão, baixar arquivo) atualiza `last_activity_at` da sessão, renovando o prazo de 24 horas.

### 5.2 Fluxo Principal
1. **Upload e Diagnóstico Automático:**
   - Área de arrastar e soltar PDF (até 100 MB, configurável via variável de ambiente `MAX_UPLOAD_MB`).
   - Ao concluir o upload, o backend analisa todas as páginas rapidamente com `PyMuPDF` (sem rodar OCR ainda) e retorna:
     - Total de páginas e tamanho do arquivo;
     - Quantidade de páginas que **já possuem texto** vs. páginas **escaneadas (sem texto)** (ex.: *"1.213 páginas: 292 já têm texto, 921 precisam de OCR"*).
2. **OCR Inteligente (Opcional / Recomendado quando há páginas escaneadas):**
   - O usuário clica em **"Aplicar OCR nas páginas escaneadas"** (ou pode pular direto para a divisão se o PDF já tiver texto ou se quiser apenas dividir).
   - O OCR roda em background no servidor, processando **apenas as páginas sem texto**, atualizando o progresso (`página X de Y`, percentual e estimativa) via polling leve (`GET /api/documents/{id}/status` a cada 2–3s).
   - O usuário pode cancelar um OCR em andamento se desejar.
3. **Divisão e Exportação:**
   - Dois modos de divisão (aplicados sobre o PDF com OCR se já concluído, ou sobre o original):
     - **Por blocos fixos:** ex. a cada `N` páginas (padrão sugerido: `150` páginas), mostrando prévia dos intervalos gerados (`Parte 1: págs. 1–150`, etc.).
     - **Por intervalos manuais:** campo de texto aceitando intervalos como `1-292, 293-500, 501-800, 801-1213`, com validação imediata.
   - Opções de download:
     - Baixar cada parte em **PDF pesquisável** individualmente;
     - Baixar **todas as partes em `.zip`**;
     - Baixar **texto extraído (`.txt`)** de cada parte ou do documento inteiro, com marcadores claros (`=== PÁGINA 293 ===`) para facilitar citações pelas IAs.
4. **Exclusão Imediata e Expiração Automática:**
   - Banner/aviso discreto mostrando há quanto tempo falta para a exclusão automática (contagem regressiva de 24h a partir da última atividade).
   - Botão em destaque **"Excluir processo agora"**: pede confirmação simples, cancela qualquer job em execução, remove todos os arquivos do disco e apaga os registros do banco imediatamente, limpando o estado na tela.

---

## 6. Decisões Técnicas e Arquitetura

*(Itens marcados como **[Decisão do designer]** são propostas nossas para aprovação.)*

### 6.1 Stack e Empacotamento **[Decisão do designer]**
- **Backend:** Python 3.11 + **FastAPI** + **Uvicorn**.
- **Frontend:** **React + Vite + TypeScript + Tailwind CSS**, compilado no build do Docker e servido diretamente pelo FastAPI em produção (mesma origem = zero problemas de CORS e deploy único no Render). Em desenvolvimento local, Vite faz proxy para `/api`.
- **Banco de Metadados:** **SQLite** armazenado no diretório de dados persistentes (`DATA_DIR/app.db`) para registrar sessões, documentos, progresso de OCR, partes geradas e timestamps de atividade.
- **Docker & Render:**
  - `Dockerfile` baseado em `python:3.11-slim`, instalando `tesseract-ocr` e `tesseract-ocr-por` via `apt`, e fazendo multi-stage build do frontend Node.
  - `render.yaml` configurado como Docker Web Service com `disk` montado em `/data` e `healthCheckPath: /api/health`.

### 6.2 Motor de OCR de Baixa Memória **[Decisão do designer]**
- **Detecção de texto:** uma página é considerada "com texto" se `len(page.get_text("text").strip()) >= 20`.
- **Processamento página a página:** para evitar picos de RAM em PDFs de 1.200+ páginas:
  - Itera sobre cada página do PDF original.
  - Se a página já tem texto, copia a página original diretamente para o PDF de saída.
  - Se a página precisa de OCR, renderiza apenas essa página em escala de cinza a `200 DPI` via `PyMuPDF`, executa `pytesseract.image_to_pdf_or_hocr(..., lang="por", extension="pdf")`, insere a página OCRizada no PDF de saída e libera imediatamente os objetos de imagem da memória (`gc` / fechamento explícito).
  - Salva checkpoints de progresso no SQLite a cada página.
  - Para não sobrecarregar a CPU/RAM no Render, limita a concorrência global de jobs de OCR via variável de ambiente `MAX_CONCURRENT_OCR_JOBS` (padrão `1`, usando fila FIFO em memória/SQLite com limite máximo de fila configurável, padrão `MAX_OCR_QUEUE=5`).
- **Interrupção por reinício do servidor:** o OCR grava em um arquivo temporário (`ocr.tmp.pdf`) e faz rename atômico para `ocr.pdf` apenas ao concluir com sucesso. Caso o container reinicie durante um OCR, o job é marcado como `interrupted` na inicialização, `ocr.tmp.pdf` é descartado, e o usuário pode clicar em **"Tentar novamente"** para reiniciar o OCR a partir da página 1 sem precisar reenviar `original.pdf`.

### 6.3 Armazenamento, Isolamento, Proteção de Disco e Limpeza (TTL 24h) **[Decisão do designer]**
- Estrutura em disco sob `DATA_DIR`:
  ```
  {DATA_DIR}/
    app.db
    sessions/
      {session_id}/
        original.pdf
        ocr.pdf
        splits/
          parte_01_p1-150.pdf
          parte_01_p1-150.txt
          ...
  ```
- **1 documento ativo por sessão (substituível):** ao subir um novo PDF na mesma sessão, o anterior é apagado (evita acúmulo de disco no Render e simplifica a UX).
- **Proteção contra esgotamento de disco e abuso (sem quebrar a promessa de 24h):**
  - Nunca apaga sessões ativas antes das 24h de inatividade.
  - Antes de aceitar um novo upload ou iniciar um job de OCR, verifica se o espaço livre em `DATA_DIR` está acima do mínimo de segurança (`MIN_FREE_DISK_MB`, padrão `500 MB`) e se a fila de OCR está abaixo de `MAX_OCR_QUEUE`; caso contrário, retorna HTTP `503` com mensagem clara em português (*"Servidor temporariamente cheio, tente novamente em alguns minutos"*).
  - Rate limit simples por IP (respeitando `X-Forwarded-For` no Render) para criação de sessões e uploads (configurável via variáveis de ambiente).
- **Limpeza automática:** tarefa em background no FastAPI (`asyncio` loop a cada 15 minutos + execução na inicialização do servidor) que consulta todas as sessões com `last_activity_at < now - 24h`, remove o diretório `{DATA_DIR}/sessions/{session_id}` com `shutil.rmtree(..., ignore_errors=True)` e exclui os registros do SQLite. Também remove diretórios órfãos em `sessions/` que não existam no banco.
- **Segurança de paths:** `session_id` é um UUID/hash validado estritamente (somente alfanumérico/hífen) para impedir *path traversal*.

---

## 7. O Que Fica a Cargo do Implementador (Left to the Builder)
- Layout detalhado, paleta de cores e componentes de UI (priorizando visual limpo, sóbrio e confiável para advogados).
- Definição exata dos contratos JSON das rotas FastAPI (`/api/session`, `/api/documents`, `/api/documents/{id}/ocr`, `/api/documents/{id}/split`, `/api/documents/{id}/download/...`, `DELETE /api/documents/{id}`).
- Estratégia de testes automatizados (unitários para parser de intervalos, detecção de páginas com/sem texto, limpeza de TTL 24h, isolamento de sessão; e teste de integração com PDF misto gerado sinteticamente).
- Otimização de cache de layers no `Dockerfile` e scripts de desenvolvimento local.
