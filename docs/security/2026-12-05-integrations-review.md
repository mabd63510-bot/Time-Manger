# Security review: Phase 12 integrations and Phase 14 onboarding backend

- Date: 2026-12-05 · Reviewer: security-reviewer agent · Verdict: **APPROVE WITH FIXES** (no CRITICAL/HIGH)
- Scope: `ingestion/netfetch.py`, `ingestion/adapters/{chat,whatsapp,telegram,web,ics_feed,audio}.py`,
  `integrations/__init__.py`, `security/secrets.py`, `services/{feeds,onboarding}.py`,
  `api/{integrations,onboarding}.py`, migration 0007, and edits in `api/imports.py`, `config.py`,
  `db/models.py`, `ingestion/{files,registry,sandbox}.py`, `main.py`, `services/{ingestion,data}.py`.
- Verified OK: IP classes (IPv4-mapped, NAT64, 6to4, Teredo, `::/8`, loopback, RFC 1918, CGNAT,
  link-local, multicast, reserved, ULA); https on 443 only, no userinfo, control characters refused,
  IDNA normalised; every redirect re-checked (max 3, no downgrade); DNS pinning with certificate and
  hostname verification against the original host; 5 MB cap without decompression; lxml with
  `no_network`, no huge trees; new parsers in the sandbox child; feed events only become inbox
  proposals; ASTA has no fetch/feed tool; feed URLs only in the keychain; audit redacts new columns;
  credential connectors refuse to connect; `/system/hardware` has no identifying data.

| # | Sev | Finding | Fix | Status |
|---|---|---|---|---|
| 1 | MED | 15 s fetch deadline bypassed by a slow-drip server: the socket timeout applies per `recv` and the deadline is checked only between 64 KB reads (`netfetch.py:187-209`); one hostile feed stalls the poller and shutdown | Enforce the deadline on the socket (watchdog that shuts the socket down, or per-read timeout with `read1`); test with a trickling fake socket in header and body phases | Open |
| 2 | MED | Feed URL secrets orphaned in the keychain: restore does not reconcile; delete-all suppresses keychain errors; feed delete removes the row even if the secret delete failed; subscribe writes the secret before commit (R-209, R-203) | Keychain index entry; reconcile after restore and in delete-all; report `secrets_not_removed`; tombstones retried at startup; remove the secret if commit fails | Open |
| 3 | LOW | `getaddrinfo` has no timeout and is outside the deadline (`netfetch.py:109-119`, `feeds.py:95`) | Resolve in an executor with a timeout bounded by the deadline | Open |
| 4 | LOW | IPv6 site-local `fec0::/10` accepted as public | Refuse `is_site_local` (and `192.88.99.0/24`); add test cases | Open |
| 5 | LOW | URL length checked before percent-encoding; long canonical URLs exceed the Credential Manager limit and give a misleading error | Check the canonical length at the end of `normalize_url` | Open |
| 6 | LOW | Secret backend not verified: `TM_SECRET_BACKEND=memory` loses feeds silently; keyring may pick a null or plaintext backend | Warn at startup and show the store kind; require a real OS backend; disallow `memory` in packaged builds | Open |
| 7 | LOW | A feed can flood the inbox via SEQUENCE bumps, and duplicate checks for `ics_feed` span all feeds so one feed can hide another's events | Scope dedupe by `source_id`; supersede older pending proposals for the same UID; cap pending proposals per feed | Open |
| 8 | LOW | Manual feed refresh and subscribe are not rate-limited (SECURITY.md §3) | Apply the ingestion rate limit or a per-feed minimum interval | Open |
| 9 | LOW | Poller not paused during restore or delete-all | Shared maintenance lock; skip polling while held and wait for in-flight polls | Open |
| 10 | LOW | URL-import label keeps the page path (share links may carry tokens) and is exported | Use the page title or host only | Open |
| 11 | LOW | WhatsApp parser quadratic on empty continuation lines (`whatsapp.py:96`) | Running counter of `len(line)+1`; cap continuation lines per message | Open |
| 12 | LOW | `calendar_feeds.url_hash` is an unsalted SHA-256 of the secret URL and is exported | HMAC with a per-install keychain key, or exclude from exports | Open |
| 13 | LOW | Keychain names not separated per workspace (SECURITY.md §8) | `feed:<workspace_id>:<feed_id>` | Open |
| 14 | LOW | Unsubscribing without `delete_imported` deletes the Source row; items lose delete-by-source and part of provenance (R-209, R-125) | Keep the Source with `status="unsubscribed"` | Open |
| 15 | INFO | Hidden-content filter in `web.py` only catches inline styles/attributes | Document it is not a prompt-injection control | Open |
| 16 | INFO | On Linux `platform.release()` returns the full kernel build string | Optionally return major.minor only | Open |

Requirements checked: R-108, R-122, R-123, R-124, R-125, R-133, R-203, R-204, R-207, R-209, R-210, R-213, R-214, R-215, R-221.
