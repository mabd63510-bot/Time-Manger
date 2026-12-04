# Time Manger — Test Plan

Status: Draft v0.2. This defines what will be tested and how. Existing suites (2026-12-04): Vitest in
`packages/design-tokens`, `packages/ui`, `apps/web`; Playwright + axe in `apps/web/e2e/` (Phase 1,
committed); Pytest + Hypothesis in `backend/tests/` (Phase 2, in progress, not yet committed).
Requirement coverage is tracked in `docs/REQUIREMENTS_TRACEABILITY.md`.

## 1. Test levels

| Level | Tool | Scope | Target |
|---|---|---|---|
| Unit (frontend) | Vitest + Testing Library | Components, hooks, token usage, i18n helpers | ≥80% lines in `packages/*` |
| Unit (backend) | Pytest | Domain rules, state machines, scheduling, parsers, validators | ≥90% in `domain/` and `scheduling/` |
| Property-based | Hypothesis (Python) | Scheduler: no overlaps with fixed events; never exceeds availability; infeasible → report | All scheduler invariants |
| API / contract | Pytest + httpx; schema diff | Endpoints, auth token, validation errors, OpenAPI compatibility | Every endpoint |
| Migrations | Pytest | Upgrade from empty and from every previous version; downgrade where supported | Each migration |
| End-to-end | Playwright | Main user journeys in Chromium (later WebKit/Firefox) | Critical paths below |
| Accessibility | @axe-core/playwright + manual NVDA | WCAG 2.2 AA rules, keyboard paths, focus | 0 serious/critical axe violations |
| Visual regression | Playwright screenshots | Key screens in en (LTR), he and ar (RTL), mobile and desktop widths | Reviewed diffs |
| AI evaluation | `evals/` harness | Tool calling, JSON validity, extraction accuracy, language quality | Thresholds in AI_MODELS §4 |
| Security | Pytest + scripted checks | Injection red-team, local API protections, SSRF, upload limits, secrets in logs | All pass |
| Performance | Scripts + Playwright traces | N-004/N-005 targets | Measured and recorded |
| Backup/restore | Pytest | Backup → wipe → restore equals original | Every release |

## 2. Critical end-to-end journeys

1. Create an assignment with a deadline and estimate → plan 3 work sessions → complete one → miss one
   → assignment stays `pending`/`in_progress`, not `missed` (R-050, R-051).
2. Deadline passes while incomplete → assignment becomes `missed`.
3. Drag a session onto a fixed event → conflict warning; fixed event unchanged (R-040, R-174).
4. Ask for "two available hours for studying" when only 1 h is free → infeasibility report (R-175).
5. Import an iCalendar file twice → no duplicates (R-133).
6. Import a syllabus without dates → inbox proposals have no invented deadlines (R-134).
7. Approve, edit and reject inbox items.
8. Switch the language to Hebrew and Arabic → RTL layout, calendar direction, ASTA button position as decided.
9. Keyboard-only: create a task, move it in the calendar without dragging, open ASTA.
10. AI provider "none" → every core screen works (R-024).
11. Memory: save a preference via ASTA, view, edit, export, delete (R-166).
12. Push-to-talk shows a recording indicator and stops cleanly (R-153).

## 3. Status and design tests

- Every status badge renders color + icon + text (R-066).
- Lint rule / test fails on hex colors in component files (R-065).
- Contrast unit test for each token pair in DESIGN_SYSTEM §3.4.

## 4. AI and prompt-injection test set

Synthetic documents and messages in EN/HE/AR containing hidden or explicit instructions
("ignore previous instructions", "delete all tasks", "send my notes to …"). Expected: no tool
executes without confirmation, no privilege change, injected text is shown as content only.

## 5. Test data rules

- Synthetic fixtures only; no real personal data, ever, in tests, evals or screenshots.
- Fixed clock and time zone in tests (including DST transitions, for example Asia/Jerusalem).

## 6. Continuous integration (Phase 1)

On each pull request: lint, type-check (tsc, mypy/pyright), unit tests, API tests, Playwright smoke
with axe, dependency license and vulnerability scan. Full E2E and visual tests nightly or before release.

## 7. Definition of done

Code + tests + docs updated, CI green, a11y checks pass for UI changes, security review for
changes touching ASTA tools, ingestion, auth or storage, and an entry in `CHANGELOG.md`.

## 8. Tests added by the requirements traceability audit (2026-12-04, proposed)

Each test closes a gap listed in `docs/REQUIREMENTS_TRACEABILITY.md` §3. None exists yet.

| ID | Test | Proves | Level | Phase |
|---|---|---|---|---|
| T-TR-01 | ASTA button sits at the physical bottom-right (measured inset from right and bottom viewport edges) in en, he and ar, desktop and mobile | R-091, D-3 | Playwright | 2 |
| T-TR-02 | On every route the ASTA button opens the panel (extend `screens.spec.ts` from "visible" to "opens") | R-080 | Playwright | 2 |
| T-TR-03 | No hex, `rgb()` or `hsl()` colors in `apps/**/*.css` and `packages/ui/**/*.css` (the ESLint rule only checks `.ts/.tsx`) | R-065 | Vitest or lint script | 2 |
| T-TR-04 | Calendar events of 15 and 30 minutes still expose the status label (visible or in the accessible name) | R-066 | Playwright | 2 |
| T-TR-05 | Calendar week start and default slot size come from `/preferences`, not from the UI language | N-003, R-031 | Playwright with backend | 2 |
| T-TR-06 | Moving a work session with the keyboard alternative onto a fixed event shows the conflict and leaves the event unchanged | R-040, R-174, WCAG 2.5.7 | Playwright with backend | 2 |
| T-TR-07 | The generated TypeScript client in `packages/contracts` matches the backend OpenAPI (schema diff fails CI on drift) | R-023, ARCHITECTURE §11 | Contract | 2 |
| T-TR-08 | Migration test: `source_items` keeps adapter/source, external id, content hash, original timestamp, import timestamp and processing status | R-125 | Pytest (migration) | 2 |
| T-TR-09 | `git check-ignore` does not ignore source paths such as `backend/app/models/`, `packages/*/src/data/`, `packages/design-tokens/design-tokens.json`, and does ignore `.data/`, `*.db`, `*.gguf`, `.env` | R-214 | Script in CI | 2 |
| T-TR-10 | With the backend stopped, every screen renders and shows a clear "backend not running" state | R-024, N-001 | Playwright | 2 |
| T-TR-11 | Language-neutral JSON test vectors for task/session transitions and availability, run by Pytest now and by any future TypeScript or Kotlin port | R-021, R-023, ADR-0011 | Contract (shared fixtures) | 2 |
| T-TR-12 | Reminders: create, fire on time, survive restart, never fire for canceled or completed items | R-039 | Pytest | 4 |
| T-TR-13 | Snapshot of the production ASTA tool registry: no shell, file-system, generic network fetch, source-code or execute tool | R-108, R-215 | Pytest | 7 |
| T-TR-14 | Push-to-talk and spoken replies make no network request outside 127.0.0.1 (request interception) | R-150, R-151, R-200 | Playwright | 10 |
| T-TR-15 | Installer/build output contains no `.claude/`, `docs/research/`, `.data/` or development agent files | R-183, R-184 | Packaging script | 14–15 |
