# Changelog

All notable changes to Time Manger are recorded here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: [Semantic Versioning](https://semver.org/).
Only verified, actually completed work is listed.

## [Unreleased]

### Added
- Phase 0 project documentation: `CLAUDE.md`, `README.md`, `CHANGELOG.md` and `docs/`
  (PRD, architecture, design system, roadmap, AI models, security, test plan, integrations,
  development agents, dependencies, progress).
- Architecture decision records in `docs/adr/` (template, index and initial decisions).
- `.gitignore` that excludes secrets, user data, databases and model weights.
- ASTA Studio development team: 10 project agents in `.claude/agents/` (asta-studio lead plus
  architect, ux-ui-designer, frontend-engineer, backend-engineer, ai-engineer, integration-engineer,
  mobile-engineer, qa-reviewer, security-reviewer), 7 skills in `.claude/skills/`, 5 rules in
  `.claude/rules/`, and permission boundaries in `.claude/settings.json` (bypass mode disabled,
  secrets and user data denied, installs/push/merge require approval).

- Toolchain: Node.js 26.14.0 LTS, pnpm 12.25.1 workspace, pinned dependencies with lockfile,
  ESLint (with a no-hardcoded-colors rule), Prettier, TypeScript 6.0.3.
- `@time-manger/design-tokens`: approved palette and semantic status tokens as CSS variables and a
  Tailwind v4 theme, with contrast and drift tests.
- `@time-manger/ui`: shared token-only components including `StatusBadge` (color + icon + label).
- `@time-manger/web` (Phase 1): responsive website with 10 screens and synthetic demo data,
  FullCalendar 6 Standard day/week/month/list calendar, ASTA floating button and panel clearly marked
  "Not connected", English/Hebrew/Arabic with RTL, Vitest and Playwright + axe tests.
