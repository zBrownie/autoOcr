import { Loader2, Play, RotateCcw, Square } from "lucide-react";
import { useState } from "react";
import type { DocumentInfo } from "../types/api";

interface OcrPanelProps {
  doc: DocumentInfo;
  onStartOcr: (forceOcr?: boolean) => Promise<void>;
  onCancelOcr: () => Promise<void>;
}

export function OcrPanel({ doc, onStartOcr, onCancelOcr }: OcrPanelProps) {
  const [forceOcr, setForceOcr] = useState(false);
  const isRunning = doc.ocr_status === "running" || doc.ocr_status === "queued";
  const isCompleted = doc.ocr_status === "completed" && doc.has_ocr_pdf;
  const needsRetry =
    doc.ocr_status === "failed" ||
    doc.ocr_status === "interrupted" ||
    doc.ocr_status === "cancelled";

  const percent =
    doc.scanned_pages === 0
      ? 100
      : isCompleted
        ? 100
        : doc.total_pages > 0
          ? Math.min(100, Math.round((doc.processed_pages / doc.total_pages) * 100))
          : 0;

  return (
    <div className="flex flex-col gap-6">
      {/* 4 Compact Stat Cards (numbers only, tabular-nums, weight 500) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="surface-card rounded-xl px-5 py-4">
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Total de páginas
          </p>
          <p
            className="font-mono-num mt-2 text-[28px] leading-none font-medium"
            style={{ color: "var(--text-primary)" }}
          >
            {doc.total_pages.toLocaleString("pt-BR")}
          </p>
        </div>

        <div className="surface-card rounded-xl px-5 py-4">
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Texto nativo
          </p>
          <p
            className="font-mono-num mt-2 text-[28px] leading-none font-medium"
            style={{ color: "var(--text-primary)" }}
          >
            {doc.text_pages.toLocaleString("pt-BR")}
          </p>
        </div>

        <div className="surface-card rounded-xl px-5 py-4">
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Escaneadas
          </p>
          <p
            className="font-mono-num mt-2 text-[28px] leading-none font-medium"
            style={{
              color:
                doc.scanned_pages > 0 && !isCompleted
                  ? "var(--accent)"
                  : "var(--text-primary)",
            }}
          >
            {doc.scanned_pages.toLocaleString("pt-BR")}
          </p>
        </div>

        <div className="surface-card rounded-xl px-5 py-4">
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Progresso OCR
          </p>
          <p
            className="font-mono-num mt-2 text-[28px] leading-none font-medium"
            style={{
              color: isCompleted || doc.scanned_pages === 0 ? "var(--pos)" : "var(--text-primary)",
            }}
          >
            {percent}%
          </p>
        </div>
      </div>

      {/* Telemetry / OCR Control Card */}
      <section className="surface-card rounded-2xl p-6">
        {doc.scanned_pages === 0 && !isRunning && !isCompleted ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
                Documento detectado como pesquisável
              </h2>
              <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                Todas as {doc.total_pages.toLocaleString("pt-BR")} páginas contêm camada de texto.
                Se houver páginas escaneadas com carimbo digital, force o OCR abaixo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onStartOcr(true)}
              className="surface-raised inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors"
              style={{ color: "var(--text-primary)" }}
            >
              <Play className="h-4 w-4" strokeWidth={1.5} />
              Forçar OCR em todas as páginas
            </button>
          </div>
        ) : isCompleted ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
                OCR concluído
              </h2>
              <p className="font-mono-num mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                {doc.ocr_pages_done.toLocaleString("pt-BR")} páginas escaneadas reconhecidas ·{" "}
                {doc.text_pages.toLocaleString("pt-BR")} preservadas
              </p>
            </div>
            <span className="font-mono-num text-xs font-medium" style={{ color: "var(--pos)" }}>
              Pronto para divisão
            </span>
          </div>
        ) : isRunning ? (
          <div className="flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div
                  className="flex items-center gap-2 text-[15px] font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  {doc.ocr_status === "queued"
                    ? "Na fila aguardando processamento"
                    : "Processamento OCR em execução"}
                </div>
                <p
                  className="font-mono-num mt-1 text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Página {doc.processed_pages.toLocaleString("pt-BR")} /{" "}
                  {doc.total_pages.toLocaleString("pt-BR")} ·{" "}
                  {doc.ocr_pages_done.toLocaleString("pt-BR")} escaneadas convertidas
                </p>
              </div>
              <button
                type="button"
                onClick={onCancelOcr}
                className="surface-raised inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors"
                style={{ color: "var(--text-primary)" }}
              >
                <Square className="h-3.5 w-3.5" strokeWidth={1.5} />
                Cancelar
              </button>
            </div>

            <div
              className="h-2 w-full overflow-hidden rounded"
              style={{ backgroundColor: "var(--bg-raised)" }}
            >
              <div
                className="h-full"
                style={{
                  width: `${Math.max(percent, 3)}%`,
                  backgroundColor: "var(--accent)",
                  transition: "width 240ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
            </div>

            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Você pode fechar esta aba e voltar depois neste navegador; o processamento continua no
              servidor.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
                {needsRetry
                  ? doc.ocr_status === "cancelled"
                    ? "OCR cancelado"
                    : "OCR interrompido"
                  : "Reconhecimento de texto seletivo (OCR)"}
              </h2>
              <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                {needsRetry
                  ? doc.ocr_error ||
                    "O PDF original continua salvo nesta sessão. Você pode executar novamente."
                  : `Processa apenas as ${doc.scanned_pages.toLocaleString("pt-BR")} páginas escaneadas em português e preserva as ${doc.text_pages.toLocaleString("pt-BR")} com texto nativo.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label
                className="inline-flex items-center gap-2 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                <input
                  type="checkbox"
                  checked={forceOcr}
                  onChange={(e) => setForceOcr(e.target.checked)}
                />
                Forçar OCR em todas as páginas
              </label>

              <button
                type="button"
                onClick={() => onStartOcr(forceOcr)}
                className="inline-flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: "var(--btn-primary-bg)",
                  color: "var(--btn-primary-text)",
                }}
              >
                {needsRetry ? (
                  <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
                ) : (
                  <Play className="h-4 w-4" strokeWidth={1.5} />
                )}
                {needsRetry ? "Tentar OCR novamente" : "Aplicar OCR"}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
