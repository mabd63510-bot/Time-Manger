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
| P-12 | Build uses the Kotlin Gradle plugin 2.4.21 (not AGP 9.4's built-in 2.2.10) | LiteRT-LM 0.20.1 is compiled with Kotlin 2.4; 2.2 cannot read it | Remove the classpath line and use LiteRT-LM 0.16.1 (Kotlin 2.2), if it reads Gemma 4 |
| P-13 | The model is downloaded inside the app with Android's DownloadManager: Wi-Fi only, URL pinned to one Hugging Face commit, size + SHA-256 checked, saved in the app's own folder (deleted when the app is uninstalled) | 2.6 GB cannot go in the APK; a pinned, checked download cannot be swapped; no storage permission needed | Play "AI packs" or a "choose file" button |
| P-14 | The prototype is a test card in Settings → AI and memory, shown only inside the Android app; ASTA's chat panel is not switched yet | Proves the model runs and measures it without touching ASTA's tested desktop flow | Delete `PhoneAiCard` from `SettingsPage.tsx` |
| P-15 | GPU first on real phones, CPU only on the emulator, CPU as fallback; 4,096-token context, answers up to 400 tokens | The emulator has no OpenCL; the small context keeps memory low next to the 2.6 GB model | `LocalAiRules.backendOrder`, `CONTEXT_TOKENS` |
| P-16 | ASTA's on-device instructions ask for plain text (no Markdown) in the app language | The first answers showed raw `**` symbols | `astaSystemPrompt` in `apps/web/src/lib/localAi.ts` |
| P-17 | The downloaded model stays outside git: `D:\TimeMangerModels\litert\` on the laptop, the app's private folder on the phone | CLAUDE.md: never commit model weights | — |
