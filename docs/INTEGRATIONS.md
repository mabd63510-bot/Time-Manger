# Time Manger — Information Sources and Integrations

Status: Draft v0.2. File and URL adapters exist (section 5); the OAuth/token connectors are
interfaces only and report `needs_credentials`. Access methods and API terms must be re-verified
with each provider's current documentation before implementation.

## 1. Adapter architecture (R-120)

All sources implement one adapter contract and feed the same pipeline
(`docs/ARCHITECTURE.md` §8). The application is not built around any single source.

```
Adapter
  id, display_name, version
  capabilities: {pull_sync, push_webhook, file_import, share_target, two_way}
  auth_type: none | oauth2_pkce | api_token | local_permission
  required_permissions: [...]      # shown to the user before connecting
  connect() / disconnect()         # disconnect can delete imported data
  sync(cursor) -> SourceItems      # incremental, resumable
  import(payload) -> SourceItems   # files, pasted text, shares
```

Every `SourceItem` stores: **source (adapter + account), external id, original timestamp, import
timestamp, content hash, processing status** (R-125). Dedupe on `(adapter, external_id)` and
`content_hash` (R-133).

## 2. Source catalog (R-121)

| # | Source | Access method (planned) | Auth | Fallback when no direct sync | Phase |
|---|---|---|---|---|---|
| 1 | Manual task creation | UI forms | — | — | 4 |
| 2 | Direct ASTA conversations | Chat → tools → inbox | — | — | 7 |
| 3 | Personal notes | Notes screen; extraction on request | — | — | 6 |
| 4 | Pasted text | Paste box → parser → inbox | — | — | 6 |
| 5 | Clipboard (with permission) | Async Clipboard API on user action; desktop native later | Browser/OS permission | Manual paste | 6 |
| 6 | User-selected files | File picker / drag-drop | User selection | — | 6 |
| 7 | Authorized folders | File System Access API (Chromium) now; native watcher in desktop app | Explicit folder grant | Manual file import | 6 / 15 |
| 8 | PDF | Text extraction (pypdf); OCR fallback for scans | — | — | 6 |
| 9 | Word (.docx) | python-docx | — | — | 6 |
| 10 | Excel (.xlsx) | openpyxl (no formula/macro execution) | — | CSV import | 6 |
| 11 | PowerPoint (.pptx) | python-pptx | — | — | 6 |
| 12 | Text and Markdown | Direct | — | — | 6 |
| 13 | Screenshots | Vision model (Qwen3-VL) or OCR | — | — | 12 |
| 14 | Images | Vision model / OCR | — | — | 12 |
| 15 | Scanned documents | OCR (Tesseract) or vision model | — | — | 12 |
| 16 | Audio recordings | whisper.cpp transcription → extraction | — | — | 10 / 12 |
| 17 | Voice notes | Push-to-talk recording → STT | Microphone permission | — | 10 |
| 18 | Websites and URLs | Server-side fetch with SSRF protection; readability extraction | — | Paste page text | 12 |
| 19 | iCalendar feeds | `.ics` file import and subscribed URL polling (RFC 5545) | Secret URL treated as credential | File import | 6 |
| 20 | Moodle | (a) Moodle calendar iCal export URL; (b) Moodle Web Services REST with a user token if the site enables it | Token / secret URL | iCal export, file import | 12 |
| 21 | University systems | Per-institution adapters only through official APIs, iCal or exports | Varies | File/iCal import | 12+ |
| 22 | Google Calendar | Google Calendar API, OAuth 2.0 PKCE, read-only scope first | OAuth | iCal secret URL | 12 |
| 23 | Gmail | Gmail API, OAuth; **restricted scopes need Google verification and a security assessment for public distribution** | OAuth | Forward to a local import / .eml upload | 12 |
| 24 | Outlook (mail + calendar) | Microsoft Graph, MSAL public client, delegated read scopes | OAuth | .ics / .eml import | 12 |
| 25 | WhatsApp | **No official API for reading personal chats.** Business Platform only covers business accounts. Unofficial clients violate the terms and are not used. | — | **Chat export (.txt/.zip) import**; Android share-to-app; authorized Android notifications | 12 / 16 |
| 26 | Telegram | (a) Bot API: user forwards messages to the user's own bot; (b) Telegram Desktop JSON export import; (c) user API (TDLib) evaluated later against terms | Bot token / export | Export import | 12 |
| 27 | Google Drive | Drive API with `drive.file` (per-file picker) scope preferred | OAuth | Manual download + file import | 12 |
| 28 | OneDrive | Microsoft Graph Files, delegated scopes, file picker | OAuth | File import | 12 |
| 29 | Notion | Notion public integration (OAuth); user shares chosen pages | OAuth | Markdown export import | 12 |
| 30 | Android file sharing | Android share intent (`ACTION_SEND`) via Capacitor/Kotlin | OS | — | 16 |
| 31 | Authorized Android notifications | `NotificationListenerService` with explicit user grant; app filter list; Play policy review | Special OS permission | Share intent | 16 |
| 32 | Future custom integrations | Adapter SDK + plugin manifest (permissions declared) | Declared | — | later |

