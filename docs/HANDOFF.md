# Session handoff — Time Manger

Read this first if you are a new Claude Code session continuing the work. Then read `CLAUDE.md`
and `docs/PROGRESS.md` (the truth about what is done). Act as ASTA Studio (`.claude/agents/asta-studio.md`).

## Owner instructions in force
- The owner works away from the keyboard: **do not ask questions**; take the documented recommendation,
  record it as "decided on the owner's behalf", and save progress as commits.
- Bypass-permissions mode stays disabled (`.claude/settings.json`); never weaken it.
- Never merge to `main`, push, or release without the owner's approval; list these as "needs approval".

## Branches
- `main` — Phase 0 docs only.
- `feature/phase-1-website` — Phase 1 (verified, awaiting merge approval).
- `feature/phase-2-backend` — **current branch**: everything since (backend, ASTA, imports, integrations,
  onboarding, desktop shell, Android spike).

## Run it
See `README.md` (Getting started): `pnpm api` + `pnpm dev`; optional `TM_AI_PROVIDER=ollama`, `TM_STT_PROVIDER=whisper_cpp`.
Windows build: `apps/desktop/README.md` (installer in `apps/desktop/src-tauri/target/release/bundle/nsis/`).
Android: `apps/mobile/README.md` (debug APK; stub core only).

## Security trackers
`docs/security/*.md` — each finding with its status. Open: desktop #9, #10, #12 and the backend part of #1/#2;
integrations #16; ADR-0016 and ADR-0015 need owner decisions.

## What remains
1. Merge approval and push (owner).
2. Windows: signing certificate, updater key, install/uninstall test, backend stdin-token + data-dir lock,
   chat streaming, WebView2 data cleanup, third-party notices.
3. Android: build Android wheels for pydantic-core and lxml 6.2.1 (ADR-0016 D1) or switch to the thin client (B);
   XHR upload path; Keystore secret store; release build; device tests.
4. Sync (ADR-0017) implementation; OAuth connectors (need owner credentials); OCR engine decision.
5. Native review of Hebrew and Arabic text; dark theme (no design exists); D-5 encryption at rest.

## Environment
Node 26.14.0, pnpm 12.25.1, uv 0.13.12, Python 3.13.18 (uv-managed), Rust 1.100.1 (msvc), JDK 21, Android SDK,
Playwright Chromium installed. In PowerShell refresh PATH first:
`$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`
