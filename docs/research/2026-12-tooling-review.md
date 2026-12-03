# Time Manger — Tooling and Dependency Review (2026-12)

Status: Research only, 2026-12-03. **Nothing was installed, downloaded, pulled or cloned.**
Prepared by ASTA Studio from four parallel specialist reviews (architect, ai-engineer,
mobile-engineer, security-reviewer). Facts come from the registries, repositories and official docs
cited. ASTA Studio independently re-checked seven of them on 2026-12-03 (marked "re-checked"). Where
a fact could not be confirmed, it says **unverified**. All model recommendations are
**unbenchmarked**. No benchmarks have been run.

Common sources (used throughout unless a row cites another):
- npm: `https://registry.npmjs.org/<pkg>` (dist-tags.latest, time[ver], license, engines)
- PyPI: `https://pypi.org/pypi/<pkg>/json`
- GitHub: `https://api.github.com/repos/<owner>/<repo>/releases`
- Advisories: npm bulk advisory endpoint (no advisories for the listed npm versions) and
  `https://api.osv.dev/v1/query` (no advisories for the listed PyPI versions, except lxml as
  noted below)

---

## 1. Area tables

Each table uses these columns: Purpose | Compatibility | Maintenance (latest + date) | License |
Security concerns | Install requirements | Runtime deps | Commercial | Phase.

### 1.1 Frontend

