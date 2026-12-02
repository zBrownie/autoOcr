# Regras do Frontend (`frontend/`)

## Direção Visual — Mesa Técnica (Unslop)
- Manter a direção **Mesa Técnica** com suporte completo aos temas **Dark** e **Light** definidos via variáveis CSS em `src/index.css` (`[data-theme="dark"]` e `[data-theme="light"]`).
- **Proibido (AI-slop):** gradientes entre matizes, texto gradiente, glows/sombras coloridas, emojis na UI, rótulos em caixa alta com `tracking-wide`, pontos de exclamação em textos de interface, `font-bold` (700+) em títulos, `animate-pulse` decorativo e `transition-all`.
- **Tipografia:** `IBM Plex Sans` (pesos 400, 500, 600) + `JetBrains Mono` com `tabular-nums` (`.font-mono-num`) em todos os números, intervalos e contadores.
- **Ícones:** apenas `lucide-react`, 16px (`h-4 w-4`) ou 14px (`h-3.5 w-3.5`), `strokeWidth={1.5}`, usando cores dos papéis de texto (`var(--text-secondary)` / `var(--text-muted)`).

## Experiência para Advogados
- Preservar o fluxo guiado em 3 passos (`StepGuide.tsx`), presets prontos por ferramenta de IA, prompt jurídico copiável e lembrete de sigilo pós-download.
- Textos curtos, diretos e em português simples — sem jargões técnicos.

## Desacoplamento de API
- Toda comunicação HTTP fica isolada em `src/services/apiClient.ts` usando `VITE_API_BASE_URL` (vazio = mesma origem; preenchido = backend remoto) + prefixo `/api/v1`.
- Downloads devem usar `fetch` autenticado com `X-Session-Token` + `Blob` (nunca expor tokens em URLs).
- Todo o estado e polling ficam em `src/hooks/useWorkspace.ts`, mantendo os componentes em `src/components/` focados na apresentação.
