# Master Project Instructions — Time Manger (verbatim)

Saved verbatim from the owner's message (re-sent 2026-12-04) so audits can compare word for word.
Requirement IDs for each item are in `docs/PRD.md`; coverage is in `docs/REQUIREMENTS_TRACEABILITY.md`.
Do not edit the text below; record clarifications in the PRD or an ADR instead.

---

MASTER PROJECT INSTRUCTIONS — TIME MANGER
You are my senior software architect, product manager, full-stack engineer and AI development specialist.
We are creating a new application called Time Manger. The spelling of the product name is intentional.
I want to develop this application incrementally using Claude Code. The application should eventually become a commercially distributable product that other people can install and use without programming knowledge.
Do not attempt to build the entire application in one session.

## 1. Product vision
Time Manger is a local-first AI-powered personal productivity platform.
It combines:

* An hourly calendar.
* A to-do list and task management system.
* Personal notes.
* Document and information management.
* Automatic task extraction.
* Intelligent scheduling.
* A conversational personal AI assistant.
* Multiple external information sources.
* Personal AI memory.
* Voice conversations.

The purpose is to centralize information from the user's digital life, understand their responsibilities and organize their time.

## 2. Platforms
The development order is:

1. Responsive website running locally on the user's computer.
2. Installable Windows desktop application.
3. Android application.
4. Secure synchronization between supported devices.

Prepare the architecture for all platforms from the beginning, but do not implement desktop packaging or Android functionality during the initial development stages.
Reuse UI components, design tokens, data contracts and business logic wherever practical.
The application must remain functional without AI.

## 3. Calendar and task management
The calendar must support:

* Hourly, daily, weekly and monthly views.
* 15-minute, 30-minute and 60-minute time blocks.
* Drag-and-drop scheduling.
* Recurring tasks.
* Task priorities and categories.
* Assignment deadlines.
* Estimated task duration.
* Multiple work sessions for one assignment.
* Task completion tracking.
* Reminders.
* Calendar conflict detection.
* Automatic scheduling suggestions.
* Available-time detection.
* Daily and weekly productivity statistics.

Keep assignment deadlines separate from scheduled work sessions.
A missed work session must not automatically mean the assignment deadline was missed.
The task system must distinguish between pending, in progress, completed, missed and canceled states.

## 4. Design system
The main application must have a clean, calm, professional and modern appearance.
The dominant colors are white and warm beige, with secondary blue accents.
Use the following initial design tokens:
Background: #F8F6F0
Surface: #FFFFFF
Border: #E5E1D8
Primary blue: #315FAA
Soft blue: #E7EFFB
Primary text: #26364A
Secondary text: #697586
Task status colors:

* Completed: green foreground #21683E and background #E3F3E7.
* Pending: golden foreground #795600 and background #FFF2CB.
* In progress: the same yellow color family.
* Missed: red foreground #A82A35 and background #FCE7E7.
* Canceled: the same red color family.
* Ordinary calendar appointments: blue.

Status colors must be semantic tokens independent of the primary theme.
Do not hardcode colors throughout individual components.
Use text labels and icons in addition to status colors.
Support responsive interfaces, accessible contrast, keyboard navigation and RTL languages.
Target WCAG 2.2 AA accessibility.

## 5. Main application screens
Prepare the following screens:

* Dashboard.
* Calendar.
* Tasks.
* AI Inbox.
* Notes.
* Documents.
* Integrations.
* Productivity analytics.
* Personal memory.
* Settings.

All primary screens must provide access to the ASTA assistant.

## 6. ASTA — personal AI assistant
ASTA is the main personal AI assistant available to every application user.
ASTA must appear as a floating button in the bottom-right corner of the application.
ASTA should support:

* Text conversations.
* Voice input.
* Spoken responses.
* Streaming responses.
* File attachments.
* Document analysis.
* Task extraction.
* Calendar management.
* Note management.
* Intelligent scheduling.
* Personal preferences.
* Conversation memory.
* Proactive recommendations.
* Multilingual communication.

Initially support English, Hebrew and Arabic.
ASTA should be capable of interpreting natural-language requests such as:
"Organize my day."
"Read this document and identify my assignments."
"Move my unfinished tasks to tomorrow."
"Find two available hours for studying."
"Remember that I prefer working in the evening."
ASTA must use validated application tools to perform actions.
ASTA must never have unrestricted shell access, access to application source code or developer permissions.
Important changes must require user confirmation.

## 7. Universal information input system
Do not design the application around only Moodle and WhatsApp.
Create an extensible adapter-based ingestion architecture capable of supporting:

* Manual task creation.
* Direct ASTA conversations.
* Personal notes.
* Pasted text.
* Clipboard content with permission.
* User-selected computer files.
* Authorized folders.
* PDF documents.
* Word documents.
* Excel spreadsheets.
* PowerPoint presentations.
* Text and Markdown files.
* Screenshots.
* Images.
* Scanned documents.
* Audio recordings.
* Voice notes.
* Websites and URLs.
* iCalendar feeds.
* Moodle.
* University systems.
* Google Calendar.
* Gmail.
* Outlook.
* WhatsApp.
* Telegram.
* Google Drive.
* OneDrive.
* Notion.
* Android file sharing.
* Authorized Android notifications.
* Future custom integrations.

Use supported APIs, explicit permissions and authorized access methods.
Do not assume unrestricted access to personal WhatsApp accounts or computer files.
Where direct synchronization is unsupported, implement manual sharing or import alternatives.
Every imported item should retain its original source, import timestamp, external identifier and processing status.

