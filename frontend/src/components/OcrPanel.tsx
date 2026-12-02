import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Play,
  RotateCcw,
  ScanText,
  Square,
} from "lucide-react";
import type { DocumentInfo } from "../types/api";

interface OcrPanelProps {
  doc: DocumentInfo;
  onStartOcr: () => Promise<void>;
  onCancelOcr: () => Promise<void>;
  onDownload: (path: string, filename: string) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function OcrPanel({ doc, onStartOcr, onCancelOcr, onDownload }: OcrPanelProps) {
  const isRunning = doc.ocr_status === "running" || doc.ocr_status === "queued";
  const isCompleted = doc.ocr_status === "completed" && doc.has_ocr_pdf;
  const needsRetry =
    doc.ocr_status === "failed" ||
    doc.ocr_status === "interrupted" ||
    doc.ocr_status === "cancelled";

  const percent =
    doc.total_pages > 0 ? Math.min(100, Math.round((doc.processed_pages / doc.total_pages) * 100)) : 0;

  const baseName = doc.filename.replace(/\.pdf$/i, "") || "processo";

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            2. Diagnóstico e OCR Inteligente
          </p>
          <h2 className="mt-1 truncate text-lg font-semibold text-slate-900" title={doc.filename}>
            {doc.filename}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {formatBytes(doc.size_bytes)} · {doc.total_pages.toLocaleString("pt-BR")} páginas no total
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isRunning}
            onClick={() =>
              onDownload(
                `/documents/${doc.id}/download/full-pdf`,
                `${baseName}${doc.has_ocr_pdf ? "_ocr" : ""}.pdf`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-stone-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {doc.has_ocr_pdf ? "Baixar PDF com OCR" : "Baixar PDF"}
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() =>
              onDownload(`/documents/${doc.id}/download/full-txt`, `${baseName}.txt`)
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-stone-50 disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5" />
            Baixar texto completo (.txt)
          </button>
        </div>
      </div>

      {/* Page breakdown */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5">
          <p className="text-xs text-slate-500">Total de páginas</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {doc.total_pages.toLocaleString("pt-BR")}
          </p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
          <p className="text-xs text-emerald-800">Já contêm texto (puladas no OCR)</p>
          <p className="mt-1 text-2xl font-bold text-emerald-900">
            {doc.text_pages.toLocaleString("pt-BR")}
          </p>
        </div>
        <div
          className={`rounded-lg border p-3.5 ${
            doc.scanned_pages > 0 && !isCompleted
              ? "border-amber-200 bg-amber-50/80"
              : "border-stone-200 bg-stone-50"
          }`}
        >
          <p
            className={`text-xs ${
              doc.scanned_pages > 0 && !isCompleted ? "text-amber-900" : "text-slate-500"
            }`}
          >
            Escaneadas (sem texto)
          </p>
          <p
            className={`mt-1 text-2xl font-bold ${
              doc.scanned_pages > 0 && !isCompleted ? "text-amber-900" : "text-slate-900"
            }`}
          >
            {doc.scanned_pages.toLocaleString("pt-BR")}
          </p>
        </div>
      </div>

      {/* OCR action / status area */}
      <div className="mt-5 rounded-lg border border-stone-200 bg-stone-50/60 p-4">
        {doc.scanned_pages === 0 ? (
          <div className="flex items-center gap-2.5 text-sm text-emerald-800">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>
              Todas as páginas deste PDF já possuem texto extraível. Você já pode dividir ou baixar o
              arquivo diretamente abaixo.
            </span>
          </div>
        ) : isCompleted ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-medium text-emerald-800">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <span>
                OCR concluído com sucesso! Todas as {doc.total_pages.toLocaleString("pt-BR")} páginas
                agora são pesquisáveis ({doc.ocr_pages_done.toLocaleString("pt-BR")} páginas escaneadas
                processadas).
              </span>
            </div>
          </div>
        ) : isRunning ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
                {doc.ocr_status === "queued"
                  ? "Na fila aguardando processamento..."
                  : `Aplicando OCR... página ${doc.processed_pages.toLocaleString("pt-BR")} de ${doc.total_pages.toLocaleString("pt-BR")} (${percent}%)`}
              </div>
              <button
                type="button"
                onClick={onCancelOcr}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-stone-100"
              >
                <Square className="h-3 w-3 fill-current" />
                Cancelar OCR
              </button>
            </div>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-stone-200">
              <div
                className="h-full rounded-full bg-slate-900 transition-all duration-300"
                style={{ width: `${Math.max(percent, 4)}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Você pode fechar esta aba e voltar depois neste mesmo navegador — o OCR continua rodando
              no servidor.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-2.5">
              {needsRetry ? (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              ) : (
                <ScanText className="mt-0.5 h-5 w-5 shrink-0 text-slate-700" />
              )}
              <div className="text-sm text-slate-700">
                {needsRetry ? (
                  <>
                    <p className="font-medium text-amber-900">
                      {doc.ocr_status === "cancelled"
                        ? "OCR cancelado."
                        : doc.ocr_error || "O OCR foi interrompido."}
                    </p>
                    <p className="text-xs text-slate-500">
                      Seu PDF original continua salvo. Clique ao lado para rodar novamente.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-medium text-slate-900">
                      {doc.scanned_pages.toLocaleString("pt-BR")} páginas precisam de reconhecimento de
                      texto (OCR em português).
                    </p>
                    <p className="text-xs text-slate-500">
                      As {doc.text_pages.toLocaleString("pt-BR")} páginas que já têm texto serão
                      preservadas sem reprocessamento.
                    </p>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onStartOcr}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              {needsRetry ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {needsRetry ? "Tentar OCR novamente" : "Aplicar OCR nas páginas escaneadas"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
