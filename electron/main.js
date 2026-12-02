const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require("electron");
const { spawn, execFileSync } = require("child_process");
const http = require("http");
const net = require("net");
const os = require("os");
const path = require("path");
const fs = require("fs");
const { checkForUpdate, downloadFileWithProgress } = require("./updater");

const pkg = require("./package.json");
const APP_VERSION = pkg.version;
const GITHUB_REPO = pkg.githubRepo || "zBrownie/autoOcr";

let mainWindow = null;
let backendProcess = null;
let isQuitting = false;
let activeBackendOrigin = null;
let lastVerifiedUpdate = null;

function isTrustedSender(event) {
  const frameUrl = event && event.senderFrame ? event.senderFrame.url : "";
  if (!frameUrl || !activeBackendOrigin) return false;
  try {
    return new URL(frameUrl).origin === activeBackendOrigin;
  } catch {
    return false;
  }
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function resolveBackendExecutable() {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, "backend", "AutosOCR.exe")]
    : [path.join(__dirname, "..", "dist-desktop", "AutosOCR", "AutosOCR.exe")];

  for (const cand of candidates) {
    if (fs.existsSync(cand)) return cand;
  }
  return null;
}

function waitForHealth(port, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const poll = () => {
      if (Date.now() > deadline) {
        reject(new Error("O servidor local demorou demais para iniciar."));
        return;
      }
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
        } else {
          setTimeout(poll, 250);
        }
      });
      req.on("error", () => setTimeout(poll, 250));
      req.setTimeout(1000, () => {
        req.destroy();
        setTimeout(poll, 250);
      });
    };
    poll();
  });
}

function stopBackend() {
  if (!backendProcess || backendProcess.killed) return;
  const pid = backendProcess.pid;
  backendProcess = null;
  try {
    if (process.platform === "win32" && pid) {
      execFileSync("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
    } else if (pid) {
      process.kill(pid, "SIGTERM");
    }
  } catch {
    // Ignore if already exited
  }
}

async function runUpdateCheck() {
  try {
    const info = await checkForUpdate(GITHUB_REPO, APP_VERSION);
    if (info.available && mainWindow && !mainWindow.isDestroyed()) {
      lastVerifiedUpdate = info;
      mainWindow.webContents.send("updater:available", info);
    }
  } catch {
    // Offline or no releases yet — stay quiet
  }
}

ipcMain.handle("updater:check-manual", async (event) => {
  if (!isTrustedSender(event)) {
    return { status: "error", message: "Origem não autorizada." };
  }
  try {
    const info = await checkForUpdate(GITHUB_REPO, APP_VERSION);
    if (info.available && mainWindow && !mainWindow.isDestroyed()) {
      lastVerifiedUpdate = info;
      mainWindow.webContents.send("updater:available", info);
      return { status: "available", latestVersion: info.latestVersion };
    }
    return { status: "up-to-date", latestVersion: info.latestVersion || APP_VERSION };
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Sem conexão",
    };
  }
});

ipcMain.on("updater:open-release", (event) => {
  if (!isTrustedSender(event)) return;
  const targetUrl =
    (lastVerifiedUpdate && lastVerifiedUpdate.releaseUrl) ||
    `https://github.com/${GITHUB_REPO}/releases/latest`;
  try {
    const parsed = new URL(targetUrl);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname.toLowerCase() === "github.com" &&
      parsed.pathname.toLowerCase().startsWith(`/${GITHUB_REPO.toLowerCase()}/`)
    ) {
      shell.openExternal(parsed.toString());
    }
  } catch {
    // Ignore invalid URL
  }
});

ipcMain.on("updater:download-and-install", async (event) => {
  if (!isTrustedSender(event)) return;
  const verified = lastVerifiedUpdate;
  if (!verified || !verified.downloadUrl) return;

  const safeName = (verified.assetName || `AutosOCR-Setup-${verified.latestVersion}.exe`).replace(
    /[^A-Za-z0-9._-]/g,
    "_"
  );
  const updateDir = fs.mkdtempSync(path.join(os.tmpdir(), "autosocr-update-"));
  const destPath = path.join(updateDir, safeName);

  try {
    await downloadFileWithProgress(
      verified.downloadUrl,
      destPath,
      (pct) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("updater:progress", pct);
        }
      },
      5,
      verified.expectedSha256 || null
    );

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("updater:installing");
    }

    isQuitting = true;
    stopBackend();

    const installer = spawn(destPath, [], {
      detached: true,
      stdio: "ignore",
    });
    installer.unref();
    app.quit();
  } catch (err) {
    try {
      fs.rmSync(updateDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup errors
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(
        "updater:error",
        err instanceof Error ? err.message : "Falha no download."
      );
    }
  }
});

async function startApp() {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#141415",
    icon: path.join(__dirname, "build", "icon.ico"),
    title: `AutosOCR v${APP_VERSION}`,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    try {
      const parsed = new URL(targetUrl);
      if (!activeBackendOrigin || parsed.origin !== activeBackendOrigin) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });
  mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback) => {
    const currentUrl = webContents ? webContents.getURL() : "";
    let sameOrigin = false;
    try {
      sameOrigin = Boolean(activeBackendOrigin && new URL(currentUrl).origin === activeBackendOrigin);
    } catch {
      sameOrigin = false;
    }
    callback(sameOrigin && permission === "notifications");
  });

  await mainWindow.loadFile(path.join(__dirname, "splash.html"));

  const backendExe = resolveBackendExecutable();
  if (!backendExe) {
    dialog.showErrorBox(
      "AutosOCR — Backend não encontrado",
      "Não foi possível localizar o motor interno AutosOCR.exe. Reinstale o aplicativo."
    );
    app.quit();
    return;
  }

  try {
    const port = await findFreePort();
    activeBackendOrigin = `http://127.0.0.1:${port}`;
    backendProcess = spawn(backendExe, [], {
      cwd: path.dirname(backendExe),
      windowsHide: true,
      stdio: "ignore",
      env: {
        ...process.env,
        AUTOS_OCR_NO_BROWSER: "1",
        AUTOS_OCR_PORT: String(port),
        SESSION_TTL_HOURS: "0",
        MAX_CONCURRENT_OCR_JOBS: "2",
        MAX_OCR_QUEUE: "20",
        MAX_OCR_JOBS_PER_SESSION: "20",
        APP_VERSION: APP_VERSION,
        APP_ENV: "electron",
      },
    });

    backendProcess.on("exit", () => {
      if (!isQuitting && mainWindow && !mainWindow.isDestroyed()) {
        dialog.showErrorBox(
          "AutosOCR encerrado",
          "O serviço interno de OCR foi encerrado inesperadamente."
        );
        app.quit();
      }
    });

    await waitForHealth(port, 30000);
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`http://127.0.0.1:${port}`);
      void runUpdateCheck();
    }
  } catch (err) {
    dialog.showErrorBox(
      "Erro ao iniciar AutosOCR",
      err instanceof Error ? err.message : String(err)
    );
    stopBackend();
    app.quit();
  }
}

app.whenReady().then(startApp);

app.on("before-quit", () => {
  isQuitting = true;
  stopBackend();
});

app.on("window-all-closed", () => {
  isQuitting = true;
  stopBackend();
  app.quit();
});
