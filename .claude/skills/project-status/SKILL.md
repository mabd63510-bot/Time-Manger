---
name: project-status
description: Produce an honest status report for Time Manger — current roadmap phase, what is verified as done, what is in progress, open decisions, Git state, test state and the recommended next step. Use when the owner asks "where are we", at the start of a session, or before planning.
allowed-tools: Read Glob Grep Bash(git status *) Bash(git log *) Bash(git branch *)
---

# Project status

Build the report from evidence only. Never infer progress from plans.

## Steps
1. Read `docs/PROGRESS.md`, `docs/ROADMAP.md`, `CHANGELOG.md` (Unreleased) and `docs/adr/README.md`.
2. Git state (if a repository exists): `git status --short`, `git branch --list`, `git log --oneline -10`.
   If `git` reports "not a git repository", record "No Git repository yet".
3. Check what actually exists: `Glob` for `apps/**/package.json`, `backend/**/*.py`, `packages/*`,
   `**/*.test.*`, `backend/tests/**`, `evals/**`.
4. Compare claims in `docs/PROGRESS.md` with what exists. List any mismatch explicitly.
5. Do **not** run long test suites here; report the last known results from docs and say they were not re-run.

## Output
```
## Time Manger status — <date>
Phase: <n — name>
Git: <branch, clean/dirty, last commit> | No repository yet
Verified done: <items with evidence>
In progress: <items>
Not started (this phase): <items>
Open decisions: <ids and one-line summaries>
Mismatches between docs and repo: <list or none>
Recommended next step: <one concrete step>
```
