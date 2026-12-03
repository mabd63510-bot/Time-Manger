---
name: change-feature
description: Standard Time Manger workflow to implement a new feature or modify an existing one end to end — understand, inspect, plan, branch, delegate to the right specialist agent, test, review, document and report, then wait for approval before merging. Use for any feature work or bug fix that changes application code.
argument-hint: "[feature or change description]"
---

# Change a feature

Request: $ARGUMENTS

Follow every step. Skip a step only when it clearly does not apply, and say so in the report.

## 1. Understand
- Restate the request in one or two sentences. Map it to requirement IDs in `docs/PRD.md`.
- Check `docs/PROGRESS.md` and `docs/ROADMAP.md`: is it in the current phase? If not, tell the owner
  and ask before continuing.
- If the request is ambiguous in a way that changes the design, ask one focused question.

## 2. Inspect
- Find the relevant code and docs (`Grep`/`Glob`, or the `Explore` agent for broad searches).
- Note existing patterns to reuse. Never assume a file exists; check.

## 3. Plan (for anything beyond a small edit)
- Files to change, data/contract changes, migrations, UI states, tests, docs.
- Which specialist(s) are needed — usually one or two, not all:
  design → `ux-ui-designer`; UI code → `frontend-engineer`; API/data/scheduling → `backend-engineer`;
  AI/ASTA → `ai-engineer`; sources → `integration-engineer`; architecture impact → `architect`.
- Architecture-impacting change → ADR (copy `docs/adr/0000-template.md`).

## 4. Isolate
- Confirm the working tree is clean (`git status`). Create `feature/<short-name>` (or `fix/<name>`)
  from `main`, or use a worktree. If there is no Git repository yet, stop and ask the owner to approve `git init`.

## 5. Implement
- Delegate with self-contained briefs (goal, R-ids, files, constraints, done criteria) or implement directly.
- Respect `.claude/rules/*`. No new dependencies without approval and a license entry in `docs/DEPENDENCIES.md`.

## 6. Test
- Run the tests that apply (see `docs/TEST_PLAN.md`); add tests for new behavior.
- For non-trivial changes ask `qa-reviewer` to verify.

## 7. Review
- Security-sensitive areas (ASTA tools, prompts, ingestion, auth, storage, secrets) → `security-reviewer`.
- UI changes → accessibility and RTL check (`ux-ui-designer` or `qa-reviewer`).

## 8. Document
- Update affected docs, `CHANGELOG.md` (Unreleased) and `docs/PROGRESS.md` with verified facts only.

## 9. Commit and report
- Commit on the branch with a clear message. Do not push or merge.
- Report using the ASTA Studio report format, including what was **not** verified.

## 10. Approval
- Ask the owner to approve merging. Merge only after an explicit yes.
