# Time Manger — Dependencies and Licensing

Status: Draft v0.1. **Nothing in this list has been installed.** Licenses are recorded from
general knowledge and must be confirmed from each project's LICENSE file and package metadata
at install time (R-190). Column "Verified" is filled in only when checked against the source.

## 1. Development environment (detected 2026-12-03)

| Tool | Status on this machine | Needed for | Action |
|---|---|---|---|
| Git | 2.54.0 installed | Version control, rollback | None (repo not yet initialized) |
| GitHub CLI | 2.106.0 installed | PRs (optional) | None |
| Python | 3.11.3 via `py` launcher (the `python` command is the Microsoft Store stub) | Backend | Consider uv-managed Python 3.12/3.13 (decision) |
| uv | **Not installed** | Python env and lockfile | Install when the backend starts (approval needed) |
| Node.js | **26.14.0 LTS installed 2026-12-03** (winget, hash verified) | Frontend tooling | Done (owner approved) |
| npm | 11.21.3 (bundled) | Global installs only | — |
| pnpm | **12.25.1 installed 2026-12-03** (npm global) | Monorepo package manager | Done (owner approved) |
| winget | 1.29.380 | Installing tools | — |
| Ollama | 0.40.19 installed | Local AI | None |
| Local models | `qwen3-vl:4b-instruct` | AI tests | Others only after benchmark plan approval |
| Rust / Cargo | 1.100.1 (rustup, msvc) + VS Build Tools 2026 C++ + WebView2, installed by the owner 2026-12-05 | Tauri (apps/desktop) | Phase 15 |
| Java / Android SDK | Not installed | Android (future) | Phase 16 |
| Docker | Not installed | Not required | — |
| Claude Code | 2.1.181 | ASTA Studio | — |

## 2. Planned dependencies

Legend: ✅ permissive, compatible with commercial closed-source distribution · ⚠️ needs review · ❌ avoid.

### Frontend

| Package | Purpose | License | Commercial | Verified |
|---|---|---|---|---|
| React, React DOM | UI | MIT | ✅ | 2026-12-04 |
| TypeScript | Language | Apache-2.0 | ✅ | 2026-12-04 |
| Vite | Build/dev server | MIT | ✅ | 2026-12-04 |
| Tailwind CSS v4 | Styling | MIT | ✅ | 2026-12-04 |
| shadcn/ui (copied components) + Radix UI primitives | Components | MIT | ✅ | 2026-12-04 |
| FullCalendar **Standard** (core, daygrid, timegrid, interaction, list, rrule) | Calendar | MIT | ✅ | 2026-12-04 |
| FullCalendar **Premium** (timeline, resource views) | — | Commercial license | ❌ Not used | — |
| lucide-react | Icons | ISC | ✅ | 2026-12-04 |
| rrule (JS) | Recurrence | BSD-3-Clause | ✅ | No |
| TanStack Query | Server state | MIT | ✅ | No |
| i18next + react-i18next | i18n | MIT | ✅ | 2026-12-04 |
| Inter, Noto Sans Hebrew, Noto Sans Arabic | Fonts (self-hosted) | SIL OFL 1.1 | ✅ | 2026-12-04 |

### Backend

