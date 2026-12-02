import type { DocumentInfo, OcrOptions, SessionState, SplitPart, SplitPayload } from "../types/api";

const STORAGE_KEY = "autos_ocr_session_token";
const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const V1 = `${API_BASE}/api/v1`;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, token);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredToken(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

async function parseError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") return body.detail;
  } catch {
    // Fallback
  }
  return `Erro inesperado (HTTP ${res.status}).`;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) {
    headers.set("X-Session-Token", token);
  }
  const res = await fetch(`${V1}${path}`, { ...options, headers });
  if (!res.ok) {
    throw new ApiError(await parseError(res), res.status);
  }
  return (await res.json()) as T;
}

export const apiClient = {
  async getVersion(): Promise<{ version: string; environment: string }> {
    const res = await fetch(`${API_BASE}/api/version`);
    if (!res.ok) throw new ApiError("Versão indisponível", res.status);
    return (await res.json()) as { version: string; environment: string };
  },

  async ensureSession(): Promise<{ token: string; state: SessionState }> {
    const existing = getStoredToken();
    if (existing) {
      try {
        const state = await requestJson<SessionState>("/session", {}, existing);
        return { token: existing, state };
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
          clearStoredToken();
        } else {
          throw err;
        }
      }
    }
    const created = await requestJson<SessionState>("/session", { method: "POST" });
    const newToken = created.token!;
    setStoredToken(newToken);
    return { token: newToken, state: created };
  },

  uploadDocument(
    token: string,
    file: File,
    onProgress?: (percent: number) => void
  ): Promise<SessionState> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${V1}/documents`);
      xhr.setRequestHeader("X-Session-Token", token);

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText) as SessionState);
          } catch {
            reject(new ApiError("Resposta inválida do servidor.", xhr.status));
          }
        } else {
          let detail = `Erro no upload (HTTP ${xhr.status}).`;
          try {
            const parsed = JSON.parse(xhr.responseText);
            if (typeof parsed?.detail === "string") detail = parsed.detail;
          } catch {
            // Keep default
          }
          reject(new ApiError(detail, xhr.status));
        }
      };

      xhr.onerror = () => reject(new ApiError("Falha de conexão durante o envio do PDF.", 0));

      const formData = new FormData();
      formData.append("file", file);
      xhr.send(formData);
    });
  },

  async startOcr(
    token: string,
    docId: string,
    options: OcrOptions = {}
  ): Promise<{ expires_at: string | null; document: DocumentInfo }> {
    const params = new URLSearchParams();
    if (options.forceOcr) params.set("force_ocr", "true");
    if (options.startPage != null) params.set("start_page", String(options.startPage));
    if (options.endPage != null) params.set("end_page", String(options.endPage));
    const qs = params.toString();
    return requestJson(`/documents/${docId}/ocr${qs ? `?${qs}` : ""}`, { method: "POST" }, token);
  },

  async cancelOcr(token: string, docId: string): Promise<{ document: DocumentInfo }> {
    return requestJson(`/documents/${docId}/ocr/cancel`, { method: "POST" }, token);
  },

  async getStatus(token: string, docId: string): Promise<SessionState> {
    return requestJson(`/documents/${docId}/status`, {}, token);
  },

  async splitDocument(
    token: string,
    docId: string,
    payload: SplitPayload
  ): Promise<{ expires_at: string | null; splits: SplitPart[] }> {
    return requestJson(
      `/documents/${docId}/split`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      token
    );
  },

  async deleteDocument(token: string, docId: string): Promise<{ deleted: boolean }> {
    return requestJson(`/documents/${docId}`, { method: "DELETE" }, token);
  },

  async downloadFile(token: string, path: string, fallbackFilename: string): Promise<void> {
    const res = await fetch(`${V1}${path}`, {
      headers: { "X-Session-Token": token },
    });
    if (!res.ok) {
      throw new ApiError(await parseError(res), res.status);
    }
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") || "";
    const match = /filename="?([^"]+)"?/i.exec(disposition);
    const filename = match?.[1] || fallbackFilename;

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
