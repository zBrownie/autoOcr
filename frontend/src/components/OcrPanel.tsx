import { Bell, Loader2, Play, RotateCcw, Square } from "lucide-react";
import { useState } from "react";
import type { DocumentInfo, OcrOptions } from "../types/api";

interface OcrPanelProps {
  doc: DocumentInfo;
  onStartOcr: (options?: OcrOptions) => Promise<void>;
  onCancelOcr: () => Promise<void>;
}

function formatEta(seconds: number | null): string | null {
  if (seconds == null || seconds <= 0) return null;
  if (seconds < 60) return "menos de 1 min";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `~${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `~${h}h ${m.toString().padStart(2, "0")}m`;
}

export function OcrPanel({ doc, onStartOcr, onCancelOcr }: OcrPanelProps) {
  const [forceOcr, setForceOcr] = useState(false);
  const [rangeMode, setRangeMode] = useState<"all" | "partial">("all");
  const [startPage, setStartPage] = useState<number>(1);
  const [endPage, setEndPage] = useState<number>(doc.total_pages);
  const [notifStatus, setNotifStatus] = useState<string>(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "denied"
  );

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

  const etaText = formatEta(doc.estimated_remaining_seconds);

  const handleEnableNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifStatus(perm);
    } catch {
      // Ignore
    }
  };

  const triggerStart = (overrideForce?: boolean) => {
    const opts: OcrOptions = {
      forceOcr: overrideForce ?? forceOcr,
    };
    if (rangeMode === "partial") {
      opts.startPage = startPage;
      opts.endPage = endPage;
    }
    void onStartOcr(opts);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* 4 Compact Stat Cards */}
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
            Já legíveis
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
            Escaneadas (imagens)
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
            Leitura concluída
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

      {/* Step 2 Card */}
      <section className="surface-card rounded-2xl p-6">
        {doc.scanned_pages === 0 && !isRunning && !isCompleted ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
                Passo 2 · Todas as páginas já estão legíveis para IA
              </h2>
              <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                Você já pode ir direto para o Passo 3 abaixo. Se notar páginas escaneadas com
                carimbo digital, clique ao lado para reprocessar tudo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => triggerStart(true)}
              className="surface-raised inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors"
              style={{ color: "var(--text-primary)" }}
            >
              <Play className="h-4 w-4" strokeWidth={1.5} />
              Reprocessar todas as páginas
            </button>
          </div>
        ) : isCompleted ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
                Passo 2 · Leitura de texto concluída
              </h2>
              <p className="font-mono-num mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                {doc.ocr_pages_done.toLocaleString("pt-BR")} páginas escaneadas convertidas em
                texto · {doc.text_pages.toLocaleString("pt-BR")} preservadas
              </p>
            </div>
            <span className="font-mono-num text-xs font-medium" style={{ color: "var(--pos)" }}>
              Siga para o Passo 3 abaixo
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
                    ? "Na fila aguardando início da leitura"
                    : "Lendo páginas escaneadas"}
                </div>
                <p
                  className="font-mono-num mt-1 text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Página {doc.processed_pages.toLocaleString("pt-BR")} de{" "}
                  {doc.total_pages.toLocaleString("pt-BR")}
                  {etaText ? ` · Tempo estimado restante: ${etaText}` : ""}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {notifStatus === "default" && (
                  <button
                    type="button"
                    onClick={handleEnableNotifications}
                    className="surface-raised inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <Bell className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Avisar quando terminar
                  </button>
                )}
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
              Você pode minimizar ou fechar esta aba e voltar depois neste mesmo navegador; a
              leitura continua sendo salva em lotes automaticamente.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-medium" style={{ color: "var(--text-primary)" }}>
                  {needsRetry
                    ? doc.ocr_status === "cancelled"
                      ? "Passo 2 · Leitura cancelada"
                      : "Passo 2 · Leitura interrompida (progresso salvo)"
                    : "Passo 2 · Converter páginas escaneadas em texto"}
                </h2>
                <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                  {needsRetry
                    ? doc.ocr_error ||
                      "Os lotes já concluídos foram salvos. Clique ao lado para continuar de onde parou."
                    : `Encontramos ${doc.scanned_pages.toLocaleString("pt-BR")} páginas em imagem que as IAs não conseguem ler ainda. Clique ao lado para convertê-las em texto pesquisável.`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => triggerStart()}
                className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-4 text-xs font-medium transition-colors"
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
                {needsRetry ? "Continuar leitura" : "Iniciar leitura das páginas"}
              </button>
            </div>

            {/* Optional simple range & force controls */}
            <div
              className="flex flex-wrap items-center justify-between gap-4 pt-3 text-xs"
              style={{ borderTop: "1px solid var(--border-hairline)" }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRangeMode("all")}
                  className="h-8 rounded-md px-2.5 font-medium transition-colors"
                  style={{
                    backgroundColor: rangeMode === "all" ? "var(--bg-raised)" : "transparent",
                    border: `1px solid ${
                      rangeMode === "all" ? "var(--accent)" : "var(--border-hairline)"
                    }`,
                    color:
                      rangeMode === "all" ? "var(--text-primary)" : "var(--text-secondary)",
                  }}
                >
                  Ler processo inteiro
                </button>
                <button
                  type="button"
                  onClick={() => setRangeMode("partial")}
                  className="h-8 rounded-md px-2.5 font-medium transition-colors"
                  style={{
                    backgroundColor: rangeMode === "partial" ? "var(--bg-raised)" : "transparent",
                    border: `1px solid ${
                      rangeMode === "partial" ? "var(--accent)" : "var(--border-hairline)"
                    }`,
                    color:
                      rangeMode === "partial" ? "var(--text-primary)" : "var(--text-secondary)",
                  }}
                >
                  Ler apenas um trecho
                </button>

                {rangeMode === "partial" && (
                  <div className="flex items-center gap-2">
                    <span style={{ color: "var(--text-muted)" }}>Páginas</span>
                    <input
                      type="number"
                      min={1}
                      max={doc.total_pages}
                      value={startPage}
                      onChange={(e) => setStartPage(Math.max(1, Number(e.target.value) || 1))}
                      aria-label="Página inicial"
                      className="font-mono-num h-8 w-20 rounded-md px-2"
                      style={{
                        backgroundColor: "var(--bg-page)",
                        border: "1px solid var(--border-strong)",
                        color: "var(--text-primary)",
                      }}
                    />
                    <span style={{ color: "var(--text-muted)" }}>até</span>
                    <input
                      type="number"
                      min={1}
                      max={doc.total_pages}
                      value={endPage}
                      onChange={(e) =>
                        setEndPage(
                          Math.min(doc.total_pages, Math.max(1, Number(e.target.value) || 1))
                        )
                      }
                      aria-label="Página final"
                      className="font-mono-num h-8 w-20 rounded-md px-2"
                      style={{
                        backgroundColor: "var(--bg-page)",
                        border: "1px solid var(--border-strong)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </div>
                )}
              </div>

              <label
                className="inline-flex items-center gap-2"
                style={{ color: "var(--text-secondary)" }}
              >
                <input
                  type="checkbox"
                  checked={forceOcr}
                  onChange={(e) => setForceOcr(e.target.checked)}
                />
                Reprocessar todas as páginas (mesmo com carimbo digital)
              </label>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
