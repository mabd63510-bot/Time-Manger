---
name: prepare-release
description: Prepare a Time Manger release candidate — verify tests, accessibility, security, licenses, docs and changelog, propose the version number and release notes, and stop for owner approval before tagging, merging or publishing.
argument-hint: "[version, e.g. 0.1.0]"
disable-model-invocation: true
---

# Prepare a release

Proposed version: $ARGUMENTS

Only the owner starts this skill (`/prepare-release`). It never tags, merges, pushes or publishes
by itself.

## 1. Readiness
- Clean working tree on the release branch (`release/<version>`); all intended feature branches merged with approval.
- `docs/PROGRESS.md` matches reality.

## 2. Verification (delegate to `qa-reviewer`)
- Full unit, API, migration, E2E, accessibility (axe) and visual/RTL suites. Record real results.
- Backup → restore test. App works with the AI provider set to `none`.

## 3. Security (delegate to `security-reviewer`)
- Review of changes since the last release; dependency vulnerability scan (npm audit, pip-audit);
  no secrets, user data, databases or model weights in the repository (`git ls-files` check against `.gitignore` patterns).

## 4. Licenses
- Every runtime dependency in `docs/DEPENDENCIES.md` is **Verified** with an allowed license.
- Model weights offered for download have licenses compatible with commercial distribution.

## 5. Documentation
- `CHANGELOG.md`: move Unreleased items under `[<version>] - <date>`; Semantic Versioning.
- README install instructions match the actual installer/launcher.

## 6. Stop for approval
Present:
```
## Release candidate <version>
Tests: <results>
Security: <verdict>
Licenses: <ok / issues>
Notes: <release notes draft>
Blocking issues: <list or none>
Needs your approval to: tag v<version>, merge to main, build installers, publish
```
Do nothing further until the owner explicitly approves each action.
