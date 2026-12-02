import { AlertTriangle, Check, Copy, FileText, Loader2, Scissors } from "lucide-react";
import { useMemo, useState } from "react";
import type { DocumentInfo, SplitPart, SplitPayload } from "../types/api";

interface SplitPanelProps {
  doc: DocumentInfo;
  splits: SplitPart[];
  splitting: boolean;
  onSplit: (payload: SplitPayload) => Promise<void>;
  onDownload: (path: string, filename: string) => Promise<void>;
}

const LEGAL_AI_PROMPT = `Você é um assistente jurídico analisando os autos anexados deste processo.
Com base exclusivamente nos arquivos enviados (que contêm marcadores de página como "=== PÁGINA X ==="):
1. Faça um resumo cronológico objetivo dos fatos e da tramitação processual.
2. Liste todas as decisões importantes, despachos relevantes, alvarás expedidos e a sentença (citando sempre o número exato da página/folha).
3. Indique eventuais pendências, prazos em aberto ou valores homologados.`;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SplitPanel({ doc, splits, splitting, onSplit, onDownload }: SplitPanelProps) {
  const [preset, setPreset] = useState<"chatgpt" | "gemini" | "custom">("chatgpt");
  const [customMode, setCustomMode] = useState<"blocks" | "ranges">("blocks");
  const [blockSize, setBlockSize] = useState<number>(150);
  const [rangesSpec, setRangesSpec] = useState<string>("");
  const [includeTxtInZip, setIncludeTxtInZip] = useState<boolean>(true);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);

  const isOcrRunning = doc.ocr_status === "running" || doc.ocr_status === "queued";
  const ocrPending = doc.scanned_pages > 0 && !doc.has_ocr_pdf;

  const effectiveBlockSize =
    preset === "chatgpt" ? 150 : preset === "gemini" ? 300 : blockSize;
  const effectiveMode: "blocks" | "ranges" =
    preset === "custom" ? customMode : "blocks";

  const estimatedParts = useMemo(() => {
    if (effectiveMode !== "blocks" || effectiveBlockSize < 1) return 0;
    return Math.ceil(doc.total_pages / effectiveBlockSize);
  }, [effectiveMode, effectiveBlockSize, doc.total_pages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveMode === "blocks") {
      await onSplit({ mode: "blocks", block_size: effectiveBlockSize });
    } else {
      await onSplit({ mode: "ranges", ranges: rangesSpec });
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(LEGAL_AI_PROMPT);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      // Ignore clipboard errors
    }
  };

  const baseName = doc.filename.replace(/\.pdf$/i, "") || "processo";

  return (
    <section className="surface-card rounded-2xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
            Passo 3 · Preparar e baixar arquivos para a IA
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
            Escolha qual ferramenta de IA você vai usar para dividir no tamanho ideal, ou baixe o
            texto completo em .txt
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isOcrRunning}
            onClick={() =>
              onDownload(`/documents/${doc.id}/download/full-txt`, `${baseName}.txt`)
            }
            className="surface-raised inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors disabled:opacity-40"
            style={{ color: "var(--text-primary)" }}
          >
            <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
            Baixar só texto leve (.txt)
          </button>

          <button
            type="button"
            onClick={handleCopyPrompt}
            className="surface-raised inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors"
            style={{ color: copiedPrompt ? "var(--pos)" : "var(--text-secondary)" }}
          >
            {copiedPrompt ? (
              <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            {copiedPrompt ? "Instruções copiadas" : "Copiar prompt para a IA"}
          </button>
        </div>
      </div>

      {/* Warning if user tries to split before running OCR on scanned pages */}
      {ocrPending && (
        <div
          className="mt-4 flex items-start gap-2.5 rounded-lg px-3.5 py-2.5 text-xs"
          style={{
            backgroundColor: "var(--bg-page)",
            border: "1px solid var(--border-hairline)",
            color: "var(--text-secondary)",
          }}
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            strokeWidth={1.5}
            style={{ color: "var(--accent)" }}
          />
          <span>
            Este processo ainda tem{" "}
            <strong className="font-mono-num" style={{ color: "var(--text-primary)" }}>
              {doc.scanned_pages.toLocaleString("pt-BR")}
            </strong>{" "}
            páginas escaneadas sem leitura de texto. Recomendamos concluir o{" "}
            <strong style={{ color: "var(--text-primary)" }}>Passo 2</strong> acima antes de dividir
            para que a IA consiga ler todo o conteúdo.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {/* AI-oriented presets */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setPreset("chatgpt")}
            className="rounded-xl p-3.5 text-left transition-colors"
            style={{
              backgroundColor: preset === "chatgpt" ? "var(--bg-raised)" : "var(--bg-page)",
              border: `1px solid ${
                preset === "chatgpt" ? "var(--accent)" : "var(--border-hairline)"
              }`,
            }}
          >
            <div className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
              ChatGPT ou Claude
            </div>
            <div className="font-mono-num mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
              Partes de 150 páginas
            </div>
          </button>

          <button
            type="button"
            onClick={() => setPreset("gemini")}
            className="rounded-xl p-3.5 text-left transition-colors"
            style={{
              backgroundColor: preset === "gemini" ? "var(--bg-raised)" : "var(--bg-page)",
              border: `1px solid ${
                preset === "gemini" ? "var(--accent)" : "var(--border-hairline)"
              }`,
            }}
          >
            <div className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
              Google Gemini
            </div>
            <div className="font-mono-num mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
              Partes de 300 páginas
            </div>
          </button>

          <button
            type="button"
            onClick={() => setPreset("custom")}
            className="rounded-xl p-3.5 text-left transition-colors"
            style={{
              backgroundColor: preset === "custom" ? "var(--bg-raised)" : "var(--bg-page)",
              border: `1px solid ${
                preset === "custom" ? "var(--accent)" : "var(--border-hairline)"
              }`,
            }}
          >
            <div className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
              Personalizado
            </div>
            <div className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
              Por volume ou páginas exatas
            </div>
          </button>
        </div>

        {preset === "custom" && (
          <div className="flex flex-col gap-3 rounded-xl p-4" style={{ backgroundColor: "var(--bg-page)", border: "1px solid var(--border-hairline)" }}>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCustomMode("blocks")}
                className="h-8 rounded-md px-3 text-xs font-medium"
                style={{
                  backgroundColor: customMode === "blocks" ? "var(--bg-raised)" : "transparent",
                  border: `1px solid ${
                    customMode === "blocks" ? "var(--accent)" : "var(--border-hairline)"
                  }`,
                  color: customMode === "blocks" ? "var(--text-primary)" : "var(--text-secondary)",
                }}
              >
                Blocos fixos
              </button>
              <button
                type="button"
                onClick={() => setCustomMode("ranges")}
                className="h-8 rounded-md px-3 text-xs font-medium"
                style={{
                  backgroundColor: customMode === "ranges" ? "var(--bg-raised)" : "transparent",
                  border: `1px solid ${
                    customMode === "ranges" ? "var(--accent)" : "var(--border-hairline)"
                  }`,
                  color: customMode === "ranges" ? "var(--text-primary)" : "var(--text-secondary)",
                }}
              >
                Intervalos manuais
              </button>
            </div>

            {customMode === "blocks" ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Páginas por parte:
                </span>
                {[100, 150, 200, 300].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setBlockSize(n)}
                    className="font-mono-num h-8 rounded-md px-2.5 text-xs"
                    style={{
                      backgroundColor: "var(--bg-raised)",
                      border: `1px solid ${
                        blockSize === n ? "var(--accent)" : "var(--border-strong)"
                      }`,
                      color: blockSize === n ? "var(--text-primary)" : "var(--text-secondary)",
                    }}
                  >
                    {n}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={doc.total_pages}
                  value={blockSize}
                  onChange={(e) => setBlockSize(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="Páginas por bloco"
                  className="font-mono-num h-8 w-20 rounded-md px-2 text-xs"
                  style={{
                    backgroundColor: "var(--bg-card)",
                    border: "1px solid var(--border-strong)",
                    color: "var(--text-primary)",
                  }}
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="manual-ranges"
                  className="mb-1.5 block text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Digite os intervalos separados por vírgula (ex.: 1-292, 293-600, 601-
                  {doc.total_pages})
                </label>
                <input
                  id="manual-ranges"
                  type="text"
                  value={rangesSpec}
                  onChange={(e) => setRangesSpec(e.target.value)}
                  placeholder={`1-${Math.min(292, doc.total_pages)}, ${Math.min(293, doc.total_pages)}-${doc.total_pages}`}
                  className="font-mono-num h-9 w-full rounded-lg px-3 text-xs"
                  style={{
                    backgroundColor: "var(--bg-card)",
                    border: "1px solid var(--border-strong)",
                    color: "var(--text-primary)",
                  }}
                />
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {effectiveMode === "blocks" ? (
            <p className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
              Vai gerar {estimatedParts} {estimatedParts === 1 ? "parte" : "partes"} de até{" "}
              {effectiveBlockSize} páginas cada
            </p>
          ) : (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Cada intervalo gera um PDF pesquisável e um arquivo .txt correspondente
            </p>
          )}

          <button
            type="submit"
            disabled={splitting || isOcrRunning}
            className="inline-flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-medium transition-colors disabled:opacity-40"
            style={{
              backgroundColor: "var(--btn-primary-bg)",
              color: "var(--btn-primary-text)",
            }}
          >
            {splitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <Scissors className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            {splitting ? "Gerando partes" : "Dividir PDF agora"}
          </button>
        </div>
      </form>

      {splits.length > 0 && (
        <div
          className="mt-6 pt-5"
          style={{ borderTop: "1px solid var(--border-hairline)" }}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              Partes prontas para enviar à IA ({splits.length})
            </span>

            <div className="flex flex-wrap items-center gap-3">
              <label
                className="inline-flex items-center gap-2 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                <input
                  type="checkbox"
                  checked={includeTxtInZip}
                  onChange={(e) => setIncludeTxtInZip(e.target.checked)}
                />
                Incluir arquivos .txt no .zip
              </label>
              <button
                type="button"
                onClick={() =>
                  onDownload(
                    `/documents/${doc.id}/download/zip?include_txt=${includeTxtInZip}`,
                    `${baseName}_partes.zip`
                  )
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: "var(--btn-primary-bg)",
                  color: "var(--btn-primary-text)",
                }}
              >
                Baixar tudo (.zip)
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-hairline)" }}>
                  <th
                    className="px-3 py-2.5 text-left text-xs font-normal"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Parte
                  </th>
                  <th
                    className="px-3 py-2.5 text-left text-xs font-normal"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Páginas
                  </th>
                  <th
                    className="px-3 py-2.5 text-right text-xs font-normal"
                    style={{ color: "var(--text-muted)" }}
                  >
                    PDF
                  </th>
                  <th
                    className="px-3 py-2.5 text-right text-xs font-normal"
                    style={{ color: "var(--text-muted)" }}
                  >
                    TXT
                  </th>
                  <th
                    className="px-3 py-2.5 text-right text-xs font-normal"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Baixar
                  </th>
                </tr>
              </thead>
              <tbody>
                {splits.map((part) => (
                  <tr
                    key={part.part_index}
                    className="transition-colors hover:bg-[var(--bg-raised)]"
                    style={{ borderBottom: "1px solid var(--border-hairline)" }}
                  >
                    <td
                      className="px-3 py-3 text-xs font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      Parte {String(part.part_index).padStart(2, "0")}
                    </td>
                    <td
                      className="font-mono-num px-3 py-3 text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {part.start_page}–{part.end_page}
                    </td>
                    <td
                      className="font-mono-num px-3 py-3 text-right text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {formatBytes(part.pdf_size_bytes)}
                    </td>
                    <td
                      className="font-mono-num px-3 py-3 text-right text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {formatBytes(part.txt_size_bytes)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onDownload(
                              `/documents/${doc.id}/splits/${part.part_index}/pdf`,
                              part.pdf_filename
                            )
                          }
                          className="surface-raised h-7 rounded-md px-2.5 text-xs font-medium transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onDownload(
                              `/documents/${doc.id}/splits/${part.part_index}/txt`,
                              part.txt_filename
                            )
                          }
                          className="surface-raised h-7 rounded-md px-2.5 text-xs font-medium transition-colors"
                          style={{ color: "var(--text-primary)" }}
                        >
                          TXT
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
