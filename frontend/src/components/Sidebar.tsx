import {
  Download,
  FileText,
  FileUp,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { Theme } from "../hooks/useTheme";
import { apiClient } from "../services/apiClient";
import type { DocumentInfo } from "../types/api";

declare global {
  interface Window {
    autosOcrDesktop?: {
      checkForUpdates: () => Promise<{
        status: "available" | "up-to-date" | "error";
        latestVersion?: string;
        message?: string;
      }>;
    };
  }
}

interface SidebarProps {
  doc: DocumentInfo | null;
  documents: DocumentInfo[];
  expiresAt: string | null;
  activeView: "workspace" | "upload";
  theme: Theme;
  deleting: boolean;
  onSelectDoc: (docId: string) => void;
  onSelectView: (view: "workspace" | "upload") => void;
  onToggleTheme: () => void;
  onDownload: (path: string, filename: string) => Promise<void>;
  onDelete: () => Promise<void>;
}

function formatRemaining(expiresAt: string | null): string | null {
  if (!expiresAt) return null;
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) return "Expirando";
  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
}

function statusDot(doc: DocumentInfo | null): { color: string; label: string } {
  if (!doc) return { color: "var(--text-muted)", label: "Aguardando PDF" };
  if (doc.ocr_status === "running" || doc.ocr_status === "queued") {
    return { color: "var(--accent)", label: "Lendo páginas" };
  }
  if (doc.scanned_pages === 0 || (doc.ocr_status === "completed" && doc.has_ocr_pdf)) {
    return { color: "var(--pos)", label: "Pronto para IA" };
  }
  if (doc.ocr_status === "failed" || doc.ocr_status === "interrupted") {
    return { color: "var(--neg)", label: "Interrompido" };
  }
  return { color: "var(--accent)", label: "Precisa de leitura" };
}

