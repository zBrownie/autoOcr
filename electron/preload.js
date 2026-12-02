const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("autosOcrDesktop", {
  checkForUpdates: () => ipcRenderer.invoke("updater:check-manual"),
});

let bannerEl = null;
let statusEl = null;
let notesEl = null;
let actionBtn = null;
let dismissBtn = null;
let currentInfo = null;

function ensureBanner() {
  if (bannerEl) return;

  bannerEl = document.createElement("div");
  bannerEl.id = "autosocr-update-banner";
  Object.assign(bannerEl.style, {
    position: "fixed",
    bottom: "16px",
    right: "16px",
    zIndex: "99999",
    maxWidth: "420px",
    padding: "14px 16px",
    borderRadius: "12px",
    backgroundColor: "var(--bg-card, #19191b)",
    color: "var(--text-primary, #ededed)",
    border: "1px solid var(--accent, #d49a45)",
    boxShadow: "0 12px 32px rgba(0, 0, 0, 0.28)",
    fontFamily: '"IBM Plex Sans", "Segoe UI", sans-serif',
    fontSize: "13px",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  });

  statusEl = document.createElement("div");
  statusEl.style.lineHeight = "1.4";
  statusEl.style.fontWeight = "500";

  notesEl = document.createElement("div");
  Object.assign(notesEl.style, {
    fontSize: "12px",
    color: "var(--text-secondary, #a1a1a6)",
    whiteSpace: "pre-line",
    maxHeight: "96px",
    overflowY: "auto",
    lineHeight: "1.45",
    display: "none",
  });

  const row = document.createElement("div");
  Object.assign(row.style, {
    display: "flex",
    alignItems: "center",
    gap: "8px",
  });

  actionBtn = document.createElement("button");
  actionBtn.type = "button";
  Object.assign(actionBtn.style, {
    height: "32px",
    padding: "0 14px",
    borderRadius: "8px",
    border: "none",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: "500",
    backgroundColor: "var(--btn-primary-bg, #ededed)",
    color: "var(--btn-primary-text, #141415)",
  });

  dismissBtn = document.createElement("button");
  dismissBtn.type = "button";
  dismissBtn.textContent = "Depois";
  Object.assign(dismissBtn.style, {
    height: "32px",
    padding: "0 10px",
    borderRadius: "8px",
    border: "1px solid var(--border-strong, rgba(237,237,237,0.15))",
    cursor: "pointer",
    fontSize: "12px",
    backgroundColor: "transparent",
    color: "var(--text-secondary, #a1a1a6)",
  });

  dismissBtn.addEventListener("click", () => {
    if (bannerEl) bannerEl.remove();
    bannerEl = null;
  });

  actionBtn.addEventListener("click", () => {
    if (!currentInfo) return;
    if (currentInfo.downloadUrl) {
      actionBtn.disabled = true;
      actionBtn.style.opacity = "0.6";
      dismissBtn.style.display = "none";
      statusEl.textContent = `Baixando AutosOCR v${currentInfo.latestVersion}... 0%`;
      ipcRenderer.send("updater:download-and-install", currentInfo);
    } else if (currentInfo.releaseUrl) {
      ipcRenderer.send("updater:open-release", currentInfo.releaseUrl);
    }
  });

  row.appendChild(actionBtn);
  row.appendChild(dismissBtn);
  bannerEl.appendChild(statusEl);
  bannerEl.appendChild(notesEl);
  bannerEl.appendChild(row);
  document.body.appendChild(bannerEl);
}

ipcRenderer.on("updater:available", (_event, info) => {
  currentInfo = info;
  const render = () => {
    ensureBanner();
    statusEl.textContent = `Nova versão disponível: v${info.latestVersion} (atual: v${info.currentVersion})`;
    if (info.releaseNotes && notesEl) {
      const preview = info.releaseNotes
        .split("\n")
        .filter((l) => l.trim().startsWith("- "))
        .slice(0, 4)
        .join("\n");
      if (preview) {
        notesEl.textContent = preview;
        notesEl.style.display = "block";
      }
    }
    actionBtn.textContent = info.downloadUrl ? "Baixar e atualizar agora" : "Ver nova versão";
  };
  if (document.body) {
    render();
  } else {
    window.addEventListener("DOMContentLoaded", render, { once: true });
  }
});

ipcRenderer.on("updater:progress", (_event, pct) => {
  if (statusEl && currentInfo) {
    statusEl.textContent = `Baixando AutosOCR v${currentInfo.latestVersion}... ${pct}%`;
  }
});

ipcRenderer.on("updater:installing", () => {
  if (statusEl) {
    statusEl.textContent = "Download concluído. Iniciando instalador...";
  }
});

ipcRenderer.on("updater:error", (_event, message) => {
  if (statusEl && actionBtn && dismissBtn) {
    statusEl.textContent = `Erro ao atualizar: ${message}`;
    actionBtn.disabled = false;
    actionBtn.style.opacity = "1";
    dismissBtn.style.display = "inline-block";
  }
});
