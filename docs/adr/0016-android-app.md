# ADR-0016: Android app (Capacitor shell, Chaquopy Python core, Kotlin plugins)

- **Status:** Proposed (Phase 16 spike built and measured 2026-12-06; **blocked on one dependency**, see Decision 6)
- **Date:** 2026-12-06
- **Deciders:** platform engineer (Phase 16 spike); owner decision needed on Decision 6

## Context
ADR-0011 chose option D: run the Python domain, scheduling and storage code on Android through Chaquopy,
exposed to the web UI through a Capacitor plugin, with option B (thin client syncing with the desktop)
as the fallback if native wheels, APK size or startup time make D unworkable. Phase 16 asked for a
Capacitor app bundling `apps/web/dist`, a Chaquopy spike with measurements, and Kotlin plugins for share
intent, an opt-in notification listener and local reminders. `apps/web`, `backend/`, `packages/` and
`apps/desktop` were not touched.

## Decision
1. **Shell:** new workspace package `apps/mobile` with Capacitor 9.1.0 (MIT). `webDir` is `../web/dist`,
   served by Capacitor from `https://localhost` (no remote URLs, no cleartext, `allowBackup=false`,
   Capacitor logging `none` because its default verbose log prints plugin call payloads, which would put
   request bodies in logcat). Gradle 9.6.0 (already cached) with AGP 9.4.1 (Kotlin is built in), minSdk 26
   (Capacitor's floor; Chaquopy needs 24), compile/target SDK 37.
2. **Python core:** Chaquopy 17.2.0 (MIT), CPython 3.13 (the backend's `==3.13.*`). The unchanged
   `backend/app` package is staged into the build by a Gradle `Sync` task, not copied into git.
   `android/app/src/main/python/tm_bridge.py` starts an asyncio loop thread, imports `app.main.create_app`,
   drives ASGI lifespan, and calls the app object **in-process** with a hand-built ASGI scope. **There is no
   TCP listener.** `TM_DATA_DIR` is `filesDir/tm-data` (app-private), `TM_ALLOWED_ORIGINS=https://localhost`,
   `TM_SECRET_BACKEND=memory`, `TM_ENFORCE_ACL=false` (the app sandbox is the boundary; POSIX chmod code is not exercised),
   feed polling off, AI provider `none`.
3. **Token and request policy (desktop proxy model, `ApiGuard.kt`, 9 unit tests):** the page's `fetch()` to
   same-origin `/api/v1/*` is routed by a document-start script (`NativeFetchShim`, injected from the plugin's
   `load()` with `WebViewCompat.addDocumentStartJavaScript`, allowed origin `https://localhost` only) to the
   `PythonCore` plugin. The guard allows only GET/POST/PATCH/PUT/DELETE, only paths under `/api/v1/` (rejects `..`, `//`,
   `\`, encoded dots/slashes, control characters), forwards only a header whitelist (`content-type`, `accept`,
   `accept-language`, `x-time-manger-client`, `x-filename`, `origin`), requires `Origin` to be `https://localhost` when present,
   caps the body at 21 MB and drops any page-supplied `Authorization`/`Host`. The session token is read from
   `app.state` inside Python and injected there; it never reaches Kotlin or the page. The shim does not invent
   `X-Time-Manger-Client`. The web app is unchanged. Responses arrive whole (no streaming), like the desktop shell.
4. **Kotlin plugins (all pure policy classes are unit tested, 24 tests, all pass):**
   - **Share intent** (`ShareReceiverActivity`, no UI, translucent, not in recents): `ACTION_SEND` and `SEND_MULTIPLE` for
     text, calendar, csv, pdf, docx, pptx, xlsx. Text goes to `POST /imports/text` (`pasted_text`, title "Shared text (from
     <sender>)"), files to `POST /imports/files` with `X-Filename`. Only `content://` streams (never `file://`), extension
     whitelist, 20 MB cap, file names reduced to a label. It starts the Python core itself, so sharing works when the app is
     not running. Verified on the emulator: a text share started Python and reached the import API (HTTP 503 in the probe
     build, see Decision 6). No runtime permission exists for this flow (the sender grants a temporary URI).
   - **Notification listener** (`TmNotificationListener`, `NotificationCapturePlugin`, `NotificationPolicy`): three independent
     opt-ins. The service is declared `android:enabled="false"` (verified: `pm query-services` does not list it after install), the in-app switch
     defaults to off, and the package allowlist defaults to empty (nothing is captured until the user names packages). Enabling flips the component
     state and opens the system "Notification access" screen; Android requires the user's grant there. Skips ongoing, group-summary,
     `VISIBILITY_SECRET` and own-app notifications, caps text at 4,000 characters, imports through the same text import API with a
     "Notification from <package>" title, and never logs content. Captured text is untrusted data and only produces AI Inbox proposals.
   - **Local reminders** (`LocalRemindersPlugin`, `ReminderScheduler`, `ReminderReceiver`): `POST_NOTIFICATIONS` runtime permission
     (API 33+, via Capacitor's permission flow), exact alarms only if the user allows them (`canScheduleExactAlarms`, with a settings
     shortcut), otherwise `setAndAllowWhileIdle`; reminders persist in app-private preferences and are rescheduled on boot. At most 64 pending,
     id and length validation. Not yet exercised on the emulator (only unit tests).
5. **Debug warm-up:** the interpreter starts on a background thread when the plugin loads, so UI start does not wait for Python.
6. **Blocker for option D (the real backend does not import on Android).** Evidence, reproducible with
   `node scripts/build-apk.mjs --abis x86_64 --core full` (logs are in the Chaquopy pip output):
   - Attempt 1, backend pins exactly: `ERROR: Could not find a version that satisfies the requirement lxml==6.2.1 (from versions: 5.3.0)`. Chaquopy's repo
     (`https://chaquo.com/pypi-13.1`) only has lxml 5.3.0 for Python 3.13. The backend pins 6.2.1 because of the XXE advisory (5.3.0 is below the
     fixed 6.1), so an unpatched lxml would be a security regression for document import.
   - Attempt 2, with `-PtmLxml=5.3.0`: `ERROR: Could not find a version that satisfies the requirement pydantic-core==2.50.5 (from pydantic) (from versions: 0.0.1)` /
     `No matching distribution found`. `pydantic-core` is a Rust extension; PyPI has no `android_*` wheel for it (only the 0.0.1 placeholder is visible
     to the Android platform tags) and Chaquopy's repo does not list it. pip in Chaquopy installs only wheels or pure-Python sdists; it cannot cross-compile.
     FastAPI 0.165, pydantic-settings and every API schema need pydantic 2, so there is no pure-Python substitute without rewriting the backend.
   - Building the wheel ourselves needs Rust with the `aarch64-linux-android` and `x86_64-linux-android` targets, an NDK and Chaquopy's wheel build tooling, which
     Chaquopy documents for Linux/macOS hosts. None of that is installed here and none was installed. Pillow 13 (backend lock) is also newer than the
     Chaquopy wheel (11.0.0); python-docx, openpyxl and python-pptx import lxml/Pillow so they depend on this too. `keyring` has no Android backend.
   - What does work today (the "probe" build, default): starlette 1.10.0, SQLAlchemy 2.1.9, alembic 1.20.1, lxml 5.3.0, pypdf 7.2.0, icalendar 7.3.2,
     python-dateutil 4.0.0 import and run; **SQLite 3.53.4 has FTS5** (`create virtual table ... using fts5` works), so the retrieval memory design (ADR-0010) is feasible.
     When `app.main` fails to import, `tm_bridge` serves a small Starlette stub: `/api/v1/health` answers 200 and every other `/api/v1/*` call returns
     503 `core_unavailable` with the import error. The web app then shows its existing "Backend not running" card (screenshot-verified on the emulator).

## Measurements (2026-12-06; debug builds; emulator x86_64, API 37, WHPX, 2 GB RAM, 3 launches; not a phone)
These measure the **probe** build (Python runtime and pure/available packages, fallback stub). The real backend adds pydantic, FastAPI, SQLAlchemy models,
Alembic migrations and the import parsers, so its startup and memory will be higher: not measurable until the wheels exist.

| Metric | Result |
|---|---|
| APK, x86_64 only | 37,480,318 B (35.7 MiB): Chaquopy assets (stdlib, packages, backend source) 18.5 MB, native libs 12.4 MB, dex 3.8 MB, web dist 1.8 MB |
| APK, arm64-v8a + x86_64 | 55,021,161 B (52.5 MiB); one ABI is about 17.5 MB of that, so a per-ABI (split) arm64 APK is about 37 MB; release/minified size not measured |
| Cold start to first frame (`am start -W`, `LaunchState: COLD`) | first launch after install 3,528 ms (includes Chaquopy asset extraction); then 2,109, 1,972, 1,904 ms. No non-Python baseline was measured, so the Python share of this is unknown |
| Python interpreter start (background thread) | 867 ms first run, 1,216 to 1,422 ms later (competes with the WebView for CPU) |
| `tm_bridge.start` (import attempt, stub app, lifespan) | 210 to 555 ms |
| Memory after ~10 s with Python and self-test | PSS 169,534 KB, RSS 345,008 KB (Java heap 14.7 MB, native heap 42 MB) |
| Unit tests | 24 Kotlin tests pass (`testDebugUnitTest`) |
| Debug build time | about 48 s incremental with warm caches; first build about 2 min including downloads |

## Fallback design notes (ADR-0011 option B, thin client) if the wheels cannot be built
Keep everything above except the Python core. `PythonCore` is the only plugin the web UI sees; swap its implementation behind the same
`request` contract so `apps/web` stays unchanged:
1. **RemoteCore** forwards the guarded `/api/v1/*` request, over the Phase 17 end-to-end encrypted channel (QR pairing, device keys, no plaintext relay,
   SECURITY section 11), to the desktop backend, which already enforces token, Host/Origin and body rules. The phone holds no token.
2. **Offline behaviour:** a thin client cannot do scheduling or imports while the desktop is unreachable. Minimum useful offline set: a read-only snapshot of
   today/week (tasks, work sessions, events, reminders) plus a write queue (create/complete task, add note, share-intent imports) replayed on reconnect with
   server-side conflict rules (state machines and scheduling stay on the desktop, preserving "scheduling is deterministic" and "deadlines are not work sessions").
   Local reminders keep working from the snapshot (they are already local).
3. **Share intent and notification listener are unchanged** in purpose; in B they write to the offline queue and the desktop imports them into the AI Inbox.
4. **Cost:** this breaks "fully functional without the desktop" on the phone, which PRD R-020 step 3 and the local-first principle favor, so B is a
   downgrade, not an equivalent.

## Options for the owner (Decision 6)
- **D1 (recommended, bounded):** a follow-up spike on a Linux or macOS builder (or WSL/CI) to build `pydantic-core` 2.50.5 and `lxml` 6.2.1 (and Pillow if image import is wanted)
  as `android_24_arm64_v8a` / `x86_64` wheels for CPython 3.13, host them as a private wheelhouse (`pip { options("--find-links", ...) }`), then run the
  existing backend tests and a real `create_app()` start on the emulator. Needs owner approval to install Rust Android targets and the NDK (or a CI runner). Unknown
  until tried: wheel build success, release APK size, startup with the real app, and the code paths that assume desktop OS features (child-process import workers with
  `resource` memory limits, `keyring`, `multiprocessing`).
- **B:** adopt the thin client above now and revisit D when pydantic-core publishes Android wheels (PEP 738 defines Android wheel tags, so upstream wheels are plausible but none exist today).
- **A:** TypeScript shared core (ADR-0011 option A); largest rewrite, rejected earlier.

## What `apps/web` would need (not changed here)
- Uploads use `XMLHttpRequest` in `packages/contracts/src/client.ts`; the shim covers `fetch` only. Either pass `createClient({ fetch })` when a platform flag is present (the client already
  routes uploads through `options.fetch` when given) or add an XHR shim. Until then the in-app Import upload button will not reach Python (share-intent imports do).
- The "Backend not running ... pnpm api" copy is desktop-dev text; on Android it should say the on-device core is unavailable (platform flag `window.Capacitor?.isNativePlatform()`).
- ASTA chat streaming arrives whole; `viewport-fit=cover` and safe-area insets should be checked with EdgeToEdge on (the first screenshot looked correct on a gesture-navigation emulator).
- Microphone (voice) needs `RECORD_AUDIO` and a WebView permission flow; not declared or tested.

## Security notes (needs a `security-reviewer` review before acceptance: storage, permissions, ingestion)
- The share activity is exported by necessity: any app can push text or files into the AI Inbox. Mitigations: untrusted-data path only, proposals need review, backend
  import rate limit and size caps; no automatic tool execution. Consider a "ask before importing" confirmation.
- The notification service is exported but protected by `BIND_NOTIFICATION_LISTENER_SERVICE`; it is disabled by default.
- Plugin methods are reachable only from the single app origin; the page cannot choose a host, a header outside the whitelist or the token.
- `TM_SECRET_BACKEND=memory`: subscribed-feed URLs are lost on restart until an Android Keystore secret adapter exists; `TM_ENFORCE_ACL=false` relies on the app sandbox; `allowBackup=false` keeps data out of cloud backup (a user-controlled export is the supported path).
- Debug builds use the default debug keystore only; no release signing key exists.

## Not done
Backend running on Android (blocked above); release build, minification and signing; real-device (arm64) test; reminders and permission flows exercised on a device; share of files
verified end to end (text only); Android Keystore secret store; LiteRT-LM spike (R-146); Play policy review for notification access; Appium/Playwright smoke suite; XHR upload path; streaming.
