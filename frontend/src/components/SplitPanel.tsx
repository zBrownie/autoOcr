import { Archive, Download, FileText, Loader2, Scissors } from "lucide-react";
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

  const previewRanges = useMemo(() => {
    if (mode !== "blocks" || blockSize < 1) return [];
    const list: string[] = [];
    let start = 1;
    let idx = 1;
    while (start <= doc.total_pages && idx <= 30) {
      const end = Math.min(start + blockSize - 1, doc.total_pages);
      list.push(`Parte ${idx}: págs. ${start}–${end}`);
      start = end + 1;
      idx += 1;
    }
    if (start <= doc.total_pages) {
      list.push("...");
    }
    return list;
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
    <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            3. Dividir PDF para envio em IAs
          </p>
          <h2 className="mt-1 text-base font-semibold text-slate-900">
            Separe em partes menores (PDF pesquisável + texto .txt)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {doc.has_ocr_pdf
              ? "A divisão usará o PDF já com OCR aplicado."
              : "A divisão usará o PDF atual. Se houver páginas escaneadas, aplique o OCR acima antes para gerar partes pesquisáveis."}
          </p>
        </div>
      </div>

      {/* Mode tabs */}
      <div className="mt-4 inline-flex rounded-lg border border-stone-200 bg-stone-100 p-1">
        <button
          type="button"
          onClick={() => setMode("blocks")}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
            mode === "blocks" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Blocos fixos de páginas
        </button>
        <button
          type="button"
          onClick={() => setMode("ranges")}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
            mode === "ranges" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Intervalos manuais
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {mode === "blocks" ? (
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="block-size">
              Páginas por arquivo
            </label>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <input
                id="block-size"
                type="number"
                min={1}
                max={doc.total_pages}
                value={blockSize}
                onChange={(e) => setBlockSize(Math.max(1, Number(e.target.value) || 1))}
                className="w-32 rounded-lg border border-stone-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {[100, 150, 200, 300].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setBlockSize(preset)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                      blockSize === preset
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-stone-200 bg-stone-50 text-slate-700 hover:bg-stone-100"
                    }`}
                  >
                    {preset} págs
                  </button>
                ))}
              </div>
            </div>
            {previewRanges.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {previewRanges.map((label) => (
                  <span
                    key={label}
                    className="rounded-md bg-stone-100 px-2 py-0.5 text-xs text-slate-600"
                  >
                    {label}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div>
            <label className="block text-sm font-medium text-slate-700" htmlFor="manual-ranges">
              Intervalos separados por vírgula (1 a {doc.total_pages.toLocaleString("pt-BR")})
            </label>
            <input
              id="manual-ranges"
              type="text"
              placeholder={`Ex.: 1-${Math.min(292, doc.total_pages)}, ${Math.min(293, doc.total_pages)}-${doc.total_pages}`}
              value={rangesSpec}
              onChange={(e) => setRangesSpec(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={splitting || isOcrRunning}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          {splitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Scissors className="h-4 w-4" />}
          {splitting ? "Dividindo PDF..." : "Dividir PDF"}
        </button>
      </form>

      {/* Generated parts list */}
      {splits.length > 0 && (
        <div className="mt-6 border-t border-stone-200 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Partes geradas ({splits.length})
            </h3>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={includeTxtInZip}
                  onChange={(e) => setIncludeTxtInZip(e.target.checked)}
                  className="rounded border-stone-300"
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800"
              >
                <Archive className="h-3.5 w-3.5" />
                Baixar tudo (.zip)
              </button>
            </div>
          </div>

          <div className="mt-3 divide-y divide-stone-200 rounded-lg border border-stone-200">
            {splits.map((part) => (
              <div
                key={part.part_index}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">
                    Parte {part.part_index}{" "}
                    <span className="font-normal text-slate-500">
                      (págs. {part.start_page}–{part.end_page})
                    </span>
                  </p>
                  <p className="text-xs text-slate-500">
                    PDF: {formatBytes(part.pdf_size_bytes)} · TXT: {formatBytes(part.txt_size_bytes)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onDownload(
                        `/documents/${doc.id}/splits/${part.part_index}/pdf`,
                        part.pdf_filename
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-stone-50"
                  >
                    <Download className="h-3.5 w-3.5" />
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
                    className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-stone-50"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    TXT
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
