---
name: release-version
description: >-
  Guides and automates releasing a new version of AutosOCR (Desktop Electron v2.x.y
  via Release Please or manual fallback, and Web/Render v1.x.y): runs tests and build
  verification, manages version bumps, CHANGELOG.md, and GitHub Releases. Use when
  the user asks to release, bump version, publish a new version, or cut a tag.
---

# Release Version — AutosOCR

## Release Tracks

### Track 1: Desktop Electron (`v2.x.y`) — Automated via Release Please (Default)
The repository uses **Release Please** (`.github/workflows/release-please.yml`, `release-please-config.json`, `.release-please-manifest.json`):
1. Run the mandatory verification gate (`pytest` + `npm --prefix frontend run build`).
2. Push Conventional Commits (`feat:`, `fix:`, `perf:`, `chore:`) to `origin/main`.
3. Release Please automatically opens/updates a Release Pull Request (`chore(main): release 2.x.y`) updating `electron/package.json`, `.release-please-manifest.json`, and `electron/CHANGELOG.md`.
4. Merging that PR on GitHub automatically creates tag `v2.x.y`, publishes the GitHub Release with changelog, builds `AutosOCR-Setup-2.x.y.exe` (with bundled React, Python, portable Tesseract `por`, and custom icon), and attaches the `.exe` to the Release.
5. Installed Electron apps automatically detect the new release on startup or via the sidebar **Verificar** button.

*(Manual fallback: trigger `.github/workflows/release-desktop.yml` via GitHub Actions **Run workflow** on `Branch: main` with the desired tag.)*

### Track 2: Web / Render (`v1.x.y`)
1. Run the mandatory verification gate (`pytest` + `npm --prefix frontend run build`).
2. Update `VERSION` and the expected version assertion in `backend/tests/test_api.py`, then re-run `pytest`.
3. Update root `CHANGELOG.md`.
4. Commit (`chore(release): web v1.x.y`), tag `v1.x.y`, and push `origin main --follow-tags` (Render auto-deploys; verify `/version`).

---

## Mandatory Verification Gate (Run Before Every Release)
```powershell
cd C:\Users\bruno\projetos\autos-ocr\backend
.\.venv\Scripts\pytest.exe tests -v

npm --prefix C:\Users\bruno\projetos\autos-ocr\frontend run build
```
*(Never overwrite or force-push existing git tags.)*