| Package | Purpose | License | Commercial | Verified |
|---|---|---|---|---|
| FastAPI | API | MIT | ✅ | 2026-12-04 |
| Uvicorn | ASGI server | BSD-3-Clause | ✅ | 2026-12-04 |
| Pydantic v2 | Validation | MIT | ✅ | 2026-12-04 |
| SQLAlchemy 2 | ORM | MIT | ✅ | 2026-12-04 |
| Alembic | Migrations | MIT | ✅ | 2026-12-04 |
| SQLite (stdlib sqlite3) + FTS5 | Database | Public domain | ✅ | 2026-12-04 |
| sqlite-vec | Vector search | MIT / Apache-2.0 | ✅ | No |
| python-dateutil | RRULE, dates | BSD-3-Clause / Apache-2.0 (dual) | ✅ | 2026-12-04 |
| keyring | OS credential storage | MIT | ✅ | No |
| platformdirs | Data directories | MIT | ✅ | No |
| httpx | HTTP client | BSD-3-Clause | ✅ | 2026-12-04 |
| icalendar | iCal parsing | BSD-2-Clause | ✅ | No |
| pypdf | PDF text | BSD-3-Clause | ✅ | No |
| **PyMuPDF** | PDF | **AGPL-3.0 / commercial** | ❌ Avoid | — |
| python-docx / openpyxl / python-pptx | Office parsing | MIT | ✅ | No |
| Docling | Advanced document conversion (optional) | MIT | ✅ (check model deps) | No |
| Tesseract OCR | OCR | Apache-2.0 | ✅ | No |
| Google OR-Tools | Optimization (later) | Apache-2.0 | ✅ | No |

### AI and voice

| Component | Purpose | License | Commercial | Verified |
|---|---|---|---|---|
| Ollama | Local inference runtime | MIT | ✅ | No |
| whisper.cpp | STT | MIT | ✅ | No |
| Whisper model weights | STT models | MIT | ✅ | No |
| Piper (maintained fork) | TTS | **GPL-3.0** | ⚠️ | No |
| Kokoro | TTS (English) | Apache-2.0 | ✅ | No |
| Model weights | See `docs/AI_MODELS.md` | Varies (Apache-2.0, MIT, custom) | Per model | No |

### Testing and quality

| Package | License | Commercial | Verified |
|---|---|---|---|
| Vitest | MIT | ✅ | 2026-12-04 |
| Testing Library | MIT | ✅ | 2026-12-04 |
| Playwright | Apache-2.0 | ✅ | 2026-12-04 |
| axe-core / @axe-core/playwright | MPL-2.0 (dev only) | ✅ dev use | 2026-12-04 |
| Pytest | MIT | ✅ | 2026-12-04 |
| Hypothesis | MPL-2.0 (dev only) | ✅ dev use | 2026-12-04 |
| Ruff | MIT | ✅ | 2026-12-04 |
| ESLint, Prettier | MIT | ✅ | 2026-12-04 |
| mypy / pyright | MIT | ✅ | No |

### Future platforms

| Component | License | Commercial | Verified |
|---|---|---|---|
| Tauri 2 | MIT / Apache-2.0 | ✅ | 2026-12-05 |
| Capacitor | MIT | ✅ | 2026-12-06 |
| Kotlin | Apache-2.0 | ✅ | No |
| LiteRT-LM | Apache-2.0 | ✅ | No |
| PyInstaller (sidecar bundling) | GPL-2.0 with bootloader exception | ⚠️ review (generally allowed for bundling) | No |

## 3. Compatibility notes

- Python 3.11 is supported by FastAPI, Pydantic v2 and SQLAlchemy 2; 3.12+ is recommended for speed.
- Tailwind v4 uses CSS-first configuration; shadcn/ui supports Tailwind v4.
- FullCalendar v6 supports React through `@fullcalendar/react` and RTL via `direction: 'rtl'`.
- sqlite-vec loads as a SQLite extension; Python's bundled SQLite must allow extension loading
  (check on Windows; fallback: `apsw` or a pure-Python vector index).

## 4. Reviewed versions (2026-12-03)

Source: `docs/research/2026-12-tooling-review.md`, compiled by ASTA Studio and its specialists
from npm, PyPI and GitHub. Each fact there cites its URL. Versions are pinned exactly in
`package.json` / `pyproject.toml`; lockfiles (`pnpm-lock.yaml`, `uv.lock`) are committed.

### Dependency policy
- Exact versions (no `^`/`~`) for direct dependencies; lockfiles committed.
- Production (`dependencies`) and development (`devDependencies` / `[dependency-groups] dev`)
  are kept separate.
