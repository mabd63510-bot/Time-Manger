# @time-manger/desktop

Windows shell (Tauri 2.13.0) for the unchanged web app plus the unchanged backend. Decision record:
`docs/adr/0015-windows-desktop-shell.md`. No web or backend code lives here.

## How it works

- The window loads `http://tm.localhost/`, a custom scheme served by Rust from the embedded
  `apps/web/dist` (strict CSP, no remote URLs).
- Rust starts the backend (bundled one-dir PyInstaller sidecar, or `uv run` in debug builds when no
  sidecar is bundled) on `127.0.0.1:<random free port>` with `TM_ALLOWED_ORIGINS=http://tm.localhost`.
- `/api/v1/*` requests from the page are proxied by Rust, which reads the backend's session token
  into memory and injects `Authorization: Bearer ...`. The page never sees the token. Guard:
  same-origin `Origin`, `Sec-Fetch-Site: same-origin`, path under `/api/v1`, 21 MB body cap; the
  client header `X-Time-Manger-Client` is forwarded from app code, never invented.
- The sidecar runs in a kill-on-close Job Object (spawned suspended, assigned, resumed); the shell checks via the TCP table that the port listener belongs to it before reading the token, deletes the stale token file before spawn, and allows one instance per user (named mutex).
- The sidecar environment is scrubbed: inherited `TM_*` and `PYTHON*` path variables are removed; `TM_ENFORCE_ACL=true`; `TM_DATA_DIR` is the only supported override (used for tests and portable runs).
- No Tauri commands, plugins, shell or fs capability are exposed (`capabilities/default.json` is empty).

## Commands (from the repo root, PowerShell)

```
pnpm install
pnpm --filter @time-manger/desktop build:web       # apps/web -> dist
pnpm --filter @time-manger/desktop build:sidecar   # PyInstaller one-dir -> sidecar/dist/time-manger-api
pnpm --filter @time-manger/desktop exec tauri build   # NSIS installer (unsigned)
```

Needs Rust on PATH (`$env:Path += ";$env:USERPROFILE\.cargo\bin"`). Installer output:
`src-tauri/target/release/bundle/nsis/`. Debug run: `pnpm --filter @time-manger/desktop exec tauri dev`
(set `TM_DESKTOP_BACKEND_DIR` to override the backend folder). Rust tests: `cargo test` in `src-tauri`.

## Not done (needs the owner)

Code signing (certificate), auto-update (updater signing key and a release host), graceful sidecar
shutdown, streaming chat, backend-side token injection by stdin and exclusive bind (backend change),
third-party notices, WebView2 profile cleanup. See the ADR and `docs/security/2026-12-05-desktop-shell-review.md`.

Tests: `cargo test` in `src-tauri` (17 tests; `cargo clippy` is not installed here).
