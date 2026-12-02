import { Clock, Lock, Scale, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

interface HeaderProps {
  expiresAt: string | null;
  hasDocument: boolean;
  deleting: boolean;
  onDelete: () => Promise<void>;
}

function formatRemaining(expiresAt: string | null): string | null {
  if (!expiresAt) return null;
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) return "Expirando em breve";
  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
}

export function Header({ expiresAt, hasDocument, deleting, onDelete }: HeaderProps) {
  const [confirming, setConfirming] = useState(false);
  const [remaining, setRemaining] = useState<string | null>(() => formatRemaining(expiresAt));

  useEffect(() => {
    setRemaining(formatRemaining(expiresAt));
    const timer = window.setInterval(() => {
      setRemaining(formatRemaining(expiresAt));
    }, 30000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  useEffect(() => {
    if (!hasDocument) setConfirming(false);
  }, [hasDocument]);

  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-amber-400">
            <Scale className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">AutosOCR</h1>
            <p className="text-xs text-slate-500">
              OCR e divisão de processos jurídicos para análise com IA
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
            <Lock className="h-3.5 w-3.5" />
            Sessão privada neste navegador
          </span>

          {hasDocument && remaining && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-stone-100 px-3 py-1 text-xs font-medium text-slate-700"
              title="Exclusão automática após 24 horas sem atividade"
            >
              <Clock className="h-3.5 w-3.5 text-slate-500" />
              Expira em {remaining}
            </span>
          )}

          {hasDocument && !confirming && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir processo agora
            </button>
          )}

          {hasDocument && confirming && (
            <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1">
              <span className="text-xs font-medium text-red-800">Apagar tudo permanentemente?</span>
              <button
                type="button"
                onClick={async () => {
                  await onDelete();
                  setConfirming(false);
                }}
                disabled={deleting}
                className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Apagando..." : "Sim, excluir"}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={deleting}
                className="rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
