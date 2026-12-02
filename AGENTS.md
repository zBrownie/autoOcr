# AutosOCR — Regras Gerais do Projeto

Estas regras se aplicam a todo o repositório **AutosOCR** (Web/Render e Desktop Electron).

## 1. Produto e Linguagem
- **Público-alvo:** advogados sem conhecimento técnico lidando com processos judiciais extensos (1.200+ páginas) para envio em ferramentas de IA.
- **Idioma:** toda a interface, mensagens de erro, validação e documentação voltada ao usuário devem estar em **Português do Brasil (pt-BR)**, sem jargões técnicos na UI (evitar termos como `TTL`, `DPI`, `Tesseract`, `OCR seletivo` no texto visível ao advogado).

## 2. Privacidade, Sessões e Retenção (Inviolável)
- **Sem cadastro / sem login:** isolamento estrito por navegador via `X-Session-Token` (token criptográfico armazenado em hash SHA-256 no banco).
- **Zero vazamento entre sessões:** nenhuma URL pública de download sem autenticação; acesso cruzado deve sempre retornar `404`.
- **Múltiplos processos por sessão:** cada documento fica isolado em `sessions/{session_id}/docs/{doc_id}/`. Enviar novos PDFs adiciona à sessão sem apagar os anteriores; excluir um processo apaga apenas ele.
- **Retenção por ambiente:**
  - **Web / Render (`SESSION_TTL_HOURS=24`):** ações ativas renovam 24h; polling passivo (`/status`, `/session`) **nunca** renova o prazo.
  - **Desktop Electron (`SESSION_TTL_HOURS=0`):** 100% offline sem expiração automática (`expires_at: null`); exclusão apenas sob demanda do usuário.
- **Exclusão definitiva:** o botão de exclusão imediata cancela qualquer OCR em andamento daquele documento, aguarda liberação dos handles e apaga seus arquivos e registros.
- **Sigilo:** nunca enviar PDFs de usuários para APIs externas de terceiros sem solicitação explícita.

## 3. Arquitetura Modular
- **Backend (`backend/app/`):** respeitar estritamente **Ports & Adapters** (`domain/` → `ports/` → `adapters/` → `services/` → `api/` → `container.py`).
- **API versionada:** manter rotas sob `/api/v1/*` (além de `/api/health` e `/version`).
- **Separação Web/Render vs. Desktop Electron:** alterações no app Electron (`electron/` e `desktop/`) **não** devem quebrar o deploy Web/Render (`Dockerfile`, `render.yaml`, `VERSION`).

## 4. Qualidade, Releases e Commits
- **TDD e verificação:** rodar `pytest` (no backend) e `npm --prefix frontend run build` antes de declarar qualquer tarefa concluída ou fazer commit.
- **Commits:** usar Conventional Commits (`feat:`, `fix:`, `perf:`, `chore:`) para alimentar automaticamente o **Release Please** e o Changelog das releases no GitHub Actions.
- **Nunca sobrescrever tags existentes** nem fazer force-push em `main`.
