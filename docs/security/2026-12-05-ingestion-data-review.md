# Security review: ingestion and data management (commit adad5c0)

- Date: 2026-12-05 · Reviewer: security-reviewer agent · Verdict: **APPROVE WITH FIXES**
- Scope: ingestion adapters, upload validation, GuardMiddleware upload limit, AI Inbox, documents/FTS,
  export/backup/restore/delete-all, migration runner, audit redaction, categories/reminders/suggestions.
- Status of each finding is tracked here; mark **Fixed (commit)** when done and tested.

| # | Sev | Finding | Fix | Status |
|---|---|---|---|---|
| 1 | HIGH | FTS5 keeps tokens of deleted rows (`*_fts_data`) after delete-all and document delete; VACUUM/secure_delete do not help (`services/data.py:235`, `0004_ingestion.py:112-117`, `services/documents.py:61-80`) | After delete-all run `INSERT INTO <fts>(<fts>) VALUES('rebuild')` for every FTS table; migration enabling `INSERT INTO <fts>(<fts>, rank) VALUES('secure-delete', 1)`; test that no synthetic token remains in `*_fts_data` | Open |
| 2 | MED | Parser time/memory limits are cooperative; whole-file parse before first check; zip allows 200 MB / 200:1; no import concurrency limit or rate limit; jobs stuck in `processing` | Parse in a child process with wall-clock kill and memory cap (Job Object / RLIMIT_AS); semaphore(1–2); MAX_ZIP_UNCOMPRESSED 50 MB and per-part 25 MB; mark `processing` jobs `failed` at startup | Open |
| 3 | MED | Inbox → note approval drops provenance (`services/inbox.py:439-443`; Note has no `source_item_id`) | Migration adding `notes.source_item_id` (FK SET NULL), set on approval, exposed so ASTA treats it as untrusted | Open |
| 4 | MED | Delete-all keeps backups by default (`DeleteAllIn.delete_backups=False`) incl. `pre-restore-*` | Default true or explicit choice with count shown; always delete `pre-restore-*` | Open |
| 5 | LOW | Delete-all reports success when checkpoint/VACUUM fail | `engine.dispose()`, retry, return `compaction: complete|incomplete` | Open |
| 6 | LOW | Audit redaction is a deny-list; `tasks.category`, `calendar_events.category`, `source_items.external_id` leak | Allow-list of safe columns; test failing on new String/Text/JSON columns in clear | Open |
| 7 | LOW | `clean_text` misses Unicode Tag chars (U+E0000–E007F), zero-width chars, U+061C | Strip tags (and zero-width); keep LRM/RLM | Open |
| 8 | LOW | .ics creates fixed events with `allow_conflict=True`, no warning; path must not be reused for feeds | `conflicts_with_existing` warning count; guard direct path to UI file uploads; feeds go through inbox; ASTA treats event text with `source_item_id` as untrusted | Open |
| 9 | LOW | Deterministic extractor turns any date into a deadline (R-134) | `deadline_date` only with a deadline keyword (due/deadline/by/submit + HE/AR); otherwise `date_mentioned` | Open |
| 10 | LOW | Restore accepts any schema with the right alembic revision | Compare `sqlite_master` with a fresh migrated schema; `PRAGMA trusted_schema=OFF` | Open |
| 11 | LOW | Backup-name regex `$` accepts trailing newline | `fullmatch` / `\Z` | Open |
| 12 | LOW | `/reminders/due` scans 5000 by creation, N queries each; no cap per target | SQL filtering, batch targets, cap 20 per target, report truncation | Open |
| 13 | LOW | Document delete leaves `import_jobs.label` and `content_hash`; no delete-by-source | Clear them on last document delete; plan delete-by-source | Open |
| 14 | LOW | Upload filename in URL query string | Send as `X-Filename` header (percent-encoded) | Open |
| 15 | LOW | Migration runner trusts `PRAGMA foreign_keys=OFF` silently applied | Read back and fail if not 0 | Open |

No issue found: XXE/billion laughs with installed lxml/expat versions, zip size enforcement, upload
validation, backup path traversal, export secrets, imported text only via inbox approve (except
documented .ics), suggestions bounds. Not verified: vulnerability advisories for parser packages
(run an audit before merge).
