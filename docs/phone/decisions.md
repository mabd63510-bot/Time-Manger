# Phone version — decisions log

Decisions the phone session made on its own while the owner was away (2026-12-12), so the owner can review or reverse them.

| # | Decision | Why | Reverse by |
|---|---|---|---|
| P-1 | Test on a throw-away backend (separate data folder, port 8775), never on the owner's dev data | CLAUDE.md: never read real user data; testing presses data-changing buttons | — |
| P-2 | Real repo is `D:\Time Manger`, not `D:\Projects\Time Manger` (that folder only has an old `backend` copy and no git) | The task named the wrong folder | — |
| P-3 | Documents fix: bring back a small **"To review"** list (pending AI Inbox items) at the top of Settings → Documents and Settings → Connections, with Add / Not needed / Save as note. Not the old full Inbox page | The Inbox page was removed in commit 18e0a32, so every import's proposals were stuck with no way to see them. A short list fits the phone; hidden when empty | Remove `<ReviewInbox />` from `SettingsPage.tsx` |
| P-4 | "Not needed" dismisses without a confirm dialog | It only marks the proposal rejected (nothing is deleted); a confirm per item is slow on a phone | Add a `ConfirmDialog` in `ReviewInbox.tsx` |
| P-5 | One small edit in `DocumentsPage.tsx` (another session's file): after an import, call the existing `notifyDataChanged()` so the review list (and other screens) refresh | Smallest way to refresh; replaces two `reload()` calls with the app-wide signal that already reloads them | Revert the 3 lines |
| P-6 | Exports on Android go to Downloads through a new native plugin `FileSave` (MediaStore, no storage permission) | The Android WebView ignores blob downloads: "Export downloaded" showed but no file was saved | Remove the plugin; `downloadBlob` falls back to the browser way |
| P-7 | Settings tab row scrolls the selected tab into view on phones | Opening "AI and memory" from a link left the selected tab off-screen | Remove the effect in `SettingsPage.tsx` |
| P-8 | ASTA on the phone: **Gemma 4 E2B on LiteRT-LM** primary; Gemini Nano, then the home computer, as fallbacks | Hebrew/Arabic, free, offline, fits 12 GB RAM; details in `asta-on-phone-study.md` | Owner decision |
| P-9 | No LiteRT-LM / ML Kit dependency added and no model downloaded; only a device-capability probe (`AiProbe`) built | CLAUDE.md rule 10 needs owner approval for both | Owner approves `asta-on-phone-study.md` §5 |
| P-10 | Cover-screen designs assume the cameras cut into the bottom-left of the screen, as on the Flip 7 | Samsung has not published a Flip 8 cutout drawing | Re-render from `cover-screen/cover-designs.html` |
| P-11 | Committed locally (4 commits on `feature/phase-2-backend`), not pushed. Only my own changes are staged, hunk by hunk; the glass files (`styles.css`, `Shell.tsx`, `Asta.tsx`, `OnboardingPage.tsx`) stay uncommitted because the Desktop session has built its desktop glass into the same lines | The Manager relayed the owner: "commit localy that i can see in my pc" | `git reset --soft HEAD~4` (keeps the changes) |
