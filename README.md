# Time Manger

**Time Manger** (intentional spelling) is a local-first, AI-powered personal productivity platform.
It brings your calendar, tasks, notes, documents and information sources into one place and helps
you organize your time with **ASTA**, a private, on-device personal assistant.

> **Status: early development.** Phase 1 (website with demo data) is built; Phase 2 (local backend and
> real tasks, calendar and notes) is in progress. Not yet released.
> See [docs/PROGRESS.md](docs/PROGRESS.md) for the verified state of the project.

## What it will do

- **Calendar**: hourly, daily, weekly and monthly views; 15/30/60-minute blocks; drag-and-drop;
  recurring items; reminders; conflict detection.
- **Tasks and assignments**: priorities, categories, deadlines, estimated duration, several work
  sessions per assignment, and the states *pending, in progress, completed, missed, canceled*.
- **Intelligent scheduling**: finds free time and suggests plans. A deterministic engine enforces
  the rules; AI interprets your requests and explains the plan.
- **ASTA assistant**: text and push-to-talk voice in English, Hebrew and Arabic; reads documents;
  extracts tasks; manages your calendar and notes with your confirmation; remembers preferences.
- **AI Inbox**: everything ASTA extracts waits for you to approve, edit or reject it.
- **Universal input**: manual entry, pasted text, files (PDF, Word, Excel, PowerPoint, Markdown,
  images, audio), URLs, iCalendar feeds, and connectors such as Moodle, Google, Microsoft, Notion
  and Telegram, plus import paths for sources without an open API (for example WhatsApp exports).
- **Notes, documents, personal memory and productivity analytics.**

## Principles

- **Local-first**: your data stays on your device by default.
- **No mandatory cloud AI cost**: AI runs locally through Ollama (or another local runtime).
- **Works without AI**: every core feature is usable with AI turned off.
- **You stay in control**: important changes require confirmation; memories can be viewed,
  edited, exported and deleted.

## Platforms (in order)

1. Responsive website running locally on your computer.
2. Installable Windows desktop app.
3. Android app.
4. Secure sync between your devices.

## Open the Windows desktop app (development build)

The latest build is not installed; it runs from the build folder. Open it by double-clicking

```
D:\Time Manger\apps\desktop\src-tauri\target\release\time-manger-desktop.exe
```

or from PowerShell:

```powershell
& "D:\Time Manger\apps\desktop\src-tauri\target\release\time-manger-desktop.exe"
```

Close the app before rebuilding it (Windows cannot replace a running exe). To rebuild after
changes, from `apps/desktop`: `pnpm build:web`, then `pnpm build:sidecar` (only when the backend
changed), then `pnpm tauri build --no-bundle`. Your data stays in `%LOCALAPPDATA%\TimeManger`.

## Documentation

| Document | Purpose |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Rules for Claude Code (ASTA Studio) when developing this project |
| [CHANGELOG.md](CHANGELOG.md) | Release history |
| [docs/PRD.md](docs/PRD.md) | Product requirements |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Design tokens, colors, accessibility, RTL |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Development phases |
| [docs/AI_MODELS.md](docs/AI_MODELS.md) | Local AI strategy and model benchmarks |
| [docs/SECURITY.md](docs/SECURITY.md) | Security and privacy |
| [docs/TEST_PLAN.md](docs/TEST_PLAN.md) | Testing strategy |
| [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) | Information sources and adapters |
| [docs/DEVELOPMENT_AGENTS.md](docs/DEVELOPMENT_AGENTS.md) | ASTA Studio developer agents |
| [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md) | Planned dependencies and licenses |
| [docs/PROGRESS.md](docs/PROGRESS.md) | Verified progress |
| [docs/adr/](docs/adr/) | Architecture decision records |

## Getting started

Development build for Windows (local web). Requirements: Node.js 26 LTS with pnpm 12, and
[uv](https://docs.astral.sh/uv/) (it provides Python 3.13 for the backend).

```powershell
pnpm install
uv sync --directory backend
```

Start the backend (binds to 127.0.0.1:8000 only) and the website in two terminals:

```powershell
pnpm api
```

```powershell
pnpm dev
```

Then open http://127.0.0.1:5173. The data folder is `%LOCALAPPDATA%\TimeManger` (user-only access).
The dev server injects the session token for you; nothing else may call the API.

**AI is off by default** and the whole app works without it. To use local AI, install
[Ollama](https://ollama.com), pull the models from [docs/AI_MODELS.md](docs/AI_MODELS.md)
(`qwen3.5:4b-q4_K_M`, `bge-m3`) and start the backend with:

```powershell
$env:TM_AI_PROVIDER = "ollama"; pnpm api
```

**Voice input** uses whisper.cpp: set `TM_STT_PROVIDER = "whisper_cpp"` (and `TM_WHISPER_BIN` /
`TM_WHISPER_MODEL_PATH` if the binary or model is not in the default place). Speech output uses
the voices of your operating system.

Checks:

```powershell
pnpm lint; pnpm typecheck; pnpm test; pnpm build
```

```powershell
pnpm test:e2e
```

```powershell
uv run --directory backend pytest -q
```

All settings use the `TM_` prefix (see `backend/app/config.py`); no `.env` file is read.
