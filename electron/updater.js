const crypto = require("crypto");
const https = require("https");
const fs = require("fs");

const ALLOWED_API_HOSTS = new Set(["api.github.com"]);
const ALLOWED_DOWNLOAD_HOSTS = new Set([
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com",
]);

function assertAllowedHttpsUrl(rawUrl, allowedHosts) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ""));
  } catch {
    throw new Error("URL de atualização inválida.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("URL de atualização deve usar HTTPS.");
  }
  if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Host de atualização não permitido: ${parsed.hostname}`);
  }
  return parsed.toString();
}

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

function fetchJson(url, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (maxRedirects < 0) {
      reject(new Error("Muitos redirecionamentos ao consultar atualizações."));
      return;
    }
    let safeUrl;
    try {
      safeUrl = assertAllowedHttpsUrl(url, ALLOWED_API_HOSTS);
    } catch (err) {
      reject(err);
      return;
    }

    const req = https.get(
      safeUrl,
      {
        headers: {
          "User-Agent": "AutosOCR-Desktop-Updater",
          Accept: "application/vnd.github+json",
        },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, safeUrl).toString();
          fetchJson(nextUrl, maxRedirects - 1).then(resolve, reject);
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

function fetchText(url, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (maxRedirects < 0) {
      reject(new Error("Muitos redirecionamentos ao baixar checksum."));
      return;
    }
    let safeUrl;
    try {
      safeUrl = assertAllowedHttpsUrl(url, ALLOWED_DOWNLOAD_HOSTS);
    } catch (err) {
      reject(err);
      return;
    }
    const req = https.get(
      safeUrl,
      { headers: { "User-Agent": "AutosOCR-Desktop-Updater" } },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, safeUrl).toString();
          fetchText(nextUrl, maxRedirects - 1).then(resolve, reject);
          return;
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          if (res.statusCode !== 200) {
            reject(new Error(`Checksum HTTP ${res.statusCode}`));
            return;
          }
          resolve(body);
        });
      }
    );
    req.on("error", reject);
    req.setTimeout(10000, () => req.destroy(new Error("Timeout ao baixar checksum.")));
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
  const shaAsset = assets.find((a) => /^sha256sums(\.txt)?$/i.test(a.name || ""));

  const defaultReleaseUrl = `https://github.com/${githubRepo}/releases/latest`;
  let releaseUrl = defaultReleaseUrl;
  if (typeof release.html_url === "string") {
    try {
      const parsed = new URL(release.html_url);
      if (
        parsed.protocol === "https:" &&
        parsed.hostname.toLowerCase() === "github.com" &&
        parsed.pathname.toLowerCase().startsWith(`/${githubRepo.toLowerCase()}/`)
      ) {
        releaseUrl = parsed.toString();
      }
    } catch {
      releaseUrl = defaultReleaseUrl;
    }
  }

  let downloadUrl = null;
  if (exeAsset && exeAsset.browser_download_url) {
    downloadUrl = assertAllowedHttpsUrl(exeAsset.browser_download_url, ALLOWED_DOWNLOAD_HOSTS);
  }

  let expectedSha256 = null;
  if (shaAsset && shaAsset.browser_download_url && exeAsset && exeAsset.name) {
    try {
      const sumsText = await fetchText(shaAsset.browser_download_url);
      for (const line of sumsText.split(/\r?\n/)) {
        const m = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
        if (m && m[2].trim().toLowerCase() === exeAsset.name.toLowerCase()) {
          expectedSha256 = m[1].toLowerCase();
          break;
        }
      }
    } catch {
      expectedSha256 = null;
    }
  }

  return {
    available: true,
    currentVersion,
    latestVersion,
    releaseNotes: (release.body || "").trim(),
    releaseUrl,
    downloadUrl,
    assetName: exeAsset ? exeAsset.name : null,
    expectedSha256,
  };
}

function downloadFileWithProgress(
  url,
  destPath,
  onProgress,
  maxRedirects = 5,
  expectedSha256 = null
) {
  return new Promise((resolve, reject) => {
    if (maxRedirects < 0) {
      reject(new Error("Muitos redirecionamentos durante o download."));
      return;
    }
    let safeUrl;
    try {
      safeUrl = assertAllowedHttpsUrl(url, ALLOWED_DOWNLOAD_HOSTS);
    } catch (err) {
      reject(err);
      return;
    }

    const req = https.get(
      safeUrl,
      {
        headers: { "User-Agent": "AutosOCR-Desktop-Updater" },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, safeUrl).toString();
          downloadFileWithProgress(
            nextUrl,
            destPath,
            onProgress,
            maxRedirects - 1,
            expectedSha256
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
        const hash = crypto.createHash("sha256");

        const file = fs.createWriteStream(destPath, { flags: "wx", mode: 0o600 });
        res.on("data", (chunk) => {
          hash.update(chunk);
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
          file.close(() => {
            if (expectedSha256) {
              const actual = hash.digest("hex").toLowerCase();
              if (actual !== expectedSha256.toLowerCase()) {
                fs.unlink(destPath, () => {});
                reject(new Error("Falha na verificação de integridade (SHA-256) do instalador."));
                return;
              }
            }
            resolve(destPath);
          });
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
  ALLOWED_API_HOSTS,
  ALLOWED_DOWNLOAD_HOSTS,
  assertAllowedHttpsUrl,
  parseSemver,
  isNewerVersion,
  checkForUpdate,
  downloadFileWithProgress,
};