- Prefer lightweight packages; no premium/commercial components without owner approval.
- Packages with install scripts are blocked by default (pnpm `onlyBuiltDependencies` allow-list).

### Key decisions from the review
| Topic | Decision | Reason |
|---|---|---|
| Node.js | 26.14.0 (Active LTS, EOL 2029-04-30) | Vitest 5, i18next 27, axe need ≥22.12; Capacitor 9 needs ≥24 |
| TypeScript | **6.0.3, not 7.x** | typescript-eslint 8.74.0 supports TS `>=4.8.4 <6.1.0` |
| FullCalendar | **v6.1.22 Standard packages** (core, react, daygrid, timegrid, interaction, list) for now — ADR-0012 (Proposed) | All MIT; proven RTL; still patched (2026-10-16). v7 (7.1.5, MIT) has unverified RTL support. Premium packages (`*scheduler*`, `resource*`, `timeline`, `scrollgrid`, `adaptive`) are commercial/AGPLv3 — **never used** |
| FastAPI | Plain `fastapi` without `[standard]` | The extras add an OTLP exporter and cloud CLI |
| lxml | Constrain to ≥6.1 | XXE advisory below 6.1.0 |
| Python | uv-managed 3.12 or 3.13 (decision pending) | Bundled SQLite 3.40.1 in 3.11.3 is below sqlite-vec's recommended 3.41 |
| sqlite-vec | 0.1.9, behind an interface with a fallback | Pre-1.0, no activity since 2026-05 |
| PyMuPDF | Not used | AGPL-3.0 |