## 3. Rules for every integration

1. Only supported, official or user-authorized access (R-122). No scraping behind logins or
   unofficial clients that break terms (R-123).
2. Show the permissions and data accessed before connecting; least scopes; read-only by default.
3. Credentials in the OS keychain only (SECURITY §4).
4. All imported content is untrusted (SECURITY §5).
5. Disconnect offers "keep imported items" or "delete everything from this source".
6. Rate-limit and back off; resumable sync cursors; clear error states in the Integrations screen.
7. Nothing is applied to the calendar or tasks without passing through the AI Inbox or explicit
   user action, except non-AI imports the user directly requests (for example importing an `.ics`).

## 4. Commercial distribution notes

- Google OAuth apps using sensitive or restricted scopes need verification; Gmail restricted
  scopes need an annual security assessment, which costs money. Consider starting with Calendar
  read-only and `drive.file`.
- Microsoft apps need a registered public client; publisher verification recommended.
- Moodle web-service availability depends on each institution's configuration.
- WhatsApp and Telegram terms must be reviewed before any automated method.

## 5. Implemented in Phase 12 (no owner credentials needed)

Everything below goes through the AI Inbox: imported content is untrusted data and nothing becomes a
task, event or note without approval. Untrusted parsers run in the sandbox child process
(`app/ingestion/sandbox.py`). Not verified against any live provider: all tests use a mocked
resolver/transport and synthetic files.

| Source | Adapter id | How | Notes |
|---|---|---|---|
| iCalendar feed | `ics_feed` | `POST /integrations/feeds` (https or `webcal://`), `POST .../{id}/refresh`, background poll | Events become **inbox proposals**, never events. Dedupe key `UID#SEQUENCE` (a new SEQUENCE is offered again). Past events skipped. ETag / Last-Modified conditional GET; identical bytes are not re-parsed. Back-off on failure (interval x2^n, max 24 h). Pause/resume, rename, delete (optionally with imported items, `confirm=true`). |
| Web page | `url_page` | `POST /imports/url` | Single page to readable text with lxml (scripts, styles, forms, hidden elements, comments dropped; no network, no entity expansion) in the sandbox child. Text pages kept as-is. Dedupe on the extracted text. Query string is never stored or shown. |
| WhatsApp chat export | `whatsapp_chat` | `.txt` upload (routed by content) | Android and iOS layouts, 12/24 h, day/month order detected (warning `date_order_ambiguous` if unknowable). One item per ISO week of a chat; system messages and media placeholders dropped. `.zip` exports are not supported yet. |
| Telegram export | `telegram_json` | `.json` upload | Telegram Desktop `result.json`, single chat or full export. One item per chat per ISO week; service messages skipped. |
| Audio | `audio_wav` | `.wav` upload | 16 kHz mono 16-bit PCM only, transcribed locally by the configured STT (whisper.cpp via `app.ai.speech`), then handled like pasted text. Dedupe on the audio hash. mp3/m4a are not supported (no decoder is installed). Needs `TM_STT_PROVIDER=whisper_cpp`; otherwise 409 `stt_off`. |

### Feed addresses are credentials

A calendar address often embeds a secret token, so it is kept only in the OS keychain
(`keyring`, name `feed:<workspace_id>:<feed_id>`). SQLite stores the host name, a hash used to refuse duplicates, and the
ETag/Last-Modified validators. The address is never returned by the API, logged, audited or
exported; job labels use the feed's name (never its path). Deleting a feed or all data removes the
keychain entry. If no keychain is available, adding a feed fails with `secret_store_unavailable`.
`TM_SECRET_BACKEND=memory` keeps secrets in RAM only (tests, keychain-less machines).

