import { FileUp, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";

interface UploadZoneProps {
  uploading: boolean;
  uploadProgress: number;
  hasActiveDoc: boolean;
  onUpload: (file: File) => Promise<void>;
}

const MAX_MB = 100;

export function UploadZone({
  uploading,
  uploadProgress,
  hasActiveDoc,
  onUpload,
}: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setLocalError(null);
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setLocalError("Selecione um arquivo no formato PDF.");
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setLocalError(`O arquivo excede o limite de ${MAX_MB} MB.`);
      return;
    }
    await onUpload(file);
  };

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-xs">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {hasActiveDoc ? "Substituir processo atual" : "1. Envie o PDF dos autos"}
          </h2>
          <p className="text-sm text-slate-500">
            {hasActiveDoc
              ? "Ao enviar um novo PDF, o processo anterior e suas partes são excluídos imediatamente."
              : "Analisamos automaticamente quais páginas já têm texto e quais precisam de OCR."}
          </p>
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFile(e.dataTransfer.files?.[0]);
        }}
        onClick={() => !uploading && inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
          dragging
            ? "border-slate-900 bg-stone-100"
            : "border-stone-300 bg-stone-50/70 hover:border-slate-400 hover:bg-stone-100/60"
        } ${uploading ? "pointer-events-none opacity-75" : ""}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            void handleFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-900/5 text-slate-700">
          <FileUp className="h-6 w-6" />
        </div>
        <p className="text-sm font-medium text-slate-900">
          {uploading
            ? `Enviando e analisando páginas... ${uploadProgress}%`
            : "Arraste o PDF aqui ou clique para selecionar"}
        </p>
        <p className="mt-1 text-xs text-slate-500">PDF até {MAX_MB} MB · Suporta autos extensos (1.200+ páginas)</p>

        {uploading && (
          <div className="mt-4 h-2 w-full max-w-sm overflow-hidden rounded-full bg-stone-200">
            <div
              className="h-full rounded-full bg-slate-900 transition-all duration-200"
              style={{ width: `${Math.max(uploadProgress, 6)}%` }}
            />
          </div>
        )}
      </div>

      {localError && (
        <p className="mt-3 text-sm font-medium text-red-700">{localError}</p>
      )}

      <div className="mt-4 flex items-start gap-2 rounded-lg bg-stone-50 px-3.5 py-2.5 text-xs text-slate-600">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
        <span>
          <strong>Acesso exclusivo:</strong> somente este navegador acessa o arquivo enviado. Você pode
          fechar a aba e voltar depois; após <strong>24 horas sem atividade</strong> (ou ao clicar em
          excluir), tudo é apagado definitivamente.
        </span>
      </div>
    </section>
  );
}
