import { AlertCircle, Loader2, ShieldCheck, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { OcrPanel } from "./components/OcrPanel";
import { Sidebar } from "./components/Sidebar";
import { SplitPanel } from "./components/SplitPanel";
import { StepGuide } from "./components/StepGuide";
import { UploadZone } from "./components/UploadZone";
import { useTheme } from "./hooks/useTheme";
import { useWorkspace } from "./hooks/useWorkspace";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const {
    expiresAt,
    document,
    documents,
    splits,
    loadingSession,
    uploading,
    uploadProgress,
    uploadLabel,
    splitting,
    deleting,
    downloadedOnce,
    error,
    clearError,
    dismissDownloadReminder,
    handleSelectDoc,
    handleUploadFiles,
    handleStartOcr,
    handleCancelOcr,
    handleSplit,
    handleDownload,
    handleDelete,
  } = useWorkspace();

  const [activeView, setActiveView] = useState<"workspace" | "upload">("workspace");

  useEffect(() => {
    if (document) {
      setActiveView("workspace");
    } else {
      setActiveView("upload");
    }
  }, [document?.id]);

  const baseName = document?.filename.replace(/\.pdf$/i, "") || "processo";

  return (
    <div
      className="grid min-h-screen w-full grid-cols-1 lg:grid-cols-[268px_1fr]"
      style={{ backgroundColor: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      <Sidebar
        doc={document}
        documents={documents}
        expiresAt={expiresAt}
        activeView={activeView}
        theme={theme}
        deleting={deleting}
        onSelectDoc={handleSelectDoc}
        onSelectView={setActiveView}
        onToggleTheme={toggleTheme}
        onDownload={handleDownload}
        onDelete={handleDelete}
      />

      <main className="min-w-0 p-6 lg:px-10 lg:py-8">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6">
        {error && (
          <div
            className="flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm"
            style={{
              backgroundColor: "var(--neg-soft)",
              border: "1px solid rgba(229, 72, 77, 0.3)",
              color: "var(--neg)",
            }}
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={clearError}
              className="rounded p-0.5 opacity-80 hover:opacity-100"
              aria-label="Fechar aviso"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        )}

        {/* Post-download privacy deletion reminder */}
        {document && downloadedOnce && (
          <div
            className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs"
            style={{ borderColor: "var(--pos)" }}
          >
            <div className="flex items-center gap-2.5" style={{ color: "var(--text-primary)" }}>
              <ShieldCheck
                className="h-4 w-4 shrink-0"
                strokeWidth={1.5}
                style={{ color: "var(--pos)" }}
              />
              <span>
                Arquivos baixados no seu computador. Deseja excluir este processo do sistema agora
                para manter o sigilo?
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-white disabled:opacity-50"
                style={{ backgroundColor: "var(--neg)" }}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                {deleting ? "Excluindo" : "Excluir agora"}
              </button>
              <button
                type="button"
                onClick={dismissDownloadReminder}
                className="surface-raised h-8 rounded-md px-2.5 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                {expiresAt ? "Manter por 24h" : "Manter salvo"}
              </button>
            </div>
          </div>
        )}

        <StepGuide doc={document} splits={splits} />

        {loadingSession ? (
          <div
            className="surface-card flex items-center justify-center gap-2 rounded-2xl py-16 text-sm"
            style={{ color: "var(--text-muted)" }}
          >
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
            Recuperando sessão privada
          </div>
        ) : !document || activeView === "upload" ? (
          <UploadZone
            uploading={uploading}
            uploadProgress={uploadProgress}
            uploadLabel={uploadLabel}
            hasActiveDoc={documents.length > 0}
            isOfflineDesktop={!expiresAt}
            onUpload={async (files) => {
              await handleUploadFiles(files);
              setActiveView("workspace");
            }}
          />
        ) : (
          <>
            {/* Top Bar */}
            <header
              className="flex flex-wrap items-end justify-between gap-4 pb-5"
              style={{ borderBottom: "1px solid var(--border-hairline)" }}
            >
              <div className="min-w-0">
                <h1
                  className="truncate text-2xl font-medium tracking-tight"
                  style={{ color: "var(--text-primary)" }}
                  title={document.filename}
                >
                  {document.filename}
                </h1>
                <p
                  className="font-mono-num mt-1 text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  {formatBytes(document.size_bytes)} · Leitura em português · Progresso salvo
                  automaticamente
                </p>
              </div>

              {splits.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    handleDownload(
                      `/documents/${document.id}/download/zip?include_txt=true`,
                      `${baseName}_partes.zip`
                    )
                  }
                  className="inline-flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: "var(--btn-primary-bg)",
                    color: "var(--btn-primary-text)",
                  }}
                >
                  Baixar partes (.zip)
                </button>
              )}
            </header>

            <OcrPanel
              doc={document}
              onStartOcr={handleStartOcr}
              onCancelOcr={handleCancelOcr}
            />

            <SplitPanel
              doc={document}
              splits={splits}
              splitting={splitting}
              onSplit={handleSplit}
              onDownload={handleDownload}
            />
          </>
        )}
        </div>
      </main>
    </div>
  );
}