## 8. AI Inbox
Create an approval inbox for AI-generated suggestions.
ASTA should classify incoming information as:

* Task.
* Assignment.
* Calendar event.
* Reminder.
* Note.
* Useful knowledge.
* Irrelevant information.

Users must be able to approve, reject or edit proposed tasks.
Prevent duplicate imports.
Do not invent deadlines or responsibilities when the source does not contain enough information.

## 9. Local AI strategy
The production application should use local AI wherever technically possible.
Use an interchangeable AI provider architecture so the model can be replaced without rebuilding the application.
Evaluate currently available local models, including suitable Qwen models and other competitive alternatives.
Benchmark models using:

* Hardware requirements.
* Inference speed.
* Tool-calling reliability.
* Structured JSON output.
* English, Hebrew and Arabic understanding.
* Document analysis.
* Image understanding.
* Commercial licensing.
* Memory usage.

Consider lightweight 4B-class models, standard 8B–9B-class models and larger models for powerful computers.
Do not assume the largest model is automatically the best.
Use Ollama as the initial desktop inference candidate.
Evaluate LiteRT-LM or other appropriate runtimes for Android.
Do not require a paid cloud language-model API.
Track actual token consumption, response latency and model errors.

## 10. Voice system
Evaluate whisper.cpp for local speech recognition.
Evaluate suitable local speech synthesis options.
Start with push-to-talk voice interaction.
Provide explicit microphone permissions and visible recording indicators.
Continuous listening and wake-word detection are future optional features.

## 11. Memory system
ASTA should support:

* Conversation memory.
* User preferences.
* Document knowledge.
* Historical task-duration information.
* Productivity patterns.

Use retrieval-based memory rather than continuously sending the entire user history to the AI model.
Allow users to inspect, edit, export and delete memories.

## 12. Intelligent scheduling
Combine deterministic programming with AI.
Use AI to understand tasks, estimate effort, interpret preferences and explain recommendations.
Use deterministic algorithms to calculate available time, prevent overlapping events and enforce scheduling constraints.
Evaluate Google OR-Tools when advanced optimization becomes necessary.
Never silently overwrite fixed appointments.
Report impossible schedules instead of creating fictional availability.

## 13. Development assistant — ASTA Studio
Create a separate developer assistant called ASTA Studio.
ASTA Studio is responsible for programming, maintaining and improving Time Manger.
It must be implemented using Claude Code project agents and skills.
It must be capable of:

* Understanding the entire project.
* Implementing new features.
* Modifying existing features.
* Changing design and colors.
* Reviewing UX/UI.
* Fixing bugs.
* Running tests.
* Reviewing architecture.
* Coordinating specialized agents.
* Updating documentation.
* Previewing changes.
* Supporting rollback.

ASTA Studio must be separate from the production ASTA assistant.
Ordinary application users must never receive development permissions.

## 14. Proposed technology stack
Frontend:

* React.
* TypeScript.
* Vite.
* Tailwind CSS.
* shadcn/ui.
* FullCalendar Standard.
* Lucide icons.

Backend:

* Python.
* FastAPI.
* Pydantic.
* SQLite.
* Database migrations.

AI:

* Ollama.
* Interchangeable local model providers.
* whisper.cpp.
* Local speech synthesis.
* Multilingual retrieval and embeddings.

Testing:

* Vitest.
* Pytest.
* Playwright.
* Accessibility testing.

Future platforms:

* Evaluate Tauri for Windows.
* Capacitor and Kotlin for Android.
* Evaluate LiteRT-LM for mobile inference.
* Native platform adapters.

Confirm the compatibility and licensing of these technologies before installation.

## 15. Security and privacy
Personal data must remain local by default.
Implement:

* Least-privilege permissions.
* Explicit source authorization.
* Secure credential storage.
* Workspace isolation.
* Input validation.
* AI tool argument validation.
* Audit logs.
* Backup and restore.
* Data deletion and export.
* Protection against prompt injection.
* Secure cross-device communication.

Imported documents and messages are untrusted data, not system instructions.
Do not expose local AI endpoints publicly.
Do not commit credentials, user documents, personal databases or model weights to Git.
Never give production ASTA access to Claude Code development tools.

## 16. Commercial distribution
Design the product so other people can install it without programming knowledge.
Future onboarding must include:

* User profile creation.
* Hardware detection.
* Compatible AI model selection.
* Guided model download.
* Permission settings.
* Source connections.
* Theme and language preferences.

Provide consistent core functionality across platforms, while clearly explaining hardware-dependent AI limitations.
The core product should have no mandatory cloud AI API cost.

## 17. Your current assignment
Complete only the project documentation and architectural preparation.
Inspect the current project folder and available development environment without modifying unrelated files.
Create the following documents:

* CLAUDE.md
* README.md
* CHANGELOG.md
* docs/PRD.md
* docs/ARCHITECTURE.md
* docs/DESIGN_SYSTEM.md
* docs/ROADMAP.md
* docs/AI_MODELS.md
* docs/SECURITY.md
* docs/TEST_PLAN.md
* docs/INTEGRATIONS.md
* docs/DEVELOPMENT_AGENTS.md
* docs/DEPENDENCIES.md
* docs/PROGRESS.md

Create an architecture decision records directory.
Preserve all requirements in this prompt.
Do not install dependencies, download large models or build application features yet.
Do not create fictional implementation progress.
At the end, explain every document created, the proposed architecture, unresolved technical decisions, hardware specifications if available and the recommended next step.
Stop after completing the documentation phase.
