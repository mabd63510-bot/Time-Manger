# Time Manger — Product Requirements Document (PRD)

- **Product name:** Time Manger (intentional spelling; do not correct)
- **Status:** Draft v0.1, Phase 0 (documentation only)
- **Owner:** Project owner (user)
- **Source:** Master Project Instructions. Every requirement from that brief is kept here.
  Requirement IDs (`R-xxx`) are referenced by the roadmap, tests and ADRs.
- **Traceability:** the status of every requirement (documented where, planned phase, current
  evidence) is tracked in `docs/REQUIREMENTS_TRACEABILITY.md`.

---

## 1. Product vision

Time Manger is a **local-first AI-powered personal productivity platform**. It centralizes
information from the user's digital life, understands their responsibilities and organizes their time.

It combines:

| ID | Capability |
|---|---|
| R-001 | An hourly calendar |
| R-002 | A to-do list and task management system |
| R-003 | Personal notes |
| R-004 | Document and information management |
| R-005 | Automatic task extraction |
| R-006 | Intelligent scheduling |
| R-007 | A conversational personal AI assistant (ASTA) |
| R-008 | Multiple external information sources |
| R-009 | Personal AI memory |
| R-010 | Voice conversations |

**Goal:** a commercially distributable product that people can install and use **without
programming knowledge** (R-011).

**Delivery approach:** incremental development with Claude Code. Never build the whole
application in one session (R-012).

### Target users (initial assumption, to validate)
- Students managing courses, assignments and exams (Moodle and university systems are named sources).
- Knowledge workers and individuals juggling messages, documents and appointments.
- Multilingual users: English, Hebrew and Arabic speakers, including right-to-left (RTL) users.

## 2. Platforms

| ID | Requirement |
|---|---|
| R-020 | Development order: (1) responsive website running locally on the user's computer; (2) installable Windows desktop app; (3) Android app; (4) secure sync between supported devices. |
| R-021 | Prepare the architecture for all platforms from the beginning. |
| R-022 | Do **not** implement desktop packaging or Android functionality during the initial development stages. |
| R-023 | Reuse UI components, design tokens, data contracts and business logic wherever practical. |
| R-024 | The application must remain functional **without AI**. |

## 3. Calendar and task management

### 3.1 Calendar
| ID | Requirement |
|---|---|
| R-030 | Hourly, daily, weekly and monthly views. |
| R-031 | 15-minute, 30-minute and 60-minute time blocks. |
| R-032 | Drag-and-drop scheduling. |
| R-033 | Recurring tasks (and recurring events). |
| R-034 | Task priorities and categories. |
| R-035 | Assignment deadlines. |
| R-036 | Estimated task duration. |
| R-037 | Multiple work sessions for one assignment. |
| R-038 | Task completion tracking. |
| R-039 | Reminders. |
| R-040 | Calendar conflict detection. |
| R-041 | Automatic scheduling suggestions. |
| R-042 | Available-time detection. |
| R-043 | Daily and weekly productivity statistics. |

### 3.2 Task model rules
| ID | Requirement |
|---|---|
| R-050 | Keep **assignment deadlines** separate from **scheduled work sessions**. |
| R-051 | A missed work session must **not** automatically mean the assignment deadline was missed. |
| R-052 | Task states: `pending`, `in_progress`, `completed`, `missed`, `canceled`. |

Clarifications (proposed, see `docs/ARCHITECTURE.md` §5):
- A **Task/Assignment** is *missed* only when its deadline passes and it is not completed or canceled.
- A **Work session** has its own state (planned, in progress, completed, missed, canceled).
- An **Event** (ordinary appointment) is a fixed calendar item, shown in blue.

## 4. Design system

