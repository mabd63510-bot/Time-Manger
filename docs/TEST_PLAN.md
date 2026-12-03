# Time Manger — Test Plan

Status: Draft v0.1. No tests exist yet; this defines what will be tested and how.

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
