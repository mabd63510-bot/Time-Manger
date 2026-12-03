---
name: add-integration
description: Workflow to add or change a Time Manger information source adapter (file type, iCalendar, URL, Moodle, Google, Microsoft, Notion, Telegram, WhatsApp import, Android share or notifications, or a custom source) using the adapter contract, authorized access only, provenance, dedupe and the AI Inbox.
argument-hint: "[source name]"
---

# Add an integration

Source: $ARGUMENTS

Reference: `docs/INTEGRATIONS.md`, `docs/ARCHITECTURE.md` §8, `docs/SECURITY.md` §4–§6, ADR-0008.
Usually delegate the implementation to `integration-engineer`.

## 1. Research (verify current facts)
- Read the provider's current official documentation (APIs and terms change).
- Decide the access method: official API, iCal/export, share intent, or manual import.
- **Not allowed:** unofficial clients that break terms (for example for personal WhatsApp),
  scraping behind logins, assuming unrestricted access to files or accounts.
- Note costs or verification requirements (for example Google restricted scopes).
- Update the source's row in `docs/INTEGRATIONS.md`.

## 2. Design
- Adapter metadata: id, capabilities, auth type, **required permissions shown to the user**.
- Minimal, read-only scopes first. OAuth 2.0 + PKCE for installed apps.
- Mapping to `SourceItem`: source account, **external id, original timestamp, import timestamp,
  content hash, processing status**.
- Dedupe key: `(adapter, external_id)` plus content hash.
- Fallback when direct sync is unavailable (R-124).

## 3. Implement
- Implement the adapter contract; register it; credentials only in the OS keychain.
- Parsers with size/time limits; SSRF-safe fetching; no macro execution.
- Output goes to the AI Inbox (or direct import only for explicit non-AI user imports such as `.ics`).

## 4. Test
- Contract tests, synthetic fixtures, mocked HTTP, import-twice dedupe test, injection samples
  arrive as data only, disconnect + delete-imported-data test.

## 5. Review and document
- `security-reviewer` review is required for any new source.
- Update `docs/INTEGRATIONS.md`, `docs/DEPENDENCIES.md` (new libraries), `CHANGELOG.md`, `docs/PROGRESS.md`.
- Report with the integration-engineer report format.