Keychain hygiene (security review 2026-12-05): only a real OS backend (Windows Credential Manager,
macOS Keychain, Secret Service, KWallet) is accepted; a null/fail/plaintext backend reports
`unavailable` and refuses to store anything. `GET /integrations` returns `secret_store`
(`os_keychain`, `memory` or `unavailable`); `memory` logs a warning and is refused in packaged
builds. The keychain cannot be listed, so an index entry per workspace (`feed-index:<workspace>`)
records the secrets the app wrote. At start, and after a restore, orphaned secrets are deleted; a
deletion the keychain refuses is remembered by name in `<data dir>/secret-tombstones.json` (names
only) and retried at the next start. Delete-all and feed delete report it (`secrets_not_removed`,
`secret_removed`). A failed subscribe removes the secret it wrote. The duplicate-feed fingerprint
(`calendar_feeds.url_hash`) is an HMAC-SHA256 with a per-install key kept in the keychain.

### Feed behaviour added by the review

- Dedupe is per feed (`<source id>:<UID>#<SEQUENCE>`), so two feeds with the same UID do not hide
  each other. A new SEQUENCE rejects (audited, `superseded_by`) older proposals of the same UID that
  are still pending. At most 1000 pending proposals per feed (`pending_limit_reached`).
- Manual refresh and subscribe share the import rate limit (429 `import_rate_limited`); the
  background poll does not use the user's budget.
- Restore and delete-all take a maintenance lock; the poller skips its pass while it is held, and a
  running pass stops after its current feed.
- Unsubscribing keeps the Source row (`status="unsubscribed"`) so imported items keep provenance
  and can still be deleted by source; "delete imported" removes the Source too.
- URL import stores only the host as the job/document label (a page path may carry a token); the
  page title becomes the item title.

### SSRF guard (`app/ingestion/netfetch.py`)

https only (`webcal(s)` rewritten); port 443; no `user:pass@`; no fragment; at most 1000 characters.
The host is resolved and **every** address must be a public unicast address (loopback, private,
link-local, CGNAT, multicast, reserved, unspecified, IPv4-mapped/NAT64/6to4/Teredo-wrapped private
addresses are refused; IP literals are checked as written). The connection goes to the checked
address (DNS pinning) with TLS verified against the host name. Redirects are followed by hand, at
most 3, each hop re-validated and re-resolved. 5 MB cap (declared and actual), 15 s total deadline
enforced on the socket (a watchdog shuts it down; a slow-drip server cannot extend it), name lookup
bounded to 5 s in a daemon thread, the canonical URL (after percent-encoding) at most 1000 characters,
IPv6 site-local `fec0::/10` and `192.88.99.0/24` refused,
`Accept-Encoding: identity`, no cookies, no proxy, no credentials sent. Stdlib only (`http.client`,
`ssl`); no new dependency.

### Connector status (`GET /integrations`)

| Connector | Status | Notes |
|---|---|---|
| Calendar feed, Web page, WhatsApp export, Telegram export | `ready` | No account needed. |
| Audio (WAV) | `ready` or `not_available` | Depends on the speech engine. |
| OCR (scans, images) | `not_available` | No OCR engine is installed (Tesseract not present, none added). Use a PDF with text or paste text. |
| Google Calendar (`calendar.readonly`), Microsoft Outlook (`Calendars.Read`, `offline_access`), Notion (pages shared with the integration), Moodle (user web-services token) | `needs_credentials` | Interface and required permissions only (`app/integrations/__init__.py`). `POST /integrations/{id}/connect` answers 409 `requires_owner_credentials`. The OAuth flows (PKCE, loopback redirect) are **not implemented**; tokens would go to the keychain only. Fallbacks: subscribe to the calendar's secret iCal address as a feed, or import `.ics` / Markdown exports. |

Provider documentation was not re-verified in this phase (no flow was built); re-check scopes,
verification requirements and terms before implementing any of them.

### Web-page text is not sanitised against prompt injection

`url_page` drops scripts, styles, forms controls and elements marked `hidden`, `aria-hidden` or with
an inline `display:none` / `visibility:hidden`, only to keep invisible boilerplate out of the
text. This is **not a prompt-injection control**: text hidden by a stylesheet class, positioning or
tiny fonts is still extracted. The protection is structural: all imported text is data, only
validated ASTA tools act, and nothing becomes a task or event without approval in the AI Inbox.
