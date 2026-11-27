# OctavoMD — the Markdown viewer for every platform

Fast, private, offline. One React codebase that ships as:

| Platform | How |
|---|---|
| **Web / PWA** | `site/` + `/app/` on GitHub Pages. Installable, works offline. |
| **Windows** | `.msi` + `.exe` installer (Tauri 2) |
| **macOS** | universal `.dmg` (Apple Silicon + Intel) |
| **Linux** | `.AppImage`, `.deb`, `.rpm` |
| **Android** | `.apk` (Tauri 2 mobile) |
| iOS | planned (needs an Apple Developer account); iPhone/iPad can use the web app meanwhile |

**Rendering:** GitHub-flavored Markdown, tables, task lists, footnotes, front-matter, alerts (`> [!NOTE]`), KaTeX math,
Mermaid diagrams, syntax highlighting, relative images and links between files. Output is sanitized (DOMPurify).
**App:** tabs, folder sidebar, outline, command palette (Ctrl/Cmd+K), find, live reload, light/dark/sepia, text size, page width,
fonts, per-paragraph RTL (Urdu, Arabic, Hebrew), UI in 8 languages, export to HTML, print/PDF.

## Web vs desktop
The same UI runs in both. `src/fs.ts` and `src/platform.ts` branch once between Tauri (real paths, Rust commands) and the
browser (`src/webfs.ts`, a virtual file system over `File` / `FileSystemHandle`). Chromium browsers get live reload and real
folder access through the File System Access API; Safari/Firefox fall back to file inputs and drag-and-drop. Nothing is uploaded.

## Develop
```bash
npm install
npm run dev:web          # browser only, http://localhost:1420
npm run tauri dev        # desktop app
```
Linux needs: `libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev patchelf`.

## Ship it (GitHub)
1. Create the repo `ameen-ulhaq/octavomd` (public) and push this folder to `main`.
2. **Settings → Pages → Source: GitHub Actions.** The `Deploy site` workflow publishes `site/` at the root and the web app at `/app/`.
3. Custom domain: Settings → Pages → Custom domain `octavomd.ameenulhaq.com` (the `site/CNAME` file already says so), tick *Enforce HTTPS*, and add a DNS record:
   `CNAME  octavomd  →  ameen-ulhaq.github.io`.
4. Release: `git tag v1.0.0 && git push --tags`. The `Release` workflow builds Windows, macOS, Linux and Android, adds version-less copies (e.g. `OctavoMD-windows-x64-setup.exe`) and publishes the release. The site links to `releases/latest/download/<name>`, so those links always download the newest version.
   publishes it. The site's download buttons read the latest release automatically.

## Before a public launch
- **Code signing (recommended):** add `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`
  repo secrets for macOS notarization; a Windows code-signing certificate for SmartScreen. Unsigned builds work but show first-run warnings.
- **Android:** without a keystore the APK is debug-signed (installable, not for Play Store). For a release APK:
  `keytool -genkeypair -v -keystore release.keystore -alias octavomd -keyalg RSA -keysize 2048 -validity 10000`, then add secrets
  `ANDROID_KEYSTORE_BASE64` (`base64 -w0 release.keystore`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`. Keep the keystore safe: it can't be replaced later.
- **Mobile is untested:** the Android build is configured but I haven't run it on a device. File opening uses the `fs` plugin for `content://` URIs.
- **Name/trademark:** do your own search before registering the name or publishing to app stores.
- **Print to PDF** uses the system print dialog (solid on Windows/Linux/browsers; verify on macOS).
- **Auto-update** is not wired yet (needs `tauri-plugin-updater` and a signing key).