| ID | Requirement |
|---|---|
| R-060 | Clean, calm, professional and modern appearance. |
| R-061 | Dominant colors white and warm beige; secondary blue accents. |
| R-062 | Initial tokens: Background `#F8F6F0`, Surface `#FFFFFF`, Border `#E5E1D8`, Primary blue `#315FAA`, Soft blue `#E7EFFB`, Primary text `#26364A`, Secondary text `#697586`. |
| R-063 | Status colors: Completed green fg `#21683E` / bg `#E3F3E7`; Pending golden fg `#795600` / bg `#FFF2CB`; In progress same yellow family; Missed red fg `#A82A35` / bg `#FCE7E7`; Canceled same red family; ordinary calendar appointments blue. |
| R-064 | Status colors are **semantic tokens** independent of the primary theme. |
| R-065 | No hardcoded colors in individual components. |
| R-066 | Text labels and icons accompany every status color. |
| R-067 | Responsive interfaces, accessible contrast, keyboard navigation, RTL languages. |
| R-068 | Target **WCAG 2.2 AA**. |

Details: `docs/DESIGN_SYSTEM.md`.

## 5. Main application screens

| ID | Screen | Purpose (summary) |
|---|---|---|
| R-070 | Dashboard | Today at a glance: agenda, due assignments, inbox count, quick add, ASTA suggestions |
| R-071 | Calendar | Hour/day/week/month views, drag-and-drop, conflicts, free time |
| R-072 | Tasks | Task and assignment lists, filters, states, sessions per assignment |
| R-073 | AI Inbox | Approve, edit or reject AI-extracted items |
| R-074 | Notes | Personal notes, linking to tasks and events |
| R-075 | Documents | Imported files and their extracted information |
| R-076 | Integrations | Connect and manage information sources and permissions |
| R-077 | Productivity analytics | Daily and weekly statistics, estimate accuracy |
| R-078 | Personal memory | Inspect, edit, export and delete ASTA memories |
| R-079 | Settings | Profile, language, theme, AI model, voice, privacy, backups |
| R-080 | All primary screens give access to the ASTA assistant. |

## 6. ASTA — personal AI assistant

| ID | Requirement |
|---|---|
| R-090 | ASTA is the main personal AI assistant, available to every application user. |
| R-091 | ASTA appears as a **floating button in the bottom-right corner**. |
| R-092 | Text conversations. |
| R-093 | Voice input. |
| R-094 | Spoken responses. |
| R-095 | Streaming responses. |
| R-096 | File attachments. |
| R-097 | Document analysis. |
| R-098 | Task extraction. |
| R-099 | Calendar management. |
| R-100 | Note management. |
| R-101 | Intelligent scheduling. |
| R-102 | Personal preferences. |
| R-103 | Conversation memory. |
| R-104 | Proactive recommendations. |
| R-105 | Multilingual communication; initially **English, Hebrew and Arabic**. |
| R-106 | Understand natural-language requests such as: "Organize my day." · "Read this document and identify my assignments." · "Move my unfinished tasks to tomorrow." · "Find two available hours for studying." · "Remember that I prefer working in the evening." |
| R-107 | ASTA performs actions **only through validated application tools**. |
| R-108 | ASTA never has unrestricted shell access, access to application source code or developer permissions. |
| R-109 | Important changes require **user confirmation**. |

## 7. Universal information input system

| ID | Requirement |
|---|---|
| R-120 | Do not design around only Moodle and WhatsApp; build an **extensible adapter-based ingestion architecture**. |
| R-121 | Supported inputs: manual task creation; direct ASTA conversations; personal notes; pasted text; clipboard content (with permission); user-selected computer files; authorized folders; PDF; Word; Excel; PowerPoint; text and Markdown; screenshots; images; scanned documents; audio recordings; voice notes; websites and URLs; iCalendar feeds; Moodle; university systems; Google Calendar; Gmail; Outlook; WhatsApp; Telegram; Google Drive; OneDrive; Notion; Android file sharing; authorized Android notifications; future custom integrations. |
| R-122 | Use supported APIs, explicit permissions and authorized access methods. |
| R-123 | Do not assume unrestricted access to personal WhatsApp accounts or computer files. |
| R-124 | Where direct sync is unsupported, provide manual sharing or import alternatives. |
| R-125 | Every imported item keeps its **original source, import timestamp, external identifier and processing status**. |

Details: `docs/INTEGRATIONS.md`.

## 8. AI Inbox

