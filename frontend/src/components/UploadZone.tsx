import { FileUp, Lock } from "lucide-react";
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
      setLocalError("Selecione um arquivo no formato PDF");
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setLocalError(`O arquivo excede o limite de ${MAX_MB} MB`);
      return;
    }
    await onUpload(file);
  };

  return (
    <section className="surface-card rounded-2xl p-6">
      <div className="mb-5">
        <h1
          className="text-xl font-medium tracking-tight"
          style={{ color: "var(--text-primary)" }}
        >
          {hasActiveDoc ? "Enviar novo processo em PDF" : "Prepare autos em PDF para análise com IA"}
        </h1>
        <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
          {hasActiveDoc
            ? "O processo anterior e suas partes divididas são apagados automaticamente ao carregar um novo arquivo."
            : "Detectamos quais páginas já possuem texto, aplicamos OCR apenas nas escaneadas e dividimos o PDF em partes menores."}
        </p>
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
        className="flex cursor-pointer flex-col items-center justify-center rounded-xl px-6 py-12 text-center transition-colors"
        style={{
          backgroundColor: dragging ? "var(--bg-raised)" : "var(--bg-page)",
          border: `1px dashed ${dragging ? "var(--accent)" : "var(--border-strong)"}`,
          opacity: uploading ? 0.75 : 1,
          pointerEvents: uploading ? "none" : "auto",
        }}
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
        <div
          className="surface-raised mb-4 flex h-11 w-11 items-center justify-center rounded-lg"
          style={{ color: "var(--text-secondary)" }}
        >
          <FileUp className="h-4 w-4" strokeWidth={1.5} />
        </div>
        <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          {uploading
            ? `Enviando e analisando páginas · ${uploadProgress}%`
            : "Arraste o PDF dos autos aqui ou clique para selecionar"}
        </p>
        <p className="font-mono-num mt-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
          PDF até {MAX_MB} MB · Suporta autos extensos (1.200+ páginas)
        </p>

        {uploading && (
          <div
            className="mt-5 h-2 w-full max-w-sm overflow-hidden rounded"
            style={{ backgroundColor: "var(--bg-raised)" }}
          >
            <div
              className="h-full transition-[transform] duration-200"
              style={{
                width: `${Math.max(uploadProgress, 6)}%`,
                backgroundColor: "var(--accent)",
              }}
            />
          </div>
        )}
      </div>

      {localError && (
        <p className="mt-3 text-sm font-medium" style={{ color: "var(--neg)" }}>
          {localError}
        </p>
      )}

      <div
        className="mt-5 flex items-start gap-2.5 rounded-lg px-3.5 py-3 text-xs"
        style={{
          backgroundColor: "var(--bg-page)",
          border: "1px solid var(--border-hairline)",
          color: "var(--text-secondary)",
        }}
      >
        <Lock className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
        <span>
          Acesso restrito a este navegador. Se fechar a aba e voltar depois, o processo continua
          disponível por até 24 horas sem atividade, ou pode ser excluído imediatamente.
        </span>
      </div>
    </section>
  );
}
