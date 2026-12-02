import { FileUp, Lock } from "lucide-react";
import { useRef, useState } from "react";

interface UploadZoneProps {
  uploading: boolean;
  uploadProgress: number;
  uploadLabel?: string | null;
  hasActiveDoc: boolean;
  isOfflineDesktop?: boolean;
  onUpload: (files: File[]) => Promise<void>;
}

const MAX_MB = 100;

export function UploadZone({
  uploading,
  uploadProgress,
  uploadLabel,
  hasActiveDoc,
  isOfflineDesktop = false,
  onUpload,
}: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFiles = async (fileList: FileList | null | undefined) => {
    if (!fileList || fileList.length === 0) return;
    setLocalError(null);
    const valid: File[] = [];
    for (const file of Array.from(fileList)) {
      if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
        setLocalError(`Arquivo inválido: "${file.name}". Selecione apenas arquivos PDF`);
        return;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        setLocalError(`"${file.name}" excede o limite de ${MAX_MB} MB`);
        return;
      }
      valid.push(file);
    }
    if (valid.length > 0) {
      await onUpload(valid);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Short plain-language explainer when starting fresh */}
      {!hasActiveDoc && (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="surface-card rounded-xl p-4">
            <p className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
              1. Envie o PDF dos autos
            </p>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Aceita processos extensos (até {MAX_MB} MB e mais de 1.200 páginas), inclusive autos
              antigos digitalizados do e-SAJ ou PJe.
            </p>
          </div>
          <div className="surface-card rounded-xl p-4">
            <p className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
              2. Leitura automática das imagens
            </p>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Transformamos páginas escaneadas em texto pesquisável em português, preservando o que
              já está legível.
            </p>
          </div>
          <div className="surface-card rounded-xl p-4">
            <p className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
              3. Pronto para a IA, com sigilo
            </p>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Divida no tamanho ideal para ChatGPT, Claude ou Gemini, baixe os arquivos e exclua
              tudo imediatamente.
            </p>
          </div>
        </section>
      )}

      <section className="surface-card rounded-2xl p-6">
        <div className="mb-5">
          <h1
            className="text-xl font-medium tracking-tight"
            style={{ color: "var(--text-primary)" }}
          >
            {hasActiveDoc ? "Adicionar novos processos em PDF" : "Envie os arquivos PDF dos processos"}
          </h1>
          <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
            {hasActiveDoc
              ? "Os processos anteriores continuam salvos na barra lateral e podem rodar leitura em paralelo."
              : "Você pode selecionar um ou vários PDFs de uma vez. Sem cadastro e sem login."}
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
            void handleFiles(e.dataTransfer.files);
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
            multiple
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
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
              ? `${uploadLabel || "Enviando"} · ${uploadProgress}%`
              : "Arraste um ou mais PDFs aqui ou clique para escolher no computador"}
          </p>
          <p className="font-mono-num mt-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
            Formato PDF · Até {MAX_MB} MB
          </p>

          {uploading && (
            <div
              className="mt-5 h-2 w-full max-w-sm overflow-hidden rounded"
              style={{ backgroundColor: "var(--bg-raised)" }}
            >
              <div
                className="h-full"
                style={{
                  width: `${Math.max(uploadProgress, 6)}%`,
                  backgroundColor: "var(--accent)",
                  transition: "width 200ms cubic-bezier(0.22, 1, 0.36, 1)",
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
            {isOfflineDesktop
              ? "Processamento 100% local neste computador. Seus autos nunca saem da sua máquina e permanecem salvos até você optar por excluí-los."
              : "Privacidade garantida: nenhuma outra pessoa pode visualizar seu arquivo. Você pode fechar esta aba e voltar depois neste mesmo navegador; após 24 horas sem atividade (ou ao clicar em excluir), tudo é apagado definitivamente."}
          </span>
        </div>
      </section>
    </div>
  );
}
