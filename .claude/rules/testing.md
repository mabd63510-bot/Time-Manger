---
paths:
  - "**/*.test.*"
  - "**/*.spec.*"
  - "**/tests/**/*"
  - "**/e2e/**/*"
  - "evals/**/*"
  - "playwright.config.*"
  - "vitest.config.*"
  - "pyproject.toml"
---

# Testing rules

- Follow `docs/TEST_PLAN.md`. New behavior needs tests in the same change.
- Frontend: Vitest + Testing Library. Backend: Pytest (+ Hypothesis for scheduler invariants).
  E2E: Playwright. Accessibility: @axe-core/playwright with 0 serious/critical violations.
- Use **synthetic fixtures only**. Never real names, messages, documents or databases.
- Freeze time and time zone in tests; include a DST case (for example Asia/Jerusalem).
- Test both LTR (en) and RTL (he, ar) for UI changes.
- Required invariant tests: missed session ≠ missed deadline; fixed events never moved;
  infeasible schedules reported; imports deduplicated; no invented deadlines; app works with AI provider `none`.
- Tests must be deterministic: no network, no real Ollama calls in unit tests (use fakes).
  AI evals that call real models live in `evals/` and run separately.
- Report real results with the command used. If a suite was not run, say so and why.
