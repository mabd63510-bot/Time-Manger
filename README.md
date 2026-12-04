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

Not available yet. Installation and development instructions will be added in Phase 1
(see [docs/ROADMAP.md](docs/ROADMAP.md)).
