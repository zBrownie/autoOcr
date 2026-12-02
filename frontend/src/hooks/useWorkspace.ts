import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiClient } from "../services/apiClient";
import type { DocumentInfo, OcrOptions, SplitPart, SplitPayload } from "../types/api";

export function useWorkspace() {
  const [token, setToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [document, setDocument] = useState<DocumentInfo | null>(null);
  const [splits, setSplits] = useState<SplitPart[]>([]);
  const [loadingSession, setLoadingSession] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [splitting, setSplitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [downloadedOnce, setDownloadedOnce] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prevStatusRef = useRef<string | null>(null);

  const initSession = useCallback(async () => {
    setLoadingSession(true);
    setError(null);
    try {
      const { token: t, state } = await apiClient.ensureSession();
      setToken(t);
      setExpiresAt(state.expires_at);
      setDocument(state.document);
      setSplits(state.splits || []);
      prevStatusRef.current = state.document?.ocr_status ?? null;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível iniciar a sessão.");
    } finally {
      setLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    initSession();
  }, [initSession]);

  // Notify browser when OCR finishes
  useEffect(() => {
    const current = document?.ocr_status ?? null;
    const prev = prevStatusRef.current;
    if ((prev === "running" || prev === "queued") && current === "completed") {
      try {
        if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
          new Notification("AutosOCR — Leitura concluída", {
            body: `O processo ${document?.filename ?? ""} está pronto para dividir e baixar.`,
          });
        }
      } catch {
        // Ignore notification errors
      }
    }
    prevStatusRef.current = current;
  }, [document?.ocr_status, document?.filename]);

  // Poll OCR status while queued or running
  useEffect(() => {
    if (!token || !document) return;
    if (document.ocr_status !== "queued" && document.ocr_status !== "running") return;

    const timer = window.setInterval(async () => {
      try {
        const res = await apiClient.getStatus(token, document.id);
        setDocument(res.document);
        setSplits(res.splits || []);
        setExpiresAt(res.expires_at);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setDocument(null);
          setSplits([]);
        }
      }
    }, 2500);

    return () => window.clearInterval(timer);
  }, [token, document?.id, document?.ocr_status]);

  const handleUpload = useCallback(
    async (file: File) => {
      if (!token) return;
      setError(null);
      setUploading(true);
      setUploadProgress(0);
      setDownloadedOnce(false);
      try {
        const res = await apiClient.uploadDocument(token, file, setUploadProgress);
        setDocument(res.document);
        setSplits(res.splits || []);
        setExpiresAt(res.expires_at);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro ao enviar o PDF.");
      } finally {
        setUploading(false);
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
        setDocument(res.document);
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
      setDocument(res.document);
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
        setSplits(res.splits);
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
    try {
      await apiClient.deleteDocument(token, document.id);
      setDocument(null);
      setSplits([]);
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
    splits,
    loadingSession,
    uploading,
    uploadProgress,
    splitting,
    deleting,
    downloadedOnce,
    error,
    clearError: () => setError(null),
    dismissDownloadReminder: () => setDownloadedOnce(false),
    handleUpload,
    handleStartOcr,
    handleCancelOcr,
    handleSplit,
    handleDownload,
    handleDelete,
  };
}