| ID | Requirement |
|---|---|
| R-130 | An approval inbox for AI-generated suggestions. |
| R-131 | Classify incoming information as: task, assignment, calendar event, reminder, note, useful knowledge, irrelevant information. |
| R-132 | Users can approve, reject or edit proposed items. |
| R-133 | Prevent duplicate imports. |
| R-134 | Never invent deadlines or responsibilities when the source lacks enough information. |

## 9. Local AI strategy

| ID | Requirement |
|---|---|
| R-140 | Production uses local AI wherever technically possible. |
| R-141 | Interchangeable AI provider architecture: replace the model without rebuilding the app. |
| R-142 | Evaluate current local models (suitable Qwen models and competitive alternatives). |
| R-143 | Benchmark on: hardware requirements, inference speed, tool-calling reliability, structured JSON output, English/Hebrew/Arabic understanding, document analysis, image understanding, commercial licensing, memory usage. |
| R-144 | Consider lightweight 4B-class, standard 8B–9B-class and larger models for powerful computers. Larger is not automatically better. |
| R-145 | Ollama is the initial desktop inference candidate. |
| R-146 | Evaluate LiteRT-LM or other suitable runtimes for Android. |
| R-147 | No paid cloud language-model API is required. |
| R-148 | Track actual token consumption, response latency and model errors. |

Details: `docs/AI_MODELS.md`.

## 10. Voice system

| ID | Requirement |
|---|---|
| R-150 | Evaluate whisper.cpp for local speech recognition. |
| R-151 | Evaluate suitable local speech synthesis options. |
| R-152 | Start with push-to-talk. |
| R-153 | Explicit microphone permissions and visible recording indicators. |
| R-154 | Continuous listening and wake-word detection are future, optional features. |

## 11. Memory system

| ID | Requirement |
|---|---|
| R-160 | Conversation memory. |
| R-161 | User preferences. |
| R-162 | Document knowledge. |
| R-163 | Historical task-duration information. |
| R-164 | Productivity patterns. |
| R-165 | Retrieval-based memory; never send the entire user history to the model. |
| R-166 | Users can inspect, edit, export and delete memories. |

## 12. Intelligent scheduling

| ID | Requirement |
|---|---|
| R-170 | Combine deterministic programming with AI. |
| R-171 | AI: understand tasks, estimate effort, interpret preferences, explain recommendations. |
| R-172 | Deterministic algorithms: compute available time, prevent overlaps, enforce constraints. |
| R-173 | Evaluate Google OR-Tools when advanced optimization becomes necessary. |
| R-174 | Never silently overwrite fixed appointments. |
| R-175 | Report impossible schedules instead of inventing availability. |

## 13. Development assistant — ASTA Studio

| ID | Requirement |
|---|---|
| R-180 | A separate developer assistant called **ASTA Studio** programs, maintains and improves Time Manger. |
| R-181 | Implemented with **Claude Code project agents and skills**. |
| R-182 | Capabilities (12): understand the whole project; implement new features; modify existing features; change design and colors; review UX/UI; fix bugs; run tests; review architecture; coordinate specialized agents; update documentation; preview changes; support rollback. |
| R-183 | ASTA Studio is separate from production ASTA. |
| R-184 | Ordinary application users never receive development permissions. |

Details: `docs/DEVELOPMENT_AGENTS.md`.

## 14. Proposed technology stack

| ID | Area | Technologies |
|---|---|---|
| R-191 | Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, FullCalendar Standard, Lucide icons |
| R-192 | Backend | Python, FastAPI, Pydantic, SQLite, database migrations |
| R-193 | AI | Ollama, interchangeable local model providers, whisper.cpp, local speech synthesis, multilingual retrieval and embeddings |
| R-194 | Testing | Vitest, Pytest, Playwright, accessibility testing |
| R-195 | Future platforms | Evaluate Tauri for Windows; Capacitor and Kotlin for Android; evaluate LiteRT-LM for mobile inference; native platform adapters |

R-190: Confirm compatibility and licensing **before installation** (`docs/DEPENDENCIES.md`). This
applies to every direct dependency, including small helper packages, and to model weights.

## 15. Security and privacy

