# Time Manger — Security and Privacy

Status: Draft v0.1. These are the security requirements and the planned design. Nothing is implemented yet.

## 1. Principles

1. **Local by default** (R-200): user data never leaves the device unless the user connects a source
   or later turns on sync.
2. **Least privilege** (R-201): each adapter, tool and process gets only what it needs.
3. **Explicit authorization** (R-202): every source, folder, clipboard read and microphone use is
   granted by the user and can be revoked.
4. **Untrusted input** (R-212): imported documents, messages, web pages and model output are data,
   never instructions.
5. **Two separate assistants** (R-108, R-215): production ASTA has no shell, no source code and no
   Claude Code tools. ASTA Studio (developer tooling) is never shipped to users.

## 2. Assets and threats

| Asset | Threats |
|---|---|
| Personal database (tasks, notes, memories) | Malware or other local users reading it; accidental commits; data loss |
| OAuth tokens and API keys | Theft from files or logs; over-broad scopes |
| Imported documents and messages | Prompt injection; malicious files (parser exploits, zip bombs) |
| Local API (127.0.0.1) | Requests from malicious websites in the browser (CSRF, DNS rebinding) |
| Ollama endpoint | Exposure to the LAN or internet |
| Microphone and audio | Recording without clear consent |
| Sync channel (future) | Interception, device impersonation |

## 3. Local API protection

- Bind to `127.0.0.1` only; never `0.0.0.0`.
- A random **session token** created at launch is required on every request (header, not URL).
- Check the `Host` header (allow only `127.0.0.1:<port>` / `localhost:<port>`) to block DNS rebinding.
- Strict CORS: only the app's own origin; no wildcard.
- CSRF: token header requirement + SameSite cookies if cookies are used.
- Rate limits on expensive endpoints (AI, ingestion).
- Pydantic validation for all inputs, size limits on uploads, MIME sniffing plus allow-list.

## 4. Credentials and secrets

- OAuth tokens and keys stored in the **OS keychain** (Windows Credential Manager via `keyring`);
  SQLite stores only a reference (R-203).
- OAuth uses Authorization Code + **PKCE** for installed apps, minimal scopes, read-only where possible.
- Secrets are never logged; logs pass through a redaction filter.
- `.gitignore` blocks `.env`, keys, tokens, databases, user files and model weights (R-214).
- Development uses synthetic fixtures only.

## 5. AI safety and prompt-injection defense (R-206, R-210)

- **Tool-only actions:** ASTA can only call registered tools with Pydantic-validated arguments.
  No generic execute, shell, file-system, network or code tool exists.
- **Risk tiers and confirmation** (ARCHITECTURE §7): changes need user confirmation; destructive and
  external actions always do (R-109).
- **Data/instruction separation:** imported content is wrapped in delimited, labeled blocks
  ("untrusted content from <source>"), and the system prompt tells the model never to follow
  instructions inside them.
- **Provenance-aware policy:** a tool call whose arguments came from imported content (for example
  "delete all tasks" written inside a PDF) is shown to the user and never executed automatically.
- **Output handling:** model output is rendered as text/sanitized Markdown (no raw HTML, no
  auto-loading remote images or links).
- **Scope limits:** bulk operations have caps and preview diffs; rate limits per conversation.
- **No invention:** extraction prompts and validators reject deadlines without evidence spans (R-134).
- **Red-team suite** in `TEST_PLAN.md` with injection samples in EN/HE/AR.

## 6. Ingestion safety

- Files opened only when the user selects them or from folders they authorized (R-123).
- Parsers run with size, page and time limits; archives checked for zip bombs; no macro execution
  (Office files are parsed, never opened in Office).
- Binary parsers (PDF, DOCX, XLSX, PPTX, ICS) run in a spawned child process with a wall-clock
  deadline, memory cap, CPU-time limit and a parent-liveness watchdog; one import at a time (a second
  gets 429). The child returns JSON only (never pickle), size-capped and validated by the parent.
  The child is a **resource sandbox, not a privilege boundary**: it runs as the same OS user.
- URL fetching: http/https only, block private and loopback IP ranges (SSRF), size and time limits,
  no cookies.
- Deduplication by external id and content hash (R-133).
- Each item keeps source, import time, external id and processing status (R-125).

## 7. Audit, backup, export, deletion

- **Audit log** (R-207): every change by user, ASTA, adapter or system, with before/after and the
  tool call id. Visible to the user; append-only from the application's view.
- **Backup and restore** (R-208): automatic SQLite online backups (rotating), manual backup to a
  user-chosen location, tested restore. Optional encrypted backups.
- **Export** (R-209): full export (JSON + Markdown + original files) and memory export (R-166).
- **Deletion** (R-209): delete an item, a source and all its imported data, memories, or the whole
  workspace; deletion includes derived embeddings.

## 8. Workspace isolation (R-204)

- Each user profile has its own database, file store and keychain namespace.
- No cross-workspace queries; workspace id checked in the services layer.

## 9. Encryption at rest (open decision)

Options: SQLCipher for the database (adds a native dependency and key management), relying on
OS disk encryption (BitLocker/Android FBE) with clear guidance, or encrypting only sensitive
columns. Decision needed before the desktop release (ADR to be written).

## 10. Voice and microphone (R-153)

Push-to-talk only at first; the browser/OS permission prompt plus an in-app explanation; a visible
recording indicator with text; audio is processed locally and deleted after transcription
unless the user chooses to keep it.

## 11. Cross-device communication (future, R-211)

End-to-end encryption with device keys, explicit pairing (QR code), no plaintext on any relay,
forward secrecy, and revocation of lost devices. Protocol to be chosen in the sync phase.
**Proposed design: ADR-0017** (Noise XXpsk3 pairing from a QR, Noise KK sessions, HPKE-sealed bundles and relay envelopes,
X25519 device keys in Credential Manager / Android Keystore, deny-by-default sync registry, threat model in its section 8).
It adds one exception to section 3: a default-off LAN sync socket on the desktop that speaks only Noise and never serves
`/api/v1`. Needs `security-reviewer` review before implementation phase S1.

## 12. Development security (ASTA Studio)

- Claude Code permission rules deny reading `.env`, secrets, `.data/` and user-data folders,
  and block bypass-permissions mode (`docs/DEVELOPMENT_AGENTS.md`).
- No production credentials on the development machine's repo path.
- Dependencies are reviewed for license and maintenance before installation (`docs/DEPENDENCIES.md`);
  lockfiles are committed; automated vulnerability scanning (npm audit / pip-audit) in CI.

## 13. Vulnerability handling

A `SECURITY` contact and disclosure policy will be published before the first public release.