| Package | Purpose | Compatibility | Maintenance | License | Security concerns | Install req. | Runtime deps | Commercial | Phase |
|---|---|---|---|---|---|---|---|---|---|
| react / react-dom | UI | OK | 19.3.1, 2026-10-14 ([npm](https://registry.npmjs.org/react)) | MIT | none known | — | — | OK | 1 |
| vite | Build and dev server | OK | 8.4.1, 2026-12-02 ([npm](https://registry.npmjs.org/vite), re-checked) | MIT | Keep the dev server on localhost | node ^20.19 or >=22.12 | rolldown, lightningcss | OK (dev) | 1 |
| tailwindcss + @tailwindcss/vite | Styling | Works with vite 5–8 | 4.3.5, 2026-11-06 ([npm](https://registry.npmjs.org/tailwindcss)) | MIT | — | — | — | OK (dev) | 1/3 |
| typescript | Language | **7.x is `latest` (native port), but typescript-eslint 8.74.0 requires TS `>=4.8.4 <6.1.0`** (re-checked) | 7.0.2 (2026-07); 6.0.3 (2026-04-16) ([npm](https://registry.npmjs.org/typescript)) | Apache-2.0 | — | node >=16.20 | — | OK (dev) | 1 (pin 6.0.x) |
| typescript-eslint | Linting | Needs TS <6.1 | 8.74.0 ([npm](https://registry.npmjs.org/typescript-eslint), re-checked) | MIT | — | — | — | OK (dev) | 1 |
| shadcn (CLI) + radix-ui + tw-animate-css | Components (copied into the repo) | Supports Tailwind v4 | CLI 4.24.0, 2026-12-03; radix-ui 1.8.1; tw-animate-css 1.4.0 ([npm](https://registry.npmjs.org/shadcn); [repo](https://github.com/shadcn-ui/ui)) | MIT | The CLI fetches code from the network; review the copied components | node >=20.18.1 | radix-ui | OK | 3 |
| @fullcalendar/react (v7) | Calendar. In v7 the daygrid, timegrid, interaction, list and multimonth views ship **inside** this package as subpaths | Needs `temporal-polyfill` (MIT, 1.0.9) as a peer. v7 RTL support is **unverified** | 7.1.5, 2026-11-12 ([npm](https://registry.npmjs.org/@fullcalendar/react), re-checked). v7.0.0 on 2026-06-19. v6 still patched: 6.1.22, 2026-10-16 | MIT | — | — | temporal-polyfill | OK | 4 |
| @tanstack/react-query | Server state | react 18/19 | 5.108.4, 2026-11-23 ([npm](https://registry.npmjs.org/@tanstack/react-query)) | MIT | — | — | — | OK | 2/3 |
| i18next / react-i18next | i18n | **Needs Node >=22** | 27.2.10 (2026-11-27) / 18.0.3 (2026-11-19) ([npm](https://registry.npmjs.org/i18next)) | MIT | — | node >=22 | — | OK | 3 |
| lucide-react | Icons | react 16–19 | 1.87.0, 2026-12-03 ([npm](https://registry.npmjs.org/lucide-react)) | ISC | — | — | — | OK | 3 |
| rrule (JS) | Recurrence display | Peer of @fullcalendar/rrule | 2.8.1, **2023-11-10**, 228 open issues ([npm](https://registry.npmjs.org/rrule)) | BSD-3-Clause | Stale | — | tslib | OK | 4 (display only) |

**Which FullCalendar packages are free and which are premium** (from the npm license fields and
https://fullcalendar.io/license):

| Package | License | Use |
|---|---|---|
| `@fullcalendar/react` 7.x, `@fullcalendar/core` 7.x, `@fullcalendar/rrule` 7.x, `fullcalendar` 7.x, `@full-ui/headless-calendar` 7.x | MIT | Allowed |
| `@fullcalendar/daygrid`, `timegrid`, `interaction`, `list` | MIT, but **v6 only** (6.1.22). There is no stable v7 release of these standalone packages (v7 stopped at 7.0.0-rc.0) | Only if we stay on v6 |
| `@fullcalendar/react-scheduler`, `fullcalendar-scheduler` (v7); `resource*`, `timeline`, `scrollgrid`, `adaptive`, `premium-common` (v6) | "SEE LICENSE IN LICENSE.md": commercial, or **AGPLv3** (replaced GPLv3 in v7), or CC BY-NC-ND | **Do not use** |

### 1.2 Backend (Python)

| Package | Purpose | Compatibility | Maintenance | License | Security concerns | Install req. | Runtime deps | Commercial | Phase |
|---|---|---|---|---|---|---|---|---|---|
| fastapi | API | Needs Python >=3.11 | 0.165.0, 2026-11-18 ([PyPI](https://pypi.org/pypi/fastapi/json), re-checked) | MIT | **Hard-depends on `opentelemetry-api`** (a no-op without the SDK). The `[standard]`/`[all]` extras add an OTLP exporter and fastapi-cloud-cli, so install plain `fastapi` | py>=3.11 | starlette>=1.6 (1.10.0, BSD-3, "Alpha" classifier), pydantic | OK | 2 |
| uvicorn | ASGI server | — | 0.55.0, 2026-11-28 ([PyPI](https://pypi.org/pypi/uvicorn/json)) | BSD-3-Clause | Bind to 127.0.0.1 only | py>=3.11 | click, h11 | OK | 2 |
| pydantic | Validation | — | 2.14.4, 2026-11-19 ([PyPI](https://pypi.org/pypi/pydantic/json)) | MIT | — | py>=3.10 | pydantic-core 2.50.5 | OK | 2 |
| sqlalchemy | ORM | — | 2.1.9, 2026-11-16 ([PyPI](https://pypi.org/pypi/sqlalchemy/json)) | MIT | — | py>=3.11 | typing-extensions | OK | 2 |
| alembic | Migrations | — | 1.20.1, 2026-10-22 ([PyPI](https://pypi.org/pypi/alembic/json)) | MIT | — | py>=3.10 | Mako | OK | 2 |
| sqlite-vec | Vector search | Windows `py3-none-win_amd64` wheel exists. On this machine the bundled SQLite is **3.40.1**, below the recommended **3.41** ([docs](https://alexgarcia.xyz/sqlite-vec/python.html)) | **Pre-1.0**: 0.1.9, 2026-03-31; 0.1.10-alpha.4 on 2026-05-18 was the last activity; 254 open issues ([PyPI](https://pypi.org/pypi/sqlite-vec/json), re-checked; [repo](https://api.github.com/repos/asg017/sqlite-vec)) | PyPI lists "MIT, Apache-2.0" with no SPDX expression; GitHub detects Apache-2.0. Confirm at install | Loads native code | none declared | — | OK | 9 |
| apsw (fallback) | SQLite wrapper | — | 3.54.1.0, 2026-10-19 ([PyPI](https://pypi.org/pypi/apsw/json)) | "any-OSI" (**needs review**) | — | py>=3.11 | — | Review | 9 (fallback only) |
| pypdf | PDF text | — | 7.2.0, 2026-11-26 ([PyPI](https://pypi.org/pypi/pypdf/json)) | BSD-3-Clause | Parses untrusted input | py>=3.10 | — | OK | 6 |
| python-docx | DOCX | — | 1.2.0, 2025-06-16 ([PyPI](https://pypi.org/pypi/python-docx/json)) | MIT | Uses lxml (see risks) | py>=3.9 | lxml | OK | 6 |
| openpyxl | XLSX | — | 3.1.5, **2024-06-28** ([PyPI](https://pypi.org/pypi/openpyxl/json)) | MIT | Slow-moving | py>=3.8 | et-xmlfile | OK | 6 |
| python-pptx | PPTX | — | 1.0.2, **2024-08-07** ([PyPI](https://pypi.org/pypi/python-pptx/json)) | MIT | Slow-moving | py>=3.8 | Pillow, XlsxWriter, lxml | OK | 6 |
| lxml (transitive) | XML | — | 6.2.1 ([PyPI](https://pypi.org/pypi/lxml/json)) | BSD-3-Clause (unverified) | **XXE advisory below 6.1.0** (GHSA-vfmq-68hx-4jfw / PYSEC-2026-87, via [OSV](https://api.osv.dev/v1/query)) | — | — | OK | 6 |
| keyring | OS credentials | Windows backend | 25.7.0, 2025-11-16 ([PyPI](https://pypi.org/pypi/keyring/json)) | MIT | — | py>=3.9 | pywin32-ctypes | OK | 7/12 |
| ortools | Scheduling optimization (later) | cp310–cp314 win_amd64 wheels, about 24 MB | 9.15.6755, 2026-01-12 ([PyPI](https://pypi.org/pypi/ortools/json); [GitHub](https://api.github.com/repos/google/or-tools/releases/latest)) | Apache-2.0 | — | py>=3.9 | — | OK | 5 (later) |

### 1.3 Testing, quality and toolchain

| Item | Purpose | Compatibility | Maintenance | License | Security concerns | Install req. | Runtime deps | Commercial | Phase |
|---|---|---|---|---|---|---|---|---|---|
| vitest | Unit tests | **node ^22.12, ^24 or >=26**; vite 6–8 | 5.1.2, 2026-11-25 ([npm](https://registry.npmjs.org/vitest)) | MIT | — | Node 22.12+ | — | Dev | 1 |
| @testing-library/react | Component tests | Needs @testing-library/dom ^10 | 16.3.3, 2026-08-27 ([npm](https://registry.npmjs.org/@testing-library/react)) | MIT | — | node >=18 | — | Dev | 3 |
| @playwright/test / playwright | E2E, visual and RTL tests | Windows 11+ ([docs](https://playwright.dev/docs/intro)) | 1.65.2, 2026-12-01 ([npm](https://registry.npmjs.org/@playwright/test)); [repo](https://github.com/microsoft/playwright) very active | Apache-2.0 | **Browser binaries are a separate network download** (needs approval) | node >=20 (docs: 22/24/26) | browsers | Dev | 3 |
| axe-core / @axe-core/playwright | Accessibility tests | — | 4.14.1 (2026-11-16 / 2026-11-24) ([npm](https://registry.npmjs.org/@axe-core/playwright)) | MPL-2.0 | — | node >=22.12 | — | Dev only | 3 |
| ruff | Python lint and format | — | 0.17.6, 2026-11-19 ([PyPI](https://pypi.org/pypi/ruff/json)) | MIT | — | — | — | Dev | 1 |
| pytest | Python tests | — | 9.2.0, 2026-10-27 ([PyPI](https://pypi.org/pypi/pytest/json)) | MIT | — | py>=3.10 | — | Dev | 1 |
| hypothesis | Property tests | — | 6.170.27, 2026-11-30 ([PyPI](https://pypi.org/pypi/hypothesis/json)) | MPL-2.0 | — | py>=3.11 | sortedcontainers | Dev only | 2/5 |
| Node.js | JS runtime | 26.x is **Active LTS** (since 2026-10-28, EOL 2029-04-30); 24.x is Maintenance LTS (EOL 2028-04-30); 22.x EOL 2027-04-30; 20.x is EOL | 26.14.0 / 24.23.0 ([index.json](https://nodejs.org/dist/index.json), [endoflife.date](https://endoflife.date/api/nodejs.json)) | MIT | — | winget | — | OK | 1 |
| pnpm | Package manager | node >=18 | 12.25.1, 2026-11-29 ([npm](https://registry.npmjs.org/pnpm)) | MIT | — | — | — | OK | 1 |
| uv | Python env and lockfile | — | 0.13.12, 2026-12-01 ([PyPI](https://pypi.org/pypi/uv/json)) | MIT OR Apache-2.0 | — | — | — | OK | 1 |
| Python | Backend runtime | The installed **3.11.3** bundles SQLite 3.40.1. 3.11 security support ends 2027-10-31 ([endoflife.date](https://endoflife.date/api/python.json)) | 3.11.18 latest 3.11; 3.12 EOL 2028-10; 3.13 EOL 2029-10 | PSF | Old patch level | — | — | OK | 1 (decision) |

### 1.4 AI runtimes

| Item | Purpose | Compatibility | Maintenance | License | Security concerns | Install req. | Runtime deps | Commercial | Phase |
|---|---|---|---|---|---|---|---|---|---|
| Ollama | Local LLM runtime | RTX 3060 (CC 8.6) listed as supported. NVIDIA driver 551.61+ is required and 610.91 is installed ([gpu.mdx](https://raw.githubusercontent.com/ollama/ollama/main/docs/gpu.mdx)) | v0.40.19, 2026-11-26, the installed version ([GitHub](https://api.github.com/repos/ollama/ollama/releases/latest), re-checked) | MIT ([LICENSE](https://raw.githubusercontent.com/ollama/ollama/main/LICENSE)) | No auth on the local API. CVEs below | Win10 22H2+, 4 GB for binaries ([windows.mdx](https://raw.githubusercontent.com/ollama/ollama/main/docs/windows.mdx)) | — | OK | Installed; 7 |
| whisper.cpp | Speech-to-text | Prebuilt Windows CPU (9.2 MB) and CUDA 12.4 (735.6 MB) zips are attached to tag b5907, not to v1.9.6 | v1.9.6, 2026-11-23 ([GitHub](https://api.github.com/repos/ggml-org/whisper.cpp/releases)) | MIT ([README](https://raw.githubusercontent.com/ggml-org/whisper.cpp/master/README.md)) | Prebuilt binary trust; prefer checksums | CPU zip or CUDA zip | CUDA runtime (bundled in zip) | OK | 10 |
| Google OR-Tools | See 1.2 | — | — | — | — | — | — | — | later |

**Ollama security notes**
- Ollama binds to 127.0.0.1:11434 by default. `OLLAMA_HOST` changes this; never set it to 0.0.0.0 ([faq.mdx](https://raw.githubusercontent.com/ollama/ollama/main/docs/faq.mdx)).
- If `OLLAMA_ORIGINS` is unset, the [source](https://raw.githubusercontent.com/ollama/ollama/main/envconfig/config.go) already allows `localhost`, `127.0.0.1` and `0.0.0.0` on any port, plus `app://`, `file://`, `tauri://` and `vscode-*` origins. That means a Vite app on `http://127.0.0.1:5173` works without config.
- Recommended design: only the FastAPI backend talks to Ollama, never the browser. Allowlist the endpoints it may call to `/api/chat`, `/api/embed`, `/api/tags` and `/api/show`. Never forward `/api/create`, `/api/push` or `/api/copy`, never pass user input to them, and never load user-supplied GGUF files. Model pulls use fixed, allowlisted names only.

| CVE | Issue | Status for 0.40.19 | Source |
|---|---|---|---|
| CVE-2026-7482 (9.1) | Out-of-bounds read via a crafted GGUF to `/api/create`, with exfiltration through `/api/push` | Fixed in 0.17.1 | https://advisories.gitlab.com/golang/github.com/ollama/ollama/CVE-2026-7482/ |
| CVE-2026-5757 | Heap out-of-bounds read/write in quantization | **No patch listed; unverified** | https://kb.cert.org/vuls/id/518910 |
| CVE-2026-7020 (5.6) | Path traversal in `digestToPath` | Affects ≤0.20.2, no fix listed; **unverified** for 0.40.19 | https://advisories.gitlab.com/golang/github.com/ollama/ollama/CVE-2026-7020/ |
| CVE-2026-103663 | Path traversal in pull | Fixed-in version disputed between trackers; **unverified** | https://access.redhat.com/security/cve/CVE-2026-103663 |
| CVE-2024-37032/39720/39722/45436/12055 | Older issues | Fixed long before 0.40.19 (from search summaries, not NVD) | — |

**Moving model storage to D:** ([windows.mdx](https://raw.githubusercontent.com/ollama/ollama/main/docs/windows.mdx))
1. Quit Ollama from the tray.
2. Settings → "Edit environment variables for your account" → set the user variable
   `OLLAMA_MODELS=D:\ollama\models`.
3. Relaunch Ollama.

The docs do **not** cover migrating existing blobs, so that step is unverified. The safe route is
to re-pull the 3.3 GB model after approval. Moving the whole `models` folder (manifests and blobs
together) is common practice but not documented.

### 1.5 Platforms (future)

| Item | Purpose | Compatibility | Maintenance | License | Security concerns | Install req. | Runtime deps | Commercial / signing | Phase |
|---|---|---|---|---|---|---|---|---|---|
| Tauri 2 | Windows desktop shell; FastAPI runs as an `externalBin` sidecar ([docs](https://v2.tauri.app/develop/sidecar/)) | Good fit. Sidecar binary named `<name>-x86_64-pc-windows-msvc.exe` | `tauri` 2.13.0, 2026-11-28 ([crates.io](https://crates.io/api/v1/crates/tauri)); `@tauri-apps/cli` and `@tauri-apps/api` 2.13.0 (npm publish date unverified). 3.0.0-alpha exists, so stay on 2.x | Apache-2.0 OR MIT | Scope `shell:allow-spawn` to the sidecar with fixed args. Add our backend port to CSP `connect-src` ([CSP](https://v2.tauri.app/security/csp/)). Port and auth token are our job | Rust MSVC toolchain (MSRV 1.92), MS C++ Build Tools, Node LTS. WebView2 is preinstalled on Win11 ([prereqs](https://v2.tauri.app/start/prerequisites/)) | WebView2 | OV certificate or Azure Artifact Signing (eligibility and prices unverified). EV no longer gives instant SmartScreen reputation. Updater signing key is mandatory; losing it breaks updates ([sign](https://v2.tauri.app/distribute/sign/windows/), [updater](https://v2.tauri.app/plugin/updater/)) | 15 |
| PyInstaller (sidecar bundling) | Freeze the backend | — | unverified | GPL-2.0 with bootloader exception (**unverified**) | Often flagged by antivirus | — | — | Review | 15 |
| Capacitor | Android shell | No sidecar concept: a Python backend cannot run as a sidecar on Android | 9.0.0, 2026-11-30 ([GitHub](https://api.github.com/repos/ionic-team/capacitor/releases)); `@capacitor/android` 9.0.0 | MIT ([LICENSE](https://raw.githubusercontent.com/ionic-team/capacitor/main/LICENSE)) | A local HTTP server on Android is reachable by other apps. Notification access is sensitive and a Play policy risk | Android Studio 2026.1.4+ (bundles a JDK), **Node 24+**, SDK API 26+ ([setup](https://capacitorjs.com/docs/getting-started/environment-setup)) | Android WebView | Signed AAB with Play App Signing (unverified) | 16 |
| Chaquopy | Embed CPython on Android | FastAPI/pydantic wheel availability unverified | 17.0.0 runtime | MIT (POM), free since 12.0.1 ([license](https://chaquo.com/chaquopy/license/)) | — | — | — | OK | 16 (ADR) |
| LiteRT-LM | On-device LLM (Android; JVM/CLI on Windows) | Kotlin API stable (`litertlm-android`, `litertlm-jvm`); `.litertlm` model format. Whether Qwen3-VL is available in that format is unverified ([Android docs](https://developers.google.com/edge/litert-lm/android)) | v0.20.0, 2026-11-23. Pre-1.0 with breaking changes; pin it ([GitHub](https://api.github.com/repos/google-ai-edge/LiteRT-LM/releases)) | Apache-2.0 | — | Minimum SDK and RAM unverified | Optional OpenCL libs for GPU | Model licenses (Gemma terms) | 16 |

---

## 2. Claude Code plugins and skills (development only; never available to production ASTA)

The security-reviewer read the actual files: plugin.json, SKILL.md, hooks.json, scripts and
.mcp.json. Sources: https://github.com/anthropics/claude-plugins-official (HEAD e599fbc,
2026-12-02), https://github.com/anthropics/skills and
https://github.com/microsoft/playwright-mcp.

| Item | What it runs | License | Last change | Duplicates | Verdict |
|---|---|---|---|---|---|
| frontend-design v1.1.1 (plugin; the copy in anthropics/skills is identical) | A SKILL.md only. It triggers automatically on any UI work and pushes "aesthetic risk" and non-default palettes and typefaces ([SKILL.md](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/frontend-design/skills/frontend-design/SKILL.md)) | Apache-2.0 | 2026-10-26 | **Conflicts** with `time-manger-design` | **Do not install** (HIGH) |
| playwright (marketplace plugin) | `npx @playwright/mcp@latest`, **unpinned, with no safety flags** ([.mcp.json](https://github.com/anthropics/claude-plugins-official/blob/main/external_plugins/playwright/.mcp.json)) | Apache-2.0 | 2025-12-02 | Same server as below, configured worse | **Do not install** |
| @playwright/mcp 0.0.86 (MCP server) | Drives Chromium. Includes `browser_run_code_unsafe` (described as RCE-equivalent, on by default), `browser_evaluate`, `browser_file_upload`. WebMCP is on by default. The browser profile is persistent by default. The README says it is "not a security boundary" ([README](https://github.com/microsoft/playwright-mcp/blob/main/README.md)) | Apache-2.0 ([npm](https://registry.npmjs.org/@playwright/mcp/latest), re-checked) | 2026-11-18 | Partly overlaps the desktop browser pane | **Optional**: pinned and hardened, after Node is installed |
| webapp-testing (anthropics/skills) | `with_server.py` runs `Popen(shell=True)` with pipes it never reads, and the skill tells the agent not to read its source ([SKILL.md](https://github.com/anthropics/skills/blob/main/skills/webapp-testing/SKILL.md)) | Apache-2.0 | 2026-04-20 | Overlaps `@playwright/test` and the MCP. Its `example-skills` bundle also pulls in frontend-design | **Do not install** |
| code-review v1.0.1 (plugin) | PR-based review; can post with `gh pr comment` | Apache-2.0 | 2026-10-26 | **Duplicates** the bundled `/code-review`. Also needs git and PRs, which do not exist yet | Skip |
| pr-review-toolkit v1.0.1 | 6 agents with no `tools:` limit (they inherit Edit, Write and Bash); `code-simplifier` edits code proactively | Apache-2.0 | 2026-10-26 | Overlaps `/code-review`, `review-feature`, `qa-reviewer` and `security-reviewer` | Skip |
| security-guidance v2.0.21 | Hooks on SessionStart (**runs an unpinned `pip install claude-agent-sdk`**), UserPromptSubmit, every Edit/Write, git commit/push, and Stop (sends the diff for LLM review) ([hooks.json](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/security-guidance/hooks/hooks.json)) | Apache-2.0 | 2026-11-23 | Partly duplicates `/security-review`. Its value is continuous checking | **Defer** until git exists, then decide |
| claude-security v0.13.1 | About 20 agents, a PreToolUse hook on every Bash call, and a live_view module that is on by default and reads prompts and settings | **Proprietary** ([LICENSE](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/claude-security/LICENSE)) | 2026-11-25 | Duplicates `/security-review` and `security-reviewer` | **Do not install** |

**Minimal recommended set**
- Keep what we already have: the bundled `/code-review` and `/security-review` (their presence in
  2.1.181 is taken from the brief and was not independently checked), the desktop browser pane,
  `time-manger-design`, and the project agents and skills.
- Add `@playwright/test` (a pinned devDependency) in Phase 3 for repeatable a11y, visual and RTL
  tests.
- Optional: add the Playwright MCP, pinned and hardened. **Run only after owner approval and after
  Node is installed.**

```powershell
claude mcp add --scope local playwright -- npx -y @playwright/mcp@0.0.86 --isolated --headless --no-webmcp --browser chromium --allowed-origins "http://localhost:5173;http://127.0.0.1:5173;http://127.0.0.1:8000" --output-dir ".playwright-mcp" --timeout-navigation 30000
```

Notes on this command:
- Windows may need a `cmd /c npx ...` wrapper. This is **unverified**.
- The reviewer suggests that the owner, and only the owner, also deny
  `mcp__playwright__browser_run_code_unsafe`, `browser_file_upload` and `browser_install`, put
  `browser_evaluate` under ask in `.claude/settings.json`, and gitignore the output folder. ASTA
  Studio has **not** changed any settings.
- Never use `--secrets`, `--extension`, `--cdp-endpoint`, `--allow-unrestricted-file-access` or
  `--host 0.0.0.0`.

If security-guidance is adopted later:

```
/plugin install security-guidance@claude-plugins-official
```

Install it at user scope, after pre-installing a pinned `claude-agent-sdk`.

---

## 3. Model recommendations for this machine (RTX 3060 6 GB / 16 GB RAM) — UNBENCHMARKED

Download sizes are for the default q4_K_M-class tags from the library pages at
https://ollama.com/library/qwen3.5/tags, https://ollama.com/library/qwen3/tags,
https://ollama.com/library/qwen3-vl/tags, https://ollama.com/library/gemma4/tags,
https://ollama.com/library/bge-m3 and https://ollama.com/library/qwen3-embedding/tags. The VRAM
figures are arithmetic from the models' config.json files, not measurements.

| Role | Standard (this machine) | Lite | License (source) | Notes |
|---|---|---|---|---|
| Chat + tools + JSON (+ vision) | `qwen3.5:4b-q4_K_M` (3.3 GB). Its small KV cache (about 0.3 GB at 8k) leaves headroom | `qwen3.5:2b-q4_K_M` (1.9 GB) | Apache-2.0 ([HF](https://huggingface.co/Qwen/Qwen3.5-4B)) | Hebrew and Arabic are not named on the card (unverified) |
| Text-only extraction (comparison) | `qwen3:4b-instruct-2507-q4_K_M` (2.5 GB) | — | Apache-2.0 ([HF](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507)) | The Qwen3 blog lists Hebrew and Arabic ([blog](https://qwenlm.github.io/blog/qwen3/)) |
| Vision | `qwen3-vl:4b-instruct` (3.3 GB, **already installed**, about 4.5 GB VRAM at 8k) | `qwen3-vl:2b-instruct` (1.9 GB) | Apache-2.0 ([HF](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct)) | Can serve as Lite/Standard chat today with no download |
| Embeddings (EN/HE/AR) | `bge-m3` (1.2 GB, 8K ctx) | `qwen3-embedding:0.6b` (639 MB) | MIT ([HF](https://huggingface.co/BAAI/bge-m3)) / Apache-2.0 ([HF](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B)) | Hebrew and Arabic are not named on either card. Compare on a synthetic retrieval set |
| STT | whisper.cpp CUDA 12.4 build + `ggml-large-v3-turbo-q5_0.bin` (574 MB); also test `ivrit-ai/whisper-large-v3-turbo-ggml` for Hebrew | CPU build + `ggml-small-q5_1` (190 MB) or `base-q5_1` (59.7 MB) | Whisper weights MIT ([HF](https://huggingface.co/openai/whisper-large-v3-turbo)); ivrit.ai models Apache-2.0, datasets under "ivrit.ai License v2" (terms not read) ([HF](https://huggingface.co/ivrit-ai)) | File sizes from https://huggingface.co/ggerganov/whisper.cpp/tree/main |

**Not recommended as defaults**
- 8–9B models exceed 6 GB of VRAM once the KV cache is included: `qwen3:8b` (5.2 GB weights,
  about 6.4 GB total), `qwen3.5:9b` (6.6 GB), `qwen3-vl:8b` (6.2 GB) and `gemma4:e4b` (6.6 GB).
  They could be an optional "quality" mode.
- Models under custom licenses: Gemma 3 and EmbeddingGemma (Gemma Terms) and Llama 3.1 (Llama
  community license).
- Gemma 4's card says Apache-2.0, but the official license URL redirected off-site and was not
  read, so its license is **unverified**.

**Memory budget:** a 4B LLM, bge-m3 and whisper turbo cannot all stay resident in 6 GB together.
Load them in turn using `keep_alive`, or run whisper on the CPU. Set `num_ctx` explicitly.

---

## 4. Proposed pinned versions (to confirm at install; nothing installed)

**Toolchain (owner approval needed):** Node.js 24.23.0 LTS or 26.14.0 LTS (26 is Active LTS;
Capacitor 9 needs 24+), pnpm 12.25.1, uv 0.13.12, Python 3.12 or 3.13 managed by uv (decision;
the bundled SQLite must be >=3.41).

| Prod (runtime) | Version | Dev (tooling/tests) | Version |
|---|---|---|---|
| react, react-dom | 19.3.1 | vite | 8.4.1 |
| @fullcalendar/react (+ core, rrule) | 7.1.5 | @vitejs/plugin-react | 6.3.1 |
| temporal-polyfill | 1.0.9 | tailwindcss, @tailwindcss/vite | 4.3.5 |
| radix-ui | 1.8.1 | typescript | **6.0.3** (not 7.x) |
| tw-animate-css | 1.4.0 | typescript-eslint | 8.74.0 |
| @tanstack/react-query | 5.108.4 | shadcn (CLI) | 4.24.0 |
| i18next / react-i18next | 27.2.10 / 18.0.3 | vitest | 5.1.2 |
| lucide-react | 1.87.0 | @testing-library/react / dom | 16.3.3 / 10.4.2 |
| rrule (JS, display only) | 2.8.1 | @playwright/test | 1.65.2 |
| fastapi (no extras) | 0.165.0 | @axe-core/playwright / axe-core | 4.14.1 |
| uvicorn | 0.55.0 | ruff | 0.17.6 |
| pydantic | 2.14.4 | pytest | 9.2.0 |
| sqlalchemy | 2.1.9 | hypothesis | 6.170.27 |
| alembic | 1.20.1 | @playwright/mcp (optional, Claude Code only) | 0.0.86 |
| sqlite-vec (Phase 9) | 0.1.9 | | |
| pypdf | 7.2.0 | | |
| python-docx / openpyxl / python-pptx | 1.2.0 / 3.1.5 / 1.0.2 | | |
| lxml (constraint) | >=6.1 (6.2.1) | | |
| keyring | 25.7.0 | | |
| ortools (later) | 9.15.6755 | | |
| Ollama (external, installed) | 0.40.19 | | |
| whisper.cpp (external, Phase 10) | 1.9.6 / binaries b5907 | | |
| Tauri (Phase 15) | 2.13.0 | | |
| Capacitor (Phase 16) | 9.0.0 | | |
| LiteRT-LM (Phase 16) | 0.20.0 | | |

---

## 5. Open risks and decisions

1. **FullCalendar v6 or v7.** Needs an ADR. `docs/DEPENDENCIES.md` still describes the v6 package
   layout. v7 RTL support is unverified.
2. **TypeScript 7 and typescript-eslint.** Pin TS 6.0.x until typescript-eslint supports 7 (ADR).
3. **Python runtime.** The installed 3.11.3 bundles SQLite 3.40.1, below the 3.41 that sqlite-vec
   recommends. Propose a uv-managed 3.12/3.13 (ADR). The SQLite versions in those builds are
   unverified.
4. **sqlite-vec maintenance.** It is pre-1.0 and has had no activity since 2026-05. Keep it behind
   a vector-index interface with a fallback, and re-check before Phase 9.
5. **Untrusted documents.** Constrain lxml to >=6.1 (XXE advisory) and turn off entity resolution
   in the parsers.
6. **FastAPI telemetry dependency.** Install plain `fastapi`, not `[standard]`, and add a test that
   no telemetry exporter is configured.
7. **Ollama CVEs.** CVE-2026-5757, CVE-2026-7020 and CVE-2026-103663 have unclear fix status for
   0.40.19. Mitigations: loopback only, an endpoint allowlist, allowlisted model names only, and no
   user-supplied GGUF files.
8. **Stale libraries.** rrule JS (2023), openpyxl (2024) and python-pptx (2024). Make
   python-dateutil on the backend the source of truth for recurrence.
9. **Node version floors.** Vitest, i18next and axe need Node 22.12+; Capacitor needs 24+.
10. **Claude Code tooling.**
    - frontend-design conflicts with the design system.
    - Playwright MCP has unsafe defaults and is not a security boundary.
    - security-guidance runs an unpinned pip install from a hook.
11. **Platforms.**
    - LiteRT-LM is pre-1.0.
    - An ADR is needed for the Android backend strategy (Chaquopy or a Kotlin port).
    - Windows signing approach and cost are unverified.
    - The Tauri updater key must be kept safe.
    - PyInstaller binaries are often flagged by antivirus.

### Unverified items (collected)

**Frontend and toolchain**
- FullCalendar v7 subpath imports and RTL support.
- SQLite version bundled with Python 3.12 and 3.13.
- Whether shadcn 4.x defaults to Radix or Base UI.
- Tailwind v4 minimum versions for WebView2 and Android WebView.
- Release dates for pnpm and uv beyond the GitHub "latest" timestamp.
- lxml license.

**AI runtimes and models**
- How to migrate existing Ollama blobs to D:.
- Fix status of CVE-2026-5757, CVE-2026-7020 and CVE-2026-103663 for 0.40.19; older CVEs were not
  checked against NVD.
- Gemma 4 license.
- Hebrew and Arabic quality of qwen3.5, bge-m3, nomic-v2 and phi4-mini.
- Licenses of qwen3-vl:8b, qwen3.5:9b, qwen3-embedding:4b, phi4-mini and llama3.1, which were
  inferred from sibling cards or not shown.
- Per-tag tools capability on Ollama.
- ivrit.ai file sizes, WER and dataset terms.
- Actual default `num_ctx`.
- All VRAM figures (arithmetic only).

**Platforms**
- Publish date of `@tauri-apps/cli` 2.13.0.
- Prices and eligibility for signing certificates and Azure Artifact Signing.
- Kotlin examples for Capacitor plugins.
- Share-intent and notification-listener details.
- Play App Signing details.
- Chaquopy compatibility with FastAPI and pydantic.
- LiteRT-LM minimum SDK and RAM, and whether Qwen models exist as `.litertlm`.
- PyInstaller license.

**Claude Code tooling**
- Whether native Windows needs a `cmd /c` wrapper for `npx`.
- Pinning the plugin marketplace to a ref.
- Playwright MCP telemetry and the default output directory.
- Whether `ENABLE_COMMIT_REVIEW=0` skips the SDK bootstrap.
- Presence of the bundled `/code-review` and `/security-review` in 2.1.181.