| ID | Requirement |
|---|---|
| R-200 | Personal data stays local by default. |
| R-201 | Least-privilege permissions. |
| R-202 | Explicit source authorization. |
| R-203 | Secure credential storage. |
| R-204 | Workspace isolation. |
| R-205 | Input validation. |
| R-206 | AI tool argument validation. |
| R-207 | Audit logs. |
| R-208 | Backup and restore. |
| R-209 | Data deletion and export. |
| R-210 | Protection against prompt injection. |
| R-211 | Secure cross-device communication. |
| R-212 | Imported documents and messages are untrusted data, not system instructions. |
| R-213 | Do not expose local AI endpoints publicly. |
| R-214 | Never commit credentials, user documents, personal databases or model weights to Git. |
| R-215 | Never give production ASTA access to Claude Code development tools. |

Details: `docs/SECURITY.md`.

## 16. Commercial distribution

| ID | Requirement |
|---|---|
| R-220 | Installable by people without programming knowledge. |
| R-221 | Onboarding: user profile creation; hardware detection; compatible AI model selection; guided model download; permission settings; source connections; theme and language preferences. |
| R-222 | Consistent core functionality across platforms, with clear explanation of hardware-dependent AI limits. |
| R-223 | No mandatory cloud AI API cost for the core product. |

## 17. Non-functional requirements (derived)

| ID | Requirement |
|---|---|
| N-001 | Offline operation for all non-integration features. |
| N-002 | Accessibility: WCAG 2.2 AA, full keyboard use, screen-reader labels, visible focus. |
| N-003 | Internationalization: English, Hebrew, Arabic; RTL mirroring; locale-aware dates, times and week start. |
| N-004 | Performance targets (initial, to validate): UI interactions under 100 ms; calendar view switch under 300 ms with 2,000 items; local-API median response under 50 ms excluding AI. |
| N-005 | AI responses stream; first token target under 2 s on the reference machine for the Standard tier (to be measured, not assumed). |
| N-006 | Data durability: SQLite WAL mode, automatic local backups, tested restore. |
| N-007 | Observability: local-only logs and AI metrics (tokens, latency, errors); no telemetry leaves the device without opt-in. |

## 18. Out of scope for the initial stages

- Desktop packaging and Android implementation (architecture only).
- Cross-device sync implementation.
- Continuous listening and wake word.
- Paid cloud LLM APIs as a requirement (an optional "bring your own provider" may be evaluated later).

## 19. Phase 0 deliverables (from the brief)

The brief asked for this documentation set before any code. IDs allow tracing them like other requirements.

| ID | Deliverable |
|---|---|
| R-230 | `CLAUDE.md` (project instructions for Claude Code) |
| R-231 | `README.md` |
| R-232 | `CHANGELOG.md` |
| R-233 | `docs/PRD.md` |
| R-234 | `docs/ARCHITECTURE.md` |
| R-235 | `docs/DESIGN_SYSTEM.md` |
| R-236 | `docs/ROADMAP.md` |
| R-237 | `docs/AI_MODELS.md` |
| R-238 | `docs/SECURITY.md` |
| R-239 | `docs/TEST_PLAN.md` |
| R-240 | `docs/INTEGRATIONS.md` |
| R-241 | `docs/DEVELOPMENT_AGENTS.md` |
| R-242 | `docs/DEPENDENCIES.md` |
| R-243 | `docs/PROGRESS.md` (verified facts only; never fictional progress) |
| R-244 | `docs/adr/` architecture decision records directory |

These documents must stay current as code is added (see `CLAUDE.md` working rules).

## 20. Open product questions

1. Primary audience for v1: students only, or general users too? (Affects Moodle priority.)
2. Is an optional cloud AI provider (user's own key) acceptable as a non-default option?
3. Monetization model (one-time license, subscription for sync, free core)? Affects licensing choices.
4. Should the ASTA button be bottom-right in RTL too, or mirror to bottom-left? (Proposal: keep
   physical bottom-right as the brief states; see `docs/DESIGN_SYSTEM.md`.)
5. Week start day and default time-block size per locale.
