import { Loader2, Scissors } from "lucide-react";
import { useMemo, useState } from "react";
import type { DocumentInfo, SplitPart, SplitPayload } from "../types/api";

interface SplitPanelProps {
  doc: DocumentInfo;
  splits: SplitPart[];
  splitting: boolean;
  onSplit: (payload: SplitPayload) => Promise<void>;
  onDownload: (path: string, filename: string) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SplitPanel({ doc, splits, splitting, onSplit, onDownload }: SplitPanelProps) {
  const [mode, setMode] = useState<"blocks" | "ranges">("blocks");
  const [blockSize, setBlockSize] = useState<number>(150);
  const [rangesSpec, setRangesSpec] = useState<string>("");
  const [includeTxtInZip, setIncludeTxtInZip] = useState<boolean>(true);

  const isOcrRunning = doc.ocr_status === "running" || doc.ocr_status === "queued";

  const estimatedParts = useMemo(() => {
    if (mode !== "blocks" || blockSize < 1) return 0;
    return Math.ceil(doc.total_pages / blockSize);
  }, [mode, blockSize, doc.total_pages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "blocks") {
      await onSplit({ mode: "blocks", block_size: blockSize });
    } else {
      await onSplit({ mode: "ranges", ranges: rangesSpec });
    }
  };

  const baseName = doc.filename.replace(/\.pdf$/i, "") || "processo";

  return (
    <section className="surface-card rounded-2xl p-6">
      <form onSubmit={handleSubmit}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
              Divisor de PDF
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
              {doc.has_ocr_pdf
                ? "Usa o PDF com OCR aplicado · gera partes em PDF e texto .txt com marcação de página"
                : "Usa o PDF atual · gera partes em PDF e texto .txt com marcação de página"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === "blocks" && (
              <>
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Bloco:
                </span>
                {[100, 150, 200, 300].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setBlockSize(preset)}
                    className="font-mono-num h-8 rounded-md px-2.5 text-xs transition-colors"
                    style={{
                      backgroundColor: "var(--bg-raised)",
                      border: `1px solid ${
                        blockSize === preset ? "var(--accent)" : "var(--border-strong)"
                      }`,
                      color:
                        blockSize === preset ? "var(--text-primary)" : "var(--text-secondary)",
                    }}
                  >
                    {preset}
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
                    backgroundColor: "var(--bg-page)",
                    border: "1px solid var(--border-strong)",
                    color: "var(--text-primary)",
                  }}
                />
              </>
            )}

            <button
              type="button"
              onClick={() => setMode((m) => (m === "blocks" ? "ranges" : "blocks"))}
              className="surface-raised h-8 rounded-md px-3 text-xs font-medium transition-colors"
              style={{ color: "var(--text-secondary)" }}
            >
              {mode === "blocks" ? "Intervalos manuais" : "Usar blocos fixos"}
            </button>

            <button
              type="submit"
              disabled={splitting || isOcrRunning}
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors disabled:opacity-40"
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
              {splitting ? "Dividindo" : "Dividir"}
            </button>
          </div>
        </div>

        {mode === "blocks" ? (
          <p className="font-mono-num mt-3 text-xs" style={{ color: "var(--text-muted)" }}>
            Prévia: {estimatedParts} {estimatedParts === 1 ? "parte" : "partes"} de até {blockSize}{" "}
            páginas
          </p>
        ) : (
          <div className="mt-4">
            <label
              htmlFor="manual-ranges"
              className="mb-1.5 block text-xs"
              style={{ color: "var(--text-secondary)" }}
            >
              Intervalos separados por vírgula (1 a {doc.total_pages.toLocaleString("pt-BR")})
            </label>
            <input
              id="manual-ranges"
              type="text"
              value={rangesSpec}
              onChange={(e) => setRangesSpec(e.target.value)}
              placeholder={`1-${Math.min(292, doc.total_pages)}, ${Math.min(293, doc.total_pages)}-${doc.total_pages}`}
              className="font-mono-num h-9 w-full rounded-lg px-3 text-xs"
              style={{
                backgroundColor: "var(--bg-page)",
                border: "1px solid var(--border-strong)",
                color: "var(--text-primary)",
              }}
            />
          </div>
        )}
      </form>

      {splits.length > 0 && (
        <div
          className="mt-6 pt-5"
          style={{ borderTop: "1px solid var(--border-hairline)" }}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              Partes geradas ({splits.length})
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
                Incluir .txt no .zip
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
                    Intervalo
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
                    Download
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
