import { AlertCircle, Loader2, X } from "lucide-react";
import { Header } from "./components/Header";
import { OcrPanel } from "./components/OcrPanel";
import { SplitPanel } from "./components/SplitPanel";
import { UploadZone } from "./components/UploadZone";
import { useWorkspace } from "./hooks/useWorkspace";

export default function App() {
  const {
    expiresAt,
    document,
    splits,
    loadingSession,
    uploading,
    uploadProgress,
    splitting,
    deleting,
    error,
    clearError,
    handleUpload,
    handleStartOcr,
    handleCancelOcr,
    handleSplit,
    handleDownload,
    handleDelete,
  } = useWorkspace();

  return (
    <div className="min-h-screen bg-stone-50 text-slate-900">
      <Header
        expiresAt={expiresAt}
        hasDocument={Boolean(document)}
        deleting={deleting}
        onDelete={handleDelete}
      />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {error && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={clearError}
              className="rounded p-0.5 text-red-600 hover:bg-red-100"
              aria-label="Fechar aviso"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {loadingSession ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Recuperando sua sessão privada...
          </div>
        ) : (
          <>
            {!document && (
              <UploadZone
                uploading={uploading}
                uploadProgress={uploadProgress}
                hasActiveDoc={false}
                onUpload={handleUpload}
              />
            )}

            {document && (
              <>
                <OcrPanel
                  doc={document}
                  onStartOcr={handleStartOcr}
                  onCancelOcr={handleCancelOcr}
                  onDownload={handleDownload}
                />
                <SplitPanel
                  doc={document}
                  splits={splits}
                  splitting={splitting}
                  onSplit={handleSplit}
                  onDownload={handleDownload}
                />
                <UploadZone
                  uploading={uploading}
                  uploadProgress={uploadProgress}
                  hasActiveDoc={true}
                  onUpload={handleUpload}
                />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
