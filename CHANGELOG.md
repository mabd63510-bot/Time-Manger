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

### Notes
- No application code, dependencies or models were added.
