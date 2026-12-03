# Time Manger — Information Sources and Integrations

Status: Draft v0.1. Planned designs; no adapter exists yet. Access methods and API terms
must be re-verified with each provider's current documentation before implementation.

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
