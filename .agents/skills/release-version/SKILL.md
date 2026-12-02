---
name: release-version
description: >-
  Guides and automates releasing a new version of AutosOCR (Desktop Electron v2.x.y
  and/or Web/Render v1.x.y): runs tests and build verification, bumps version files,
  updates CHANGELOG.md from git history, creates an annotated git tag, and pushes to
  GitHub so GitHub Actions builds the Windows installer and publishes the Release.
  Use when the user asks to release, bump version, publish a new version, or cut a
  tag for AutosOCR.
---

# Release Version — AutosOCR

Use this procedure whenever launching a new version of **AutosOCR**.

## Release Tracks

This repository has two release tracks:
1. **Desktop Electron (`v2.x.y`)** — Updates `electron/package.json` and `CHANGELOG.md`, creates tag `v2.x.y`, and pushes to `origin/main`. Pushing a `v2.*` tag automatically triggers `.github/workflows/release-desktop.yml` on GitHub Actions to build `AutosOCR-Setup-2.x.y.exe` (with bundled Python, React, and portable Tesseract `por`), generate the GitHub Release changelog, and notify installed Electron apps to auto-update.
2. **Web / Render (`v1.x.y`)** — Updates `VERSION`, `backend/tests/test_api.py` (if pinned), and `CHANGELOG.md`, creates tag `v1.x.y`, and pushes to `origin/main` (triggering Render auto-deploy; verifiable at `/version`).

If the user does not specify the target version number or track, check the latest tags (`git tag --sort=-v:refname`) and `electron/package.json` / `VERSION`, suggest the next SemVer (`patch` for fixes, `minor` for features, `major` for breaking changes), and ask for confirmation before pushing.

---

## Step-by-Step Procedure

### 1. Pre-flight Checks
Run from repository root (`C:\Users\bruno\projetos\autos-ocr`):
- Check current branch and working tree:
  ```powershell
  git status -sb
  git tag --sort=-v:refname | Select-Object -First 5
  ```
- Ensure you are on `main` (or ask whether to merge the current feature branch into `main` first).
- Ensure the target tag does **not** already exist. Never overwrite or force-push existing tags.

### 2. Mandatory Verification Gate
Before bumping any version or creating a tag, run BOTH:
- **Backend tests:**
  ```powershell
  cd backend
  .\.venv\Scripts\pytest.exe tests -v
  ```
  *(On Windows inside a sandbox, `TestClient`/`asyncio` requires running outside the sandbox.)*
- **Frontend typecheck + production build:**
  ```powershell
  npm --prefix frontend run build
  ```
Stop and fix any failure before proceeding.

### 3. Bump Version Files
- **For Desktop (`v2.x.y`):**
  - Update `"version"` in `electron/package.json` to `2.x.y`.
  - Do **not** modify `VERSION`, `backend/`, `Dockerfile`, or `render.yaml` unless this is also a Web/Render release.
- **For Web / Render (`v1.x.y`):**
  - Update `VERSION` to `1.x.y`.
  - Update the expected version string in `backend/tests/test_api.py` and re-run `pytest`.

### 4. Update `CHANGELOG.md`
Inspect commits since the previous tag:
```powershell
git log <previous-tag>..HEAD --pretty=format:"%s (%h)" --no-merges
```
Prepend a concise Portuguese section at the top of `CHANGELOG.md` under `# Changelog — AutosOCR`:
```markdown
## [X.Y.Z] — <Título curto da release>
### Novidades
- ...

### Correções e Desempenho
- ...
```

### 5. Commit, Tag, and Push
```powershell
git add CHANGELOG.md electron/package.json   # (or VERSION + test_api.py for web)
git commit -m "chore(release): vX.Y.Z"
git tag -a vX.Y.Z -m "Release AutosOCR vX.Y.Z"
git push origin main --follow-tags
```

### 6. Post-Release Report
Report to the user:
- Released version, commit hash, and tag pushed;
- For **Desktop (`v2.*`)**:
  - Actions link to monitor build: `https://github.com/zBrownie/autoOcr/actions`
  - Releases link where `AutosOCR-Setup-X.Y.Z.exe` and the auto-generated changelog will appear: `https://github.com/zBrownie/autoOcr/releases`
  - Reminder that installed Electron apps will automatically show the **"Baixar e atualizar agora"** banner once the Release is published.
- For **Web/Render**:
  - Reminder to verify `/version` on the Render URL once auto-deploy finishes.
