---
name: review-feature
description: Review a Time Manger feature, branch or set of changes for requirement coverage, tests, architecture fit, design-system compliance, accessibility, RTL and security, and produce a verdict. Use before asking the owner to merge, or when the owner asks for a review.
argument-hint: "[branch, files or feature name]"
---

# Review a feature

Target: $ARGUMENTS (if empty, review the current branch against `main`).

## 1. Collect the change
- `git status`, `git diff --stat main...HEAD`, `git log --oneline main..HEAD`.
- If there is no Git repository, review the named files instead and note that.

## 2. Requirements
- Which R-ids from `docs/PRD.md` does it address? Is anything required but missing?
- Key invariants: deadlines vs work sessions (R-050/R-051), five task states (R-052), app works
  without AI (R-024), no overwrite of fixed events (R-174), no invented deadlines (R-134).

## 3. Tests (delegate to `qa-reviewer` for non-trivial changes)
- Run the applicable suites; check that new behavior has tests. Record real results.

## 4. Design and accessibility (UI changes)
- No hardcoded colors: search changed component files for `#[0-9a-fA-F]{3,8}`, `rgb(`, `hsl(`.
- Status = color + icon + label; ASTA button still bottom-right; keyboard alternative for drag-and-drop;
  axe clean; RTL checked. Delegate to `ux-ui-designer` if design judgement is needed.

## 5. Architecture
- Layers respected; contracts generated, not duplicated; ADR present for significant decisions.
  Ask `architect` only if the change crosses module or platform boundaries.

## 6. Security (delegate to `security-reviewer` when touching ASTA tools, prompts, ingestion,
integrations, auth, storage, secrets, dependencies or `.claude/settings.json`).

## 7. Documentation
- Docs, `CHANGELOG.md` and `docs/PROGRESS.md` updated and truthful.

## 8. Verdict
```
## Feature review
Target: <branch/files>
Requirements: <covered / missing>
Tests: <results>
Design & a11y: <results>
Architecture: <ok / issues>
Security: <ok / findings>
Docs: <ok / missing>
Verdict: READY TO MERGE (pending owner approval) | CHANGES NEEDED | BLOCKED
```
