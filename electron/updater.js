const https = require("https");
const fs = require("fs");

function parseSemver(raw) {
  const clean = String(raw || "")
    .trim()
    .replace(/^v/i, "")
    .split("-")[0];
  const parts = clean.split(".").map((n) => parseInt(n, 10));
  if (parts.length === 0 || parts.some((n) => Number.isNaN(n))) return null;
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isNewerVersion(remoteVersion, currentVersion) {
  const r = parseSemver(remoteVersion);
  const c = parseSemver(currentVersion);
  if (!r || !c) return false;
  for (let i = 0; i < 3; i++) {
    if (r[i] > c[i]) return true;
    if (r[i] < c[i]) return false;
  }
  return false;
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          "User-Agent": "AutosOCR-Desktop-Updater",
          Accept: "application/vnd.github+json",
        },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          fetchJson(res.headers.location).then(resolve, reject);
          return;
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          if (res.statusCode !== 200) {
            reject(new Error(`GitHub API HTTP ${res.statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on("error", reject);
    req.setTimeout(10000, () => {
      req.destroy(new Error("Timeout ao consultar atualizações."));
    });
  });
}

async function checkForUpdate(githubRepo, currentVersion) {
  const release = await fetchJson(
    `https://api.github.com/repos/${githubRepo}/releases/latest`
  );
  const tagName = release.tag_name || "";
  const latestVersion = tagName.replace(/^v/i, "");

  if (!isNewerVersion(latestVersion, currentVersion)) {
    return { available: false, currentVersion, latestVersion };
  }

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const exeAsset =
    assets.find((a) => /\.exe$/i.test(a.name || "") && /setup/i.test(a.name || "")) ||
    assets.find((a) => /\.exe$/i.test(a.name || ""));

  return {
    available: true,
    currentVersion,
    latestVersion,
    releaseNotes: (release.body || "").trim(),
    releaseUrl: release.html_url || `https://github.com/${githubRepo}/releases/latest`,
    downloadUrl: exeAsset ? exeAsset.browser_download_url : null,
    assetName: exeAsset ? exeAsset.name : null,
  };
}

function downloadFileWithProgress(url, destPath, onProgress, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (maxRedirects < 0) {
      reject(new Error("Muitos redirecionamentos durante o download."));
      return;
    }

    const req = https.get(
      url,
      {
        headers: { "User-Agent": "AutosOCR-Desktop-Updater" },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          downloadFileWithProgress(
            res.headers.location,
            destPath,
            onProgress,
            maxRedirects - 1
          ).then(resolve, reject);
          return;
        }

        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Falha ao baixar atualização (HTTP ${res.statusCode}).`));
          return;
        }

        const total = parseInt(res.headers["content-length"] || "0", 10);
        let downloaded = 0;
        let lastReported = -1;

        const file = fs.createWriteStream(destPath);
        res.on("data", (chunk) => {
          downloaded += chunk.length;
          if (total > 0 && onProgress) {
            const pct = Math.min(100, Math.round((downloaded / total) * 100));
            if (pct !== lastReported) {
              lastReported = pct;
              onProgress(pct);
            }
          }
        });

        res.pipe(file);

        file.on("finish", () => {
          file.close(() => resolve(destPath));
        });
        file.on("error", (err) => {
          fs.unlink(destPath, () => {});
          reject(err);
        });
      }
    );

    req.on("error", (err) => {
      fs.unlink(destPath, () => {});
      reject(err);
    });
  });
}

module.exports = {
  parseSemver,
  isNewerVersion,
  checkForUpdate,
  downloadFileWithProgress,
};
