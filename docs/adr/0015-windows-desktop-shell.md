# ADR-0015: Windows desktop shell (Tauri 2, backend sidecar, Rust-side API proxy)

- **Status:** Proposed (spike built and measured 2026-12-05; security review `docs/security/2026-12-05-desktop-shell-review.md` found no CRITICAL/HIGH; shell-side fixes applied, pending commit)
- **Date:** 2026-12-05
- **Deciders:** platform engineer (Phase 15 spike)

## Context
Phase 15 wraps the web app for Windows. ARCHITECTURE section 12 planned Tauri plus the backend as a
bundled sidecar; the open points were sidecar size, signing, and Tauri vs Electron. The backend
contract (`backend/API.md`) requires a session token on every call and checks Host, Origin and
X-Forwarded-Host, and the token must never be visible to the web page.

## Decision
1. **Tauri 2.13.0** in a new workspace package `apps/desktop` (nothing in `apps/web`, `backend/app`
   or `packages/` changes). Only the `tauri` crate is used: no plugins, no shell/fs/http/opener.
   `capabilities/default.json` grants zero permissions; the page cannot call any Rust command.
2. **UI delivery:** the window loads `http://tm.localhost/`, a custom scheme (`tm`) answered by Rust
   from the embedded `apps/web/dist`. CSP (response header and `tauri.conf.json`):
   `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:;
   font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-src 'none'; object-src 'none';
   base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. `'unsafe-inline'` is for styles only
   (FullCalendar sets inline styles). Navigation outside `tm.localhost` is blocked.
3. **Sidecar:** Rust spawns the backend with `CREATE_NO_WINDOW`, stdio to null, a random free loopback
   port (`TM_PORT`), `TM_ALLOWED_ORIGINS=http://tm.localhost` and `TM_ALLOWED_FORWARDED_HOSTS=tm.localhost`.
   Release builds bundle a PyInstaller **one-dir** build as a Tauri resource (`sidecar/`); debug builds
   without a bundle fall back to `uv run` from `backend/`. The sidecar is spawned suspended, assigned to a Win32 Job Object with `KILL_ON_JOB_CLOSE`, then resumed, so the backend and its import workers die with the shell even on a crash or Task Manager kill. A named mutex allows one shell per user. The environment is scrubbed: every inherited `TM_*` and `PYTHON*` path variable is removed and only the reviewed set is passed (`TM_ENFORCE_ACL=true`, `TM_DATA_DIR` as the one supported override).
4. **Rust-side proxy** (`src-tauri/src/proxy.rs`) implements the contract of the Vite dev proxy:
   only `/api/v1/*`; rejects a foreign `Origin` or a `Sec-Fetch-Site` other than `same-origin`
   (403 `proxy_forbidden`); strips any page-supplied `Authorization` (only a whitelist of headers is
   forwarded); injects `Authorization: Bearer <token>`; sets upstream `Host: 127.0.0.1:<port>` and
   `X-Forwarded-Host: tm.localhost`; does not invent `X-Time-Manger-Client` (the web code adds it);
   re-reads the token once on 401; 503 `backend_unreachable` while the backend is down.
4a. **Backend identity (security review #1, shell side).** The stale `session-token` is deleted before spawn. After `/health` answers, the shell reads the TCP listener table (`GetExtendedTcpTable`) and requires every IPv4 listener on the port to belong to the sidecar job; otherwise it kills the sidecar and fails closed. No token is read or sent before this check. Proxy hardening: only GET/POST/PUT/PATCH/DELETE, `x-filename` is forwarded for uploads, response framing is verified (Content-Length, strict chunked, 502 on mismatch or overflow), API responses get `nosniff`, `CSP default-src none; sandbox` and `no-store`, at most 32 requests in flight, navigation is limited to exactly `http://tm.localhost/`.
5. **Installer:** NSIS, per-user (`currentUser`, no admin), unsigned. Signing and auto-update are not
   configured; they need the owner's code-signing certificate and an updater key pair and release
   host. No key or certificate was created.
6. **PyInstaller** (GPL-2.0-or-later with the exception for non-free programs) is used build-time
   only via `uv run --with pyinstaller==6.22.3`; it is not in `pyproject.toml` or `uv.lock`
   (`docs/DEPENDENCIES.md` 4d).

## Deviations and known limits
- **Token delivery (open, needs backend).** The brief asked for the token to be passed by environment or stdin. The backend
  generates its own token and writes it only to `<data dir>/session-token` (owner-only ACL); it has no
  option to accept one. Backend code was out of scope, so the shell reads that file into memory. The
  token is not on a command line, not in env, not logged, and not given to the page. Proposed
  follow-up (backend owner): accept `TM_SESSION_TOKEN_STDIN=1` and read one line from stdin, and skip
  writing the file when set.
- **Streaming.** Tauri custom-scheme responses are whole bodies, so ASTA chat streaming (`/ai/chat`,
  `StreamingResponse`) arrives at once when it finishes, not token by token. Fix options: a loopback
  proxy listener with an unguessable path secret, or emitting chunks as Tauri events. Not built.
- **Shutdown** is a forced kill by closing the job handle; SQLite WAL makes this crash-safe but a
  graceful stop endpoint is better. A second launch exits silently (it does not focus the first window yet).
- **Still open from the security review:** #9 (WebView2 profile and uninstall data), #10 (signing, owner), #12 (third-party notices, keyring check in the frozen build), the backend stdin token and exclusive bind (#1), a backend data-directory lock file (#2). `cargo clippy` is not installed on this toolchain and was not run.
- **Ollama and whisper.cpp** are not bundled; ASTA stays off (`provider none`) until configured.
- Microphone access (voice) under WebView2 for a custom scheme is not verified.
- The icon is a generated placeholder, not a brand asset.

## Alternatives considered
- Electron: larger runtime (bundles Chromium) and no need for Node in the shell; Tauri uses the OS
  WebView2 that is already present on Windows 11. Not benchmarked here.
- Single-file PyInstaller (`--onefile`): extracts to a temp folder on every start, slower and a
  larger attack surface for temp-dir tampering. One-dir chosen.
- Nuitka: not tried; kept as fallback if the PyInstaller license exception is rejected.
- A loopback HTTP server for the UI plus API (no custom protocol): exposes the token-injecting hop
  to every local process and browser. Rejected.

## Consequences
Measured results and commands are in `docs/ARCHITECTURE.md` section 12 and `apps/desktop/README.md`.
Changes to ingestion, auth, storage, secrets or permissions need a `security-reviewer` review before
this ADR is accepted.
