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
| uv | **Not installed** | Python env and lockfile | Install in Phase 1 (approval needed) |
| Node.js | **Not installed** | Frontend tooling | Install current LTS in Phase 1 (approval needed) |
| pnpm | **Not installed** | Monorepo package manager | Install in Phase 1 (approval needed) |
| Ollama | 0.40.19 installed | Local AI | None |
| Local models | `qwen3-vl:4b-instruct` | AI tests | Others only after benchmark plan approval |
| Rust / Cargo | Not installed | Tauri (future) | Phase 15 |
| Java / Android SDK | Not installed | Android (future) | Phase 16 |
| Docker | Not installed | Not required | — |
| Claude Code | 2.1.181 | ASTA Studio | — |

## 2. Planned dependencies

Legend: ✅ permissive, compatible with commercial closed-source distribution · ⚠️ needs review · ❌ avoid.

### Frontend

| Package | Purpose | License | Commercial | Verified |
|---|---|---|---|---|
| React, React DOM | UI | MIT | ✅ | No |
| TypeScript | Language | Apache-2.0 | ✅ | No |
| Vite | Build/dev server | MIT | ✅ | No |
| Tailwind CSS v4 | Styling | MIT | ✅ | No |
| shadcn/ui (copied components) + Radix UI primitives | Components | MIT | ✅ | No |
| FullCalendar **Standard** (core, daygrid, timegrid, interaction, list, rrule) | Calendar | MIT | ✅ | No |
| FullCalendar **Premium** (timeline, resource views) | — | Commercial license | ❌ Not used | — |
| lucide-react | Icons | ISC | ✅ | No |
| rrule (JS) | Recurrence | BSD-3-Clause | ✅ | No |
| TanStack Query | Server state | MIT | ✅ | No |
| i18next + react-i18next | i18n | MIT | ✅ | No |
| Inter, Noto Sans Hebrew, Noto Sans Arabic | Fonts (self-hosted) | SIL OFL 1.1 | ✅ | No |

### Backend

| Package | Purpose | License | Commercial | Verified |
|---|---|---|---|---|
| FastAPI | API | MIT | ✅ | No |
| Uvicorn | ASGI server | BSD-3-Clause | ✅ | No |
| Pydantic v2 | Validation | MIT | ✅ | No |
| SQLAlchemy 2 | ORM | MIT | ✅ | No |
| Alembic | Migrations | MIT | ✅ | No |
| SQLite (stdlib sqlite3) + FTS5 | Database | Public domain | ✅ | No |
| sqlite-vec | Vector search | MIT / Apache-2.0 | ✅ | No |
| python-dateutil | RRULE, dates | Apache-2.0 / BSD | ✅ | No |
| keyring | OS credential storage | MIT | ✅ | No |
| platformdirs | Data directories | MIT | ✅ | No |
| httpx | HTTP client | BSD-3-Clause | ✅ | No |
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
| Vitest | MIT | ✅ | No |
| Testing Library | MIT | ✅ | No |
| Playwright | Apache-2.0 | ✅ | No |
| axe-core / @axe-core/playwright | MPL-2.0 (dev only) | ✅ dev use | No |
| Pytest | MIT | ✅ | No |
| Hypothesis | MPL-2.0 (dev only) | ✅ dev use | No |
| Ruff | MIT | ✅ | No |
| ESLint, Prettier | MIT | ✅ | No |
| mypy / pyright | MIT | ✅ | No |

### Future platforms

| Component | License | Commercial | Verified |
|---|---|---|---|
| Tauri 2 | MIT / Apache-2.0 | ✅ | No |
| Capacitor | MIT | ✅ | No |
| Kotlin | Apache-2.0 | ✅ | No |
| LiteRT-LM | Apache-2.0 | ✅ | No |
| PyInstaller (sidecar bundling) | GPL-2.0 with bootloader exception | ⚠️ review (generally allowed for bundling) | No |

## 3. Compatibility notes

- Python 3.11 is supported by FastAPI, Pydantic v2 and SQLAlchemy 2; 3.12+ is recommended for speed.
- Tailwind v4 uses CSS-first configuration; shadcn/ui supports Tailwind v4.
- FullCalendar v6 supports React through `@fullcalendar/react` and RTL via `direction: 'rtl'`.
- sqlite-vec loads as a SQLite extension; Python's bundled SQLite must allow extension loading
  (check on Windows; fallback: `apsw` or a pure-Python vector index).

## 4. Process for adding a dependency

1. Check the license (allowed: MIT, BSD, Apache-2.0, ISC, MPL-2.0 for dev tools, OFL for fonts).
2. Check maintenance, size and security advisories.
3. Record it here with "Verified: yes" and the date.
4. Get owner approval for new runtime dependencies.