### Pinned versions (reviewed; installed only when their phase starts)
| Production | Version | Development | Version |
|---|---|---|---|
| react, react-dom | 19.3.1 | vite | 8.4.1 |
| @fullcalendar/* (v6 Standard) | 6.1.22 | @vitejs/plugin-react | 6.3.1 |
| radix-ui | 1.8.1 | tailwindcss, @tailwindcss/vite | 4.3.5 |
| @tanstack/react-query | 5.108.4 | typescript | 6.0.3 |
| i18next / react-i18next | 27.2.10 / 18.0.3 | typescript-eslint | 8.74.0 |
| lucide-react | 1.87.0 | vitest | 5.1.2 |
| fastapi | 0.165.0 | @testing-library/react / dom | 16.3.3 / 10.4.2 |
| uvicorn | 0.55.0 | @playwright/test | 1.65.2 |
| pydantic | 2.14.4 | @axe-core/playwright | 4.14.1 |
| sqlalchemy | 2.1.9 | ruff | 0.17.6 |
| alembic | 1.20.1 | pytest | 9.2.0 |
| pypdf | 7.2.0 | hypothesis | 6.170.27 |
| python-docx / openpyxl / python-pptx | 1.2.0 / 3.1.5 / 1.0.2 | | |
| keyring | 25.7.0 | | |
| sqlite-vec (Phase 9) | 0.1.9 | | |
| ortools (later) | 9.15.6755 | | |
| whisper.cpp (Phase 10) | 1.9.6 | | |
| Tauri (Phase 15) / Capacitor (Phase 16) / LiteRT-LM (Phase 16) | 2.13.0 / 9.0.0 / 0.20.0 | | |

The actual installed versions for the web app are in `apps/web/package.json` and `pnpm-lock.yaml`.

### Claude Code development tools (ASTA Studio only, never production ASTA)
| Tool | Decision | Reason |
|---|---|---|
| Frontend Design plugin (official) | **Do not install** | Auto-triggers on all UI work and pushes non-default palettes and typefaces; conflicts with `time-manger-design` |
| Playwright marketplace plugin | **Do not install** | Runs `@playwright/mcp@latest` unpinned with no safety flags |
| Playwright MCP 0.0.86 | Optional, pinned and hardened, separate owner approval | Overlaps the desktop browser pane and `@playwright/test` |
| webapp-testing skill | **Do not install** | Runs `Popen(shell=True)`; duplicates `@playwright/test`; its bundle pulls in frontend-design |
| code-review plugin, pr-review-toolkit | Skip | Duplicate bundled `/code-review` and our review agents; toolkit agents have unrestricted tools |
| security-guidance plugin | Deferred | Runs an unpinned `pip install` on every session start |
| claude-security plugin | **Do not install** | Proprietary license, very broad hooks |
| Browser testing | `@playwright/test` as a pinned devDependency | Repeatable, scriptable, in CI |

## 4a. Installed direct dependencies not yet recorded above (found by the 2026-12-04 traceability audit)

These packages are in `apps/web/package.json`, `packages/ui/package.json` or `backend/pyproject.toml`
but were missing from §2 and §4, so the R-190 "confirm licensing before installation" step is not
documented for them. Licenses below are from general knowledge and **must be confirmed** from each
package's LICENSE file (then set Verified to the date). **Confirmed 2026-12-04** from installed
package metadata (see §4b); all match.

| Package | Where | Purpose | License | Commercial | Verified |
|---|---|---|---|---|---|
| react-router 8.5.3 | web | Routing | MIT | ✅ | 2026-12-04 |
| clsx 2.1.1 | web, ui | Class names | MIT | ✅ | 2026-12-04 |
| class-variance-authority 0.7.1 | ui | Component variants (shadcn/ui pattern) | Apache-2.0 | ✅ | 2026-12-04 |
| tailwind-merge 3.7.3 | ui | Class merging (shadcn/ui pattern) | MIT | ✅ | 2026-12-04 |
| @fontsource/inter, noto-sans-hebrew, noto-sans-arabic 5.3.0 | web | Self-hosted fonts | Package MIT; fonts SIL OFL 1.1 | ✅ | 2026-12-04 |
| jsdom 31.0.1 (dev) | web, ui | Test DOM | MIT | ✅ dev | 2026-12-04 |
| @testing-library/user-event, @testing-library/jest-dom (dev) | web, ui | Tests | MIT | ✅ dev | 2026-12-04 |
| pydantic-settings 2.16.3 | backend | Configuration | MIT | ✅ | 2026-12-04 |
| tzdata 2026.6 | backend | IANA time zones on Windows | Apache-2.0 (data public domain) | ✅ | 2026-12-04 |
| python-dateutil 4.0.0 | backend | RRULE (listed in §2 without version) | Apache-2.0 / BSD-3-Clause | ✅ | 2026-12-04 |
| httpx 0.29.0 (dev) | backend | API tests | BSD-3-Clause | ✅ dev | 2026-12-04 |

Version drift to reconcile: `lucide-react` is installed at 1.85.0 while §4 lists 1.87.0;
TanStack Query is listed but not installed. The backend pins Python `==3.13.*` (uv-managed 3.13.18),
which settles decision D-6 in practice and should be recorded by the owner.

## 4c. Phase 6+ installs approved by the owner (2026-12-05)

Owner approved "Document parsers", "AI models", "Voice (whisper.cpp)" and "Desktop/Android toolchains".
Backend packages added with exact pins (`backend/pyproject.toml`, `uv.lock`); licenses read from
installed metadata on 2026-12-05.

| Package | Version | Purpose | License | Commercial | Verified |
|---|---|---|---|---|---|
| pypdf | 7.2.0 | PDF text | BSD-3-Clause | ✅ | 2026-12-05 |
| python-docx | 1.2.0 | Word | MIT | ✅ | 2026-12-05 |
| openpyxl | 3.1.5 | Excel | MIT | ✅ | 2026-12-05 |
| python-pptx | 1.0.2 | PowerPoint | MIT | ✅ | 2026-12-05 |
| icalendar | 7.3.2 | iCalendar import | BSD-2-Clause | ✅ | 2026-12-05 |
| lxml | 6.2.1 (≥6.1 for the XXE advisory) | XML (docx/pptx) | BSD-3-Clause | ✅ | 2026-12-05 |
| keyring | 25.7.0 | OS credential storage | MIT | ✅ | 2026-12-05 |
| transitive: pillow 13.0.0 (MIT-CMU), xlsxwriter 3.3.5 (BSD-2), et-xmlfile 2.0.0 (MIT), jaraco-* (MIT), more-itertools 11.2.1 (MIT), pywin32-ctypes 0.2.3 (BSD-3) | | | permissive | ✅ | 2026-12-05 |

Ollama models pulled (default model folder on C:, 113 GB free; moving to D: is still optional):
`qwen3.5:4b-q4_K_M`, `qwen3:4b-instruct-2507-q4_K_M`, `bge-m3` (licenses per `docs/AI_MODELS.md`).

## 4d. Phase 15 desktop toolchain (owner-approved 2026-12-05)

Owner approved the desktop toolchain: Rust 1.100.1 (rustup, msvc), Visual Studio Build Tools 2026
C++ workload, WebView2 runtime. Packages are confined to `apps/desktop` (new workspace package).

| Component | Version | Purpose | License | Commercial | Verified |
|---|---|---|---|---|---|
| @tauri-apps/cli | 2.13.0 (exact, devDependency) | Build/bundle (npm metadata `Apache-2.0 OR MIT`) | Apache-2.0 OR MIT | ✅ dev | 2026-12-05 |
| @tauri-apps/api | 2.13.0 (exact, devDependency) | JS API types; **not imported by the web app** | Apache-2.0 OR MIT | ✅ | 2026-12-05 |
| tauri / tauri-build crates | 2.13.x (Cargo.lock) | Desktop shell | Apache-2.0 OR MIT | ✅ | 2026-12-05 (crates.io metadata, rechecked with `cargo metadata`) |
| PyInstaller | 6.22.3 (build-time only, `uv run --with`, not added to `backend/pyproject.toml` or `uv.lock`) | One-dir bundle of the backend sidecar | GPL-2.0-or-later **with a special exception** that allows building and distributing non-free (commercial) programs | ✅ for bundling | 2026-12-05 (PyPI metadata) |
| pyinstaller-hooks-contrib | 2026.10 (transitive of PyInstaller, build-time only) | Build hooks | GPL-2.0 or Apache-2.0 | ✅ | 2026-12-05 (PyPI classifiers) |

PyInstaller decision (owner brief allowed it per the note in section 2): the exception applies to the
bootloader and to the output; the built backend is not a derivative of PyInstaller and may stay
proprietary. Conditions: PyInstaller stays out of the runtime dependency set (it is invoked with
`uv run --with`, so `uv.lock` is unchanged), its hooks are not shipped, and the installer's third-party
notices list it. Nuitka stays the fallback if a reviewer rejects the exception.

## 4e. Phase 16 Android toolchain (owner-approved 2026-12-05; licenses checked 2026-12-06 before first use)

Owner approved the Desktop/Android toolchains: Temurin JDK 21.0.13 and the Android SDK (platform 37.0,
build-tools 36.0.0, emulator, x86_64 `google_apis_playstore` image) were already installed. No system
image or AI model was downloaded. Packages are confined to `apps/mobile` (new workspace package).

| Component | Version | Purpose | License | Commercial | Verified |
|---|---|---|---|---|---|
| @capacitor/core, @capacitor/android, @capacitor/cli | 9.1.0 (exact; cli is a devDependency) | Android shell around `apps/web/dist` | MIT | ✅ | 2026-12-06 (npm metadata and installed `package.json`) |
| Chaquopy Gradle plugin `com.chaquo.python:gradle` | 17.2.0 | Python 3.13 on Android | MIT (Maven POM) | ✅ | 2026-12-06 |
| Chaquopy runtime `com.chaquo.python:target` (CPython 3.13.16) and `runtime:bootstrap` | 3.13.16-0 / 17.2.0 | Interpreter shipped inside the APK | MIT (POM; CPython itself is PSF-2.0) | ✅ | 2026-12-06 |
| Android Gradle Plugin `com.android.tools.build:gradle` | 9.4.1 | Build | Apache-2.0 (POM) | ✅ | 2026-12-06 |
| androidx appcompat 1.8.0, core 1.19.1, core-splashscreen 1.2.0, coordinatorlayout 1.3.0, webkit 1.17.1, activity 1.13.0, fragment 1.9.1 | pinned by Capacitor's `variables.gradle` | Android UI and WebView support | Apache-2.0 (POM, webkit and core checked) | ✅ | 2026-12-06 |
| JUnit | 4.13.2 (unit tests only, not in the APK) | Kotlin unit tests | EPL-1.0 | ⚠️ test-only; EPL is not in the section 5 allow list, owner to accept (not shipped) | 2026-12-06 (POM) |
| Gradle | 9.6.0 (wrapper, already in `~/.gradle`; Chaquopy 17.2 documents support for 7.3 - 9.5, 9.6.0 worked in this spike) | Build | Apache-2.0 | ✅ dev | 2026-12-06 |
| Python wheels fetched at build time by Chaquopy's pip | lxml 5.3.0 (BSD-3-Clause), chaquopy-libxml2 and chaquopy-libxslt (MIT, native libs), starlette 1.10.0 (BSD-3-Clause), SQLAlchemy 2.1.9, alembic 1.20.1, python-dateutil 4.0.0, tzdata 2026.6, pypdf 7.2.0, icalendar 7.3.2, anyio 4.16.0 (all permissive, same pins as `backend/uv.lock` except lxml) | In-process backend probe | permissive | ✅ | 2026-12-06 (licenses as in 4b/4c; lxml 5.3.0 and the two chaquopy-lib wheels from their PyPI/chaquo.com metadata) |

**Network access during builds (recorded as required).** Gradle fetched its own dependencies from
`dl.google.com` (Google Maven), Maven Central and the Gradle plugin portal, and Chaquopy's pip fetched wheels
from `pypi.org` and `https://chaquo.com/pypi-13.1`. Everything is cached in `~/.gradle`; a re-run needs the network
only for new versions. The Gradle wrapper is pinned to the already cached `gradle-9.6.0-bin` (no new distribution was downloaded).

**Not available (blocker, ADR-0016).** `pydantic-core` 2.50.5 (required by pydantic 2.14.4, hence by FastAPI) has no Android wheel on PyPI or
`chaquo.com/pypi-13.1`; `lxml` 6.2.1 (the backend pin, chosen for the XXE advisory) is not published there either (only 5.3.0).
No Rust Android targets or NDK are installed, and none were installed for this spike.

## 4f. On-device ASTA on Android (owner-approved 2026-12-12; licenses checked 2026-12-12 before download)

Owner approved LiteRT-LM and the Gemma 4 E2B model ("Yes, approve", 2026-12-12; plan in `docs/phone/asta-on-phone-study.md`).
Only `apps/mobile` uses them. The model is not in git or in the APK.

**Since 2026-12-15 (ASTA on hold for the phone version, owner decision) LiteRT-LM is not in the default phone build.** It is only
added with `node apps/mobile/scripts/build-apk.mjs ... -PtmLocalAi=true`; the approval and the license check below still apply then.

| Component | Version | Purpose | License | Commercial | Verified |
|---|---|---|---|---|---|
| `com.google.ai.edge.litertlm:litertlm-android` | 0.20.1 (Google Maven; arm64-v8a and x86_64 native libs) | Runs the model on the phone (`LocalAiPlugin.kt`) | Apache-2.0 | ✅ | 2026-12-12 (repo LICENSE, AAR contents) |
| its transitive deps: `com.google.ai.edge.litert:litert` + `litert-gpu` 2.4.1, gson 2.14.0, kotlin-reflect 2.4.0, kotlinx-coroutines-android 1.11.0 | as pinned by its POM | LiteRT runtime, JSON, Kotlin | Apache-2.0 | ✅ | 2026-12-12 (POMs) |
| Kotlin Gradle plugin `org.jetbrains.kotlin:kotlin-gradle-plugin` | 2.4.21 (replaces AGP 9.4's built-in 2.2.10; LiteRT-LM is compiled with Kotlin 2.4) | Build | Apache-2.0 | ✅ | 2026-12-12 |
| Model `litert-community/gemma-4-E2B-it-litert-lm`, file `gemma-4-E2B-it.litertlm` | commit 0cf3bf1b, 2,588,147,712 bytes, SHA-256 `181938105e0eefd105961417e8da75903eacda102c4fce9ce90f50b97139a63c` | ASTA's language model on the phone | Apache-2.0 (model card and base model google/gemma-4-E2B-it); not gated, no terms to accept | ✅ | 2026-12-12 (Hugging Face API: `license: apache-2.0`, `gated: false`) |

The model was downloaded once to `D:\TimeMangerModels\litert\` (outside the repo) and copied to the test phone with adb.

## 4b. License audit of installed packages (R-190, 2026-12-04)

Method: `pnpm -r licenses list --json` (license field of every installed npm package, direct and
transitive, in all workspace packages) and `importlib.metadata` for every distribution in the backend
`uv` environment (`License-Expression`, `License` or license classifiers). Nothing was installed or
downloaded for the audit. Rows in §2 and §4a marked with the date were confirmed this way.

**npm (331 packages):** MIT 275, Apache-2.0 21, ISC 11, BSD-2-Clause 8, BSD-3-Clause 3, 0BSD 1,
MPL-2.0 4, OFL-1.1 3, BlueOak-1.0.0 4, CC-BY-4.0 1. No GPL, AGPL, LGPL, SSPL, BUSL or unknown licenses.

| Non-standard license | Packages | Assessment |
|---|---|---|
| MPL-2.0 | axe-core, @axe-core/playwright (dev tests); lightningcss + win32 binary (Tailwind build tool) | File-level copyleft; used unmodified; not shipped in the app bundle. ✅ |
| OFL-1.1 | @fontsource/inter, noto-sans-hebrew, noto-sans-arabic | Fonts may be bundled with software, not sold on their own. ✅ |
| BlueOak-1.0.0 | minimatch, lru-cache, graceful-fs, @isaacs/nonrecursive-glob-match (dev tooling) | Permissive. ✅ |
| CC-BY-4.0 | caniuse-lite (browser data used at build time) | Attribution; build-time only. ✅ |

**Python backend (34 distributions incl. dev):** MIT (fastapi, pydantic, pydantic-core,
pydantic-settings, SQLAlchemy, alembic, Mako, anyio, h11, annotated-types, annotated-doc,
typing-inspection, pytest, pluggy, iniconfig, ruff), BSD-3-Clause (uvicorn, starlette, click, httpx,
httpcore, idna, MarkupSafe, python-dateutil, python-dotenv), BSD-2-Clause (Pygments), BSD (colorama),
Apache-2.0 (tzdata, opentelemetry-api, sortedcontainers), Apache-2.0 OR BSD-2-Clause (packaging),
PSF-2.0 (typing_extensions), MPL-2.0 (certifi, hypothesis). Nothing more restrictive than MPL-2.0.

Notes:
- certifi (MPL-2.0) is a transitive runtime dependency via httpx; used unmodified. ✅
- opentelemetry-api arrives transitively (API only, no exporter, no network). Keep plain `fastapi`
  without `[standard]` so no OTLP exporter is installed.
- Re-run this audit whenever a lockfile changes (planned CI step for R-190).

## 5. Process for adding a dependency

1. Check the license (allowed: MIT, BSD, Apache-2.0, ISC, MPL-2.0 for dev tools, OFL for fonts).
2. Check maintenance, size and security advisories.
3. Record it here with "Verified: yes" and the date.
4. Get owner approval for new runtime dependencies.