export function Sidebar({
  doc,
  documents,
  expiresAt,
  activeView,
  theme,
  deleting,
  onSelectDoc,
  onSelectView,
  onToggleTheme,
  onDownload,
  onDelete,
}: SidebarProps) {
  const [confirming, setConfirming] = useState(false);
  const [remaining, setRemaining] = useState<string | null>(() => formatRemaining(expiresAt));
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [updateCheckState, setUpdateCheckState] = useState<
    "idle" | "checking" | "up-to-date" | "available" | "error"
  >("idle");

  useEffect(() => {
    apiClient
      .getVersion()
      .then((info) => setAppVersion(info.version))
      .catch(() => {});
  }, []);

  const handleManualUpdateCheck = async () => {
    if (!window.autosOcrDesktop || updateCheckState === "checking") return;
    setUpdateCheckState("checking");
    try {
      const res = await window.autosOcrDesktop.checkForUpdates();
      setUpdateCheckState(res.status);
      if (res.status !== "available") {
        window.setTimeout(() => setUpdateCheckState("idle"), 3500);
      }
    } catch {
      setUpdateCheckState("error");
      window.setTimeout(() => setUpdateCheckState("idle"), 3500);
    }
  };

  useEffect(() => {
    setRemaining(formatRemaining(expiresAt));
    const timer = window.setInterval(() => setRemaining(formatRemaining(expiresAt)), 30000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  useEffect(() => {
    if (!doc) setConfirming(false);
  }, [doc]);

  const status = statusDot(doc);
  const isOcrRunning = doc?.ocr_status === "running" || doc?.ocr_status === "queued";
  const baseName = doc?.filename.replace(/\.pdf$/i, "") || "processo";

  return (
    <aside
      className="flex flex-col justify-between gap-6 p-5 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto"
      style={{
        backgroundColor: "var(--bg-deep)",
        borderRight: "1px solid var(--border-hairline)",
      }}
    >
      <div>
        {/* Brand + Signature Live Status Dot */}
        <div
          className="flex items-center justify-between pb-4"
          style={{ borderBottom: "1px solid var(--border-hairline)" }}
        >
          <span className="inline-flex items-center gap-2.5">
            <img
              src="/icon-192.png"
              alt="AutosOCR"
              className="h-6 w-6 rounded-md object-cover"
            />
            <span
              className="text-base font-semibold tracking-tight"
              style={{ color: "var(--text-primary)" }}
            >
              AutosOCR
            </span>
          </span>
          <span
            className="inline-flex items-center gap-2 text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: status.color }}
            />
            {status.label}
          </span>
        </div>

        {/* Navigation & Loaded Documents List */}
        <div className="mt-6 mb-2 flex items-center justify-between">
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {documents.length > 0 ? `Processos (${documents.length})` : "Fluxo do processo"}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => onSelectView("upload")}
            className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors"
            style={
              activeView === "upload" || !doc
                ? {
                    backgroundColor: "var(--bg-raised)",
                    color: "var(--text-primary)",
                    boxShadow: "var(--top-highlight)",
                  }
                : { color: "var(--text-secondary)" }
            }
          >
            <FileUp className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{documents.length > 0 ? "Adicionar PDFs" : "Enviar PDF"}</span>
          </button>

          {documents.map((item) => {
            const isSelected = activeView === "workspace" && doc?.id === item.id;
            const itemStatus = statusDot(item);
            const itemPct =
              item.total_pages > 0
                ? Math.min(100, Math.round((item.processed_pages / item.total_pages) * 100))
                : 0;
            const badge =
              item.ocr_status === "running"
                ? `${itemPct}%`
                : item.ocr_status === "queued"
                  ? "Fila"
                  : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectDoc(item.id);
                  onSelectView("workspace");
                }}
                className="flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-xs font-medium transition-colors hover:bg-[var(--bg-card)]"
                style={
                  isSelected
                    ? {
                        backgroundColor: "var(--bg-raised)",
                        color: "var(--text-primary)",
                        boxShadow: "var(--top-highlight)",
                      }
                    : { color: "var(--text-secondary)" }
                }
                title={item.filename}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: itemStatus.color }}
                  />
                  <span className="truncate">{item.filename}</span>
                </span>
                {badge && (
                  <span
                    className="font-mono-num shrink-0 text-[11px]"
                    style={{ color: "var(--accent)" }}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Full Export Shortcuts */}
        {doc && (
          <>
            <p className="mt-6 mb-2 text-xs" style={{ color: "var(--text-muted)" }}>
              Exportação completa
            </p>
            <div className="flex flex-col gap-1">
              <button
                type="button"
                disabled={isOcrRunning}
                onClick={() =>
                  onDownload(
                    `/documents/${doc.id}/download/full-pdf`,
                    `${baseName}${doc.has_ocr_pdf ? "_ocr" : ""}.pdf`
                  )
                }
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors hover:bg-[var(--bg-card)] disabled:opacity-40"
                style={{ color: "var(--text-secondary)" }}
              >
                <Download className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>{doc.has_ocr_pdf ? "PDF pesquisável" : "PDF original"}</span>
              </button>
              <button
                type="button"
                disabled={isOcrRunning}
                onClick={() =>
                  onDownload(`/documents/${doc.id}/download/full-txt`, `${baseName}.txt`)
                }
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors hover:bg-[var(--bg-card)] disabled:opacity-40"
                style={{ color: "var(--text-secondary)" }}
              >
                <FileText className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>Texto extraído (.txt)</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* Bottom: Theme Toggle + Privacy Session + Delete */}
      <div
        className="flex flex-col gap-3 pt-4"
        style={{ borderTop: "1px solid var(--border-hairline)" }}
      >
        <button
          type="button"
          onClick={onToggleTheme}
          className="surface-raised flex h-9 w-full items-center justify-between rounded-lg px-3 text-xs font-medium transition-colors"
          style={{ color: "var(--text-secondary)" }}
        >
          <span className="inline-flex items-center gap-2">
            {theme === "dark" ? (
              <Sun className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <Moon className="h-4 w-4" strokeWidth={1.5} />
            )}
            {theme === "dark" ? "Tema claro" : "Tema escuro"}
          </span>
          <span className="font-mono-num" style={{ color: "var(--text-muted)" }}>
            {theme === "dark" ? "Dark" : "Light"}
          </span>
        </button>

        <div className="space-y-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
          <div>
            {expiresAt
              ? "Acesso exclusivo deste navegador"
              : "Salvo localmente neste computador"}
          </div>
          {doc && remaining && (
            <div className="font-mono-num" style={{ color: "var(--text-secondary)" }}>
              Exclusão automática em {remaining}
            </div>
          )}
        </div>

        {doc && !confirming && (
          <button
            type="button"
            disabled={deleting}
            onClick={() => setConfirming(true)}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors hover:bg-[var(--neg-soft)] disabled:opacity-50"
            style={{
              border: "1px solid rgba(229, 72, 77, 0.32)",
              color: "var(--neg)",
            }}
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            Excluir processo agora
          </button>
        )}

        {doc && confirming && (
          <div
            className="flex flex-col gap-2 rounded-lg p-3"
            style={{
              backgroundColor: "var(--neg-soft)",
              border: "1px solid rgba(229, 72, 77, 0.32)",
            }}
          >
            <span className="text-xs font-medium" style={{ color: "var(--neg)" }}>
              Apagar arquivos permanentemente?
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  await onDelete();
                  setConfirming(false);
                }}
                className="flex-1 rounded-md py-1.5 text-xs font-medium text-white transition-opacity disabled:opacity-50"
                style={{ backgroundColor: "var(--neg)" }}
              >
                {deleting ? "Apagando" : "Confirmar"}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirming(false)}
                className="surface-raised flex-1 rounded-md py-1.5 text-xs font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* Minimalist version + desktop update check */}
        {appVersion && (
          <div
            className="flex items-center justify-between pt-2 text-[11px]"
            style={{
              borderTop: "1px solid var(--border-hairline)",
              color: "var(--text-muted)",
            }}
          >
            <span className="font-mono-num">v{appVersion}</span>
            {typeof window !== "undefined" && window.autosOcrDesktop && (
              <button
                type="button"
                onClick={handleManualUpdateCheck}
                disabled={updateCheckState === "checking"}
                className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 transition-colors hover:text-[var(--text-primary)] disabled:opacity-60"
                style={{
                  color:
                    updateCheckState === "up-to-date"
                      ? "var(--pos)"
                      : updateCheckState === "available"
                        ? "var(--accent)"
                        : updateCheckState === "error"
                          ? "var(--neg)"
                          : "var(--text-muted)",
                }}
                title="Verificar se há nova versão disponível"
              >
                <RefreshCw
                  className={`h-3 w-3 ${updateCheckState === "checking" ? "animate-spin" : ""}`}
                  strokeWidth={1.5}
                />
                <span>
                  {updateCheckState === "checking"
                    ? "Verificando"
                    : updateCheckState === "up-to-date"
                      ? "Atualizado"
                      : updateCheckState === "available"
                        ? "Nova versão"
                        : updateCheckState === "error"
                          ? "Sem conexão"
                          : "Verificar"}
                </span>
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
