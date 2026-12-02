import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiClient } from "../services/apiClient";
import type { DocumentInfo, OcrOptions, SplitPart, SplitPayload } from "../types/api";

export function useWorkspace() {
  const [token, setToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [splitsByDoc, setSplitsByDoc] = useState<Record<string, SplitPart[]>>({});
  const [loadingSession, setLoadingSession] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadLabel, setUploadLabel] = useState<string | null>(null);
  const [splitting, setSplitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [downloadedOnce, setDownloadedOnce] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prevStatusesRef = useRef<Record<string, string>>({});

  const document = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? null,
    [documents, activeDocId]
  );

  const splits = useMemo(
    () => (activeDocId ? splitsByDoc[activeDocId] ?? [] : []),
    [activeDocId, splitsByDoc]
  );

  const initSession = useCallback(async () => {
    setLoadingSession(true);
    setError(null);
    try {
      const { token: t, state } = await apiClient.ensureSession();
      setToken(t);
      setExpiresAt(state.expires_at);
      const list = state.documents ?? (state.document ? [state.document] : []);
      setDocuments(list);
      const initialId = state.document?.id ?? list[0]?.id ?? null;
      setActiveDocId(initialId);
      if (initialId) {
        setSplitsByDoc({ [initialId]: state.splits || [] });
      }
      const statusMap: Record<string, string> = {};
      for (const d of list) statusMap[d.id] = d.ocr_status;
      prevStatusesRef.current = statusMap;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível iniciar a sessão.");
    } finally {
      setLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    initSession();
  }, [initSession]);

  // Notify browser when any document finishes OCR
  useEffect(() => {
    const prev = prevStatusesRef.current;
    const next: Record<string, string> = {};
    for (const d of documents) {
      next[d.id] = d.ocr_status;
      if ((prev[d.id] === "running" || prev[d.id] === "queued") && d.ocr_status === "completed") {
        try {
          if (
            typeof window !== "undefined" &&
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            new Notification("AutosOCR — Leitura concluída", {
              body: `O processo ${d.filename} está pronto para dividir e baixar.`,
            });
          }
        } catch {
          // Ignore
        }
      }
    }
    prevStatusesRef.current = next;
  }, [documents]);

  // Poll ALL documents currently queued or running in parallel
  const activeOcrKey = useMemo(
    () =>
      documents
        .filter((d) => d.ocr_status === "queued" || d.ocr_status === "running")
        .map((d) => d.id)
        .sort()
        .join(","),
    [documents]
  );

  useEffect(() => {
    if (!token || !activeOcrKey) return;
    const idsToPoll = activeOcrKey.split(",");

    const timer = window.setInterval(async () => {
      await Promise.all(
        idsToPoll.map(async (id) => {
          try {
            const res = await apiClient.getStatus(token, id);
            if (res.document) {
              setDocuments((prev) =>
                prev.map((d) => (d.id === id ? res.document! : d))
              );
              setSplitsByDoc((prev) => ({ ...prev, [id]: res.splits || [] }));
              setExpiresAt(res.expires_at);
            }
          } catch (err) {
            if (err instanceof ApiError && err.status === 404) {
              setDocuments((prev) => prev.filter((d) => d.id !== id));
            }
          }
        })
      );
    }, 2500);

    return () => window.clearInterval(timer);
  }, [token, activeOcrKey]);

  const handleSelectDoc = useCallback(
    async (docId: string) => {
      setActiveDocId(docId);
      setDownloadedOnce(false);
      if (!token) return;
      try {
        const res = await apiClient.getStatus(token, docId);
        if (res.document) {
          setDocuments((prev) => prev.map((d) => (d.id === docId ? res.document! : d)));
          setSplitsByDoc((prev) => ({ ...prev, [docId]: res.splits || [] }));
        }
      } catch {
        // Keep cached version
      }
    },
    [token]
  );

  const handleUploadFiles = useCallback(
    async (files: File[]) => {
      if (!token || files.length === 0) return;
      setError(null);
      setUploading(true);
      setDownloadedOnce(false);
      try {
        let lastDocId: string | null = null;
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          setUploadProgress(0);
          setUploadLabel(
            files.length > 1
              ? `Enviando ${i + 1} de ${files.length}: ${file.name}`
              : `Enviando ${file.name}`
          );
          const res = await apiClient.uploadDocument(token, file, setUploadProgress);
          const nextList =
            res.documents ??
            (res.document ? [res.document] : []);
          setDocuments(nextList);
          if (res.document) {
            lastDocId = res.document.id;
            setSplitsByDoc((prev) => ({ ...prev, [res.document!.id]: [] }));
          }
          setExpiresAt(res.expires_at);
        }
        if (lastDocId) {
          setActiveDocId(lastDocId);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao enviar o PDF.");
      } finally {
        setUploading(false);
        setUploadLabel(null);
      }
    },
    [token]
  );

  const handleStartOcr = useCallback(
    async (options: OcrOptions = {}) => {
      if (!token || !document) return;
      setError(null);
      try {
        const res = await apiClient.startOcr(token, document.id, options);
        setDocuments((prev) =>
          prev.map((d) => (d.id === document.id ? res.document : d))
        );
        setExpiresAt(res.expires_at);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao iniciar a leitura de texto.");
      }
    },
    [token, document]
  );

  const handleCancelOcr = useCallback(async () => {
    if (!token || !document) return;
    setError(null);
    try {
      const res = await apiClient.cancelOcr(token, document.id);
      setDocuments((prev) =>
        prev.map((d) => (d.id === document.id ? res.document : d))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao cancelar a leitura.");
    }
  }, [token, document]);

  const handleSplit = useCallback(
    async (payload: SplitPayload) => {
      if (!token || !document) return;
      setError(null);
      setSplitting(true);
      try {
        const res = await apiClient.splitDocument(token, document.id, payload);
        setSplitsByDoc((prev) => ({ ...prev, [document.id]: res.splits }));
        setExpiresAt(res.expires_at);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao dividir o PDF.");
      } finally {
        setSplitting(false);
      }
    },
    [token, document]
  );

  const handleDownload = useCallback(
    async (path: string, fallbackFilename: string) => {
      if (!token) return;
      setError(null);
      try {
        await apiClient.downloadFile(token, path, fallbackFilename);
        setDownloadedOnce(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao baixar arquivo.");
      }
    },
    [token]
  );

  const handleDelete = useCallback(async () => {
    if (!token || !document) return;
    setError(null);
    setDeleting(true);
    const deletingId = document.id;
    try {
      await apiClient.deleteDocument(token, deletingId);
      setDocuments((prev) => {
        const remaining = prev.filter((d) => d.id !== deletingId);
        setActiveDocId(remaining[0]?.id ?? null);
        return remaining;
      });
      setSplitsByDoc((prev) => {
        const next = { ...prev };
        delete next[deletingId];
        return next;
      });
      setDownloadedOnce(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao excluir o processo.");
    } finally {
      setDeleting(false);
    }
  }, [token, document]);

  return {
    expiresAt,
    document,
    documents,
    activeDocId,
    splits,
    loadingSession,
    uploading,
    uploadProgress,
    uploadLabel,
    splitting,
    deleting,
    downloadedOnce,
    error,
    clearError: () => setError(null),
    dismissDownloadReminder: () => setDownloadedOnce(false),
    handleSelectDoc,
    handleUploadFiles,
    handleStartOcr,
    handleCancelOcr,
    handleSplit,
    handleDownload,
    handleDelete,
  };
}
