# Phone version: where we are, and how it differs from desktop

Written 2026-12-15 by the Phone session; **updated the same day after the phone rebuild** with all of Desktop's changes
(HEAD `1c2c377`) and with ASTA hidden in the Android app (owner decision: ASTA is on hold for the phone version).
Checked against the code in `D:\Time Manger`, branch `feature/phase-2-backend`.

## Step 1 — Where the phone version is right now

### The one thing to know first
**The phone app still cannot work on its own.** It is an Android app (Capacitor) that shows the same web app as the desktop.
The backend (tasks, calendar, documents) is the same Python server as on desktop. It was meant to run
*inside* the phone (Chaquopy, ADR-0016), but that is **blocked**: one required package (`pydantic-core`, needed by FastAPI)
has no Android build. The standalone APK therefore contains only a stub backend, and it opens on "Backend not running".

**Every phone test so far, including today's,** ran on the **emulator only**, with the app's WebView pointed at the laptop's
dev server through `adb reverse`. The phone showed the **laptop's** data and used the **laptop's** backend (a separate test
data folder, never the owner's data). On a real phone away from the laptop, the APK opens but shows no data.

Fixing this is still the biggest open decision, ADR-0016 "Decision 6":
- **D1:** build the missing Android packages on a Linux builder (needs owner approval for the NDK / Rust targets).
- **B:** a "thin client" that talks to the home computer over the network.

### Rebuilt 2026-12-15 with everything from Desktop

The phone app now contains all of Desktop's committed work up to `1c2c377`, including:
- the new Tasks day board;
- task–event links;
- category colors;
- Home design A;
- the app color from the current event;
- the calendar from 6:00;
- Notes and Analytics folded into Home.

**APKs** (debug, version `0.1.0-spike`, built 2026-12-15 14:33–14:35, not in git; `build/` is ignored), all in
`apps/mobile/android/app/build/tm-apk/`:

| File | For | Size | What it opens |
|---|---|---|---|
| `time-manger-x86_64-laptop-debug.apk` | Emulator (`Flip_Demo`) | 37.7 MB | The laptop's dev server (needs `adb reverse tcp:5173 tcp:5173`, `pnpm api` and `pnpm dev`) |
| `time-manger-arm64-v8a-laptop-debug.apk` | **Real Flip 8** over USB | 37.5 MB | Same, over USB. Not installed on a real phone yet |
| `time-manger-x86_64-standalone-debug.apk` | Emulator | 37.7 MB | The pages built into the app; "Backend not running" (no backend in the phone) |
| `time-manger-arm64-v8a-standalone-debug.apk` | Real Flip 8 | 37.5 MB | Same; "Backend not running" |

The APKs went from 66 MB to about 37.5 MB because the on-hold on-device AI library (LiteRT-LM) is no longer built in
(see "ASTA on hold" below).

### What works on the phone app today (emulator pass 2026-12-15, connected to the laptop backend)

Emulator `Flip_Demo`: Android 17, 1080 × 2520, 411 × 912 CSS px. Time zone set to Asia/Jerusalem, the owner's zone.
Screenshots: `docs/phone/phone-pass-2026-12-15/` (P1–P9). Code commit: `20e5c48`.

| Area | Result | What was checked |
|---|---|---|
| ASTA hidden in the Android app | ✅ | No ASTA button or sheet on any screen. No "AI and memory" tab or "What ASTA knows" card in Settings. Setup has 5 steps (no AI step). The on-device AI plugin is not in the build. Desktop unchanged (P1, P6) |
| **Tasks day board** | ✅ | Day strip (Today, Wed 16 …), one column with To do / In progress / Done tabs and counts. **Overdue** strip ("Missed", "Do today") and **No date** strip (side-scrolling) shown on Today. Tasks only on their own day (Call the bank on Wed 16). Category and priority filters, task "More actions" menu (P4, P5) |
| **Task–event links** | ✅ | New task → **Link to event** → picker (7 / 30 days / 3 months, search "Exam" finds "Exam prep group") → linked card with Due "When the event ends", "Remind me if it isn't done", "Take the event's category". The saved task shows the "Exam prep group · Thu, Dec 17" chip. The event shows **Get ready** "0 of 1 done" in its dialog, in the calendar list (0/1 badge) and in the Now card (P3, P4, P5) |
| **Category colors** | ✅ | Calendar list dots and category names, colored blocks in day/week/month, category chips on tasks and the Overdue item. Category pickers (chips) in New task and New event. Settings → General → Categories (order, edit, colors, icons) (P2, P3, P8) |
| **New Home** | ✅ | Now card (current event, time left, Get ready list, "Open in the calendar"), Next card with "0/1 ready", Today's key tasks, Quick add, **This week** tile with **More numbers** (expands in place), **Quick note** (saved "Phone quick note"; it appears in the recent notes list), Since your last visit (P1) |
| **Whole-app color** | ✅ | During "Algorithms lecture" (Study) the accent, buttons, Now card and wallpaper glow turn Study purple. The calm blue shows when no event is running |
| **Calendar from 6:00** | ✅ | Day and week grids start at 6am. The **Before 6:00** strip lists "Morning run 05:00" and opens it on tap. The default phone view is still the week list (P2) |
| Notes and Analytics removed | ✅ | The **More** menu now only has Settings. No dead links. Old `/notes` and `/analytics` addresses open Home (P6) |
| Documents: all 8 file types through the real Android file picker | ✅ | pdf, docx, xlsx, pptx, ics, txt, md, Telegram json. Each upload reached the backend (201). pdf and json created new "To review" proposals. The other six were reported "1 duplicate skipped", because the same files were imported in the 12-12 pass and the server recognised them by content (P8) |
| "To review" list (Add / Not needed / Save as note) | ✅ | Shown at the top of Settings → Documents (7 waiting) |
| Export to the phone's Downloads | ✅ | "Export data (zip)" → `time-manger-export-2026-12-15.zip` (39.9 KB) appeared in `/sdcard/Download`. The memory export was in the AI tab, which is hidden on the phone now |
| Hebrew right-to-left | ✅ | Home, Tasks, Calendar list, the event picker: `dir=rtl`, nothing wider than the screen, 24-hour times (P7) |
| Android Back button | ✅ (fixed today) | Settings → Tasks → Calendar → Home, then it leaves the app. **New:** an open dialog, the More menu or a task menu closes first. Before the fix, Back left the page with a dialog open and lost what was typed |
| Share to Time Manger from other apps | ⚠️ text only verified | Earlier spike (ADR-0016). Files not verified end to end. Not re-tested today |
| **ASTA** | ⏸ **on hold**: hidden in the phone version (owner, 2026-12-15) | Not a gap or a to-do for this version. See "ASTA on hold" |
| Reminders as phone notifications | ❌ not connected | A native reminder plugin exists (`LocalRemindersPlugin`), but the web app never calls it. Reminders show only in the in-app bell while the app is open |
| Microphone / voice | ❌ | No `RECORD_AUDIO` permission or WebView mic flow yet (only needed later for voice quick-add on the cover screen) |

**Fixed in this pass (phone-only):**
1. **Android Back with a dialog or menu open** now closes it first (`MainActivity.java`).
2. **Calendar list times** took three lines ("5:00am / - / 5:45am"); they now take two.
3. **Week-view day headers** ran into each other ("Mon12/14Tue12/15"); they now wrap ("Mon" / "12/14").

Fixes 2 and 3 are two small rules in the shared `styles.css`, inside the existing phone-only `max-width: 767px` block
(decision P-22). Screenshot P9 shows before and after.

**Emulator vs real phone:** everything above was tested on the emulator only. **Nothing has run on a real Galaxy Z Flip 8**
(or any real phone). Still unknown on a real phone:
- whether the arm64 APK installs and runs (it was built today but never installed);
- Samsung's cover screen;
- notifications and permissions.

### ASTA on hold: what was done in the phone build

The owner decided ASTA is **not included in the phone version for now**. As of 2026-12-15 it is **hidden in the Android app
only**; nothing was deleted, and the prototype's docs stay (`docs/phone/asta-on-phone-study.md`, `docs/phone/asta-prototype/`,
decisions P-8 to P-17). Desktop and the website keep ASTA.

| Piece | In the phone build now | How |
|---|---|---|
| ASTA button and full-screen ASTA sheet | **Hidden** | `Shell.tsx` renders `<Asta />` only when `astaShown()` |
| Settings → AI and memory tab: on-device test card (`PhoneAiCard`), AI model status, ASTA memory | **Hidden** (whole tab) | `SettingsPage.tsx` leaves the `ai` section out. A link to `?section=ai` (or the old `/memory`) opens Profile |
| "What ASTA knows" card in Settings → Profile | **Hidden** | `SettingsPage.tsx` |
| AI step in first-run setup | **Skipped** (5 steps instead of 6); the finish page doesn't list an AI choice | `OnboardingPage.tsx` + `stepAfter(…, hidden)` in `lib/onboarding.ts` |
| On-device model plugin (`LocalAiPlugin`, Gemma 4 E2B on LiteRT-LM) | **Not built in** | Moved to `apps/mobile/android/app/src/localai/` (test in `src/localaiTest/`). Built in again with `-PtmLocalAi=true`. `MainActivity` registers it only if it is in the build |
| LiteRT-LM library (~24.5 MB of native code per CPU type) | **Not in the APK** | Dependency line only with `-PtmLocalAi=true`. The Kotlin Gradle plugin stays at 2.4.21 (harmless) |
| `AiProbe` device check | In the build, unused | Kept, small |
| The 2.6 GB model | Never in the APK or git | Nothing to do |

**The one switch:** `ASTA_ON_PHONE` in `apps/web/src/lib/phoneApp.ts`. The Android app is recognised by the Capacitor
bridge or by the `TimeMangerAndroid` user-agent tag that `apps/mobile/capacitor.config.json` adds (decisions P-18 to P-20).

**Not touched:**
- The document-reading AI (the "To review" proposals) runs in the backend and is not ASTA.
- On the cover screen, design 5's mic becomes **voice quick-add only**.

**Small leftovers** (text only, low priority):
- The Documents page can say "Turn on ASTA to also read sentences" when nothing was found.
- The Settings → Setup guide card mentions "AI choice".

Both name something the phone no longer shows.

### Cover-screen widgets (designs 2 Agenda strip, 3 Tasks first, 5 Widget grid)

| Piece | Status |
|---|---|
| 5 designs at the real 948 × 1048 size | ✅ done (`docs/phone/cover-screen/`); owner picked 2, 3 and 5 |
| Research and build plan | ✅ done (`docs/phone/cover-screen-research.md`, commit `65523d6`) |
| Step 1: proof on a real Flip 8 (does Samsung's `sub_screen` widget flag still work on One UI 9?) | ❌ not started. Needs a real Flip 8 or Samsung Remote Test Lab (the owner must sign in) |
| Steps 2–7: data snapshot, the three widgets, quick-add screen + voice, real-phone pass | ❌ not started (about 10–12 working days; the optional "ask ASTA" part of step 6 drops out while ASTA is on hold) |
| Blocker shared with the main app | The widgets show the data of the last time the app ran. Without a backend on the phone (above), that only happens while connected to the laptop |

### Known bugs and open risks

**Bugs (known, not fixed):**
1. Rule-based extraction from documents drops the time: "due … at 12:00" becomes a 23:59 deadline.
2. The same deadline from one document can be added twice (as an event from the event finder and as a task from "To review").
3. The task-date bug the Desktop session is investigating (not touched by the phone session).
4. In the standalone APK, the "Backend not running … pnpm api" message is desktop-developer text. On the phone it should
   say the on-device core is missing.
5. In the standalone APK, file uploads use `XMLHttpRequest`, which the phone's native request bridge does not cover
   (ADR-0016). Only matters once the backend runs on the phone.
6. Month view on a phone is cramped (short labels such as "Morni 5a"). The phone opens on the week list, so this only
   shows when someone picks Month.

**Risks:**
- **No backend on the phone** (above): the biggest one. Without it, a phone away from the laptop has no data.
- **Never run on a real phone:** the arm64 APK exists but has not been installed on a Flip 8.
- **Samsung cover widgets:** the developer guide dates from the Flip 5. On the Flip 8 it may need a different route.
- **Shared code drift:** Desktop changes the shared web code every day. The phone app gets those changes only after a
  rebuild, and phone-only layout can break without anyone seeing it, because no automated test runs inside the Android
  app.
- **No release build:** debug key only, no signing, no Play policy review (notification access).

### How the phone app is built and installed

- **Built from:** `apps/mobile`.
  1. `pnpm --filter @time-manger/web build` builds the web app into `apps/web/dist`.
  2. `pnpm --filter @time-manger/mobile sync` (`cap sync android`) copies it into the Android project.
  3. `node apps/mobile/scripts/build-apk.mjs --abis x86_64` (emulator) or `--abis arm64-v8a` (real phones) makes a debug APK.
     Add `-PtmLocalAi=true` only to bring the on-hold on-device ASTA prototype back.
  4. For the laptop-connected builds, the generated `android/app/src/main/assets/capacitor.config.json` gets
     `server.url = http://127.0.0.1:5173` before step 3 (debug builds allow plain http to it). `cap sync` removes it again.
- **Needs on the laptop:** JDK 21, the Android SDK, and a Python 3.13 for Chaquopy. No new downloads were needed today.
- **Install:** `adb install -r <apk>` on the emulator or a USB-connected phone.
  - To see real data with a laptop build, start the laptop backend (`pnpm api`) and the dev server (`pnpm dev`), then run
    `adb reverse tcp:5173 tcp:5173`.
  - This is a developer setup, not something the owner can use on their own.
  - On a real Flip 8, USB debugging must be turned on first.

### Update 2026-12-17: pre-install test
A full test before installing on the owner's Flip 8 is in `pre-install-qa.md` (verdict: safe to install, with limits), with a
10-minute real-phone check in `real-phone-checklist.md`. Since then:
- the laptop builds are served by `node apps/mobile/scripts/laptop-server.mjs` (the built web app) instead of `pnpm dev`;
- there is a release-like APK (`time-manger-arm64-v8a-laptop-release-like.apk`, recommended for the phone);
- first-run setup has 4 steps in the Android app (the Permissions step is hidden there too).

## Step 2 — Desktop version vs phone version

Both run **the same web app** (`apps/web`, React) and talk to **the same backend API** (`backend/`, FastAPI + SQLite).
The desktop wraps them in a Windows window (Tauri, `apps/desktop`). The phone wraps the web app in an Android app
(Capacitor, `apps/mobile`).

| Topic | Desktop (Windows app / website) | Phone (Android app) | Notes |
|---|---|---|---|
| **Code** | `apps/web` + `apps/desktop` (Rust shell, starts the backend as a bundled program) | `apps/web` + `apps/mobile` (Kotlin/Java: Back button, file save, reminders, notification capture, share target, AI probe, Python core stub) | About 95% of the screens are shared code. Phone-only code is in `apps/mobile` plus a few phone checks in the web code (`lib/phoneApp.ts`, `lib/download.ts`) |
| **Screens** | Home, Calendar, Tasks, Settings (Profile, General, Connections, Documents, AI and memory, Data and privacy, About), ASTA panel, onboarding (6 steps) | Home, Calendar, Tasks, Settings **without AI and memory**, onboarding (**5 steps**, no AI step); **no ASTA panel** | Same build since 2026-12-15 (`1c2c377`). Notes and Analytics are now part of Home on both |
| **Navigation** | Floating glass side menu | Floating glass **bottom tab bar** (Home, Calendar, Tasks + More → Settings) | Chosen by screen width (< 768 px = phone layout), so the website on a narrow window looks like the phone |
| **Calendar** | Opens in the week grid, 06:00–24:00 with a "Before 6:00" strip | Opens in the **week list**; Day/Week grids also from 06:00 with the same strip | Same code. Category colors on both. Phone CSS: shorter list times, wrapped week headers |
| **Tasks** | Day board with all columns side by side; drag between them | Same day board as **one column with tabs** (To do / In progress / Done) and counts; Overdue and No date strips on Today | Same code, chosen by width. Re-checked on the phone 2026-12-15 |
| **Task–event links** | Link to event, picker, Get ready checklist | Same | Re-checked on the phone |
| **Home** | Design A: Now card, Next, key tasks, Quick add, This week + More numbers, Quick note | Same | Re-checked on the phone |
| **App color** | Follows the current event's category | Same | Shared |
| **Page headers** | Title + intro text | Intro text hidden on Calendar, Tasks, Settings | Space |
| **Where data is stored** | SQLite on the computer (`time-manger.db` in the app's data folder), backend started by the desktop app | **Nowhere on the phone yet.** In tests the phone uses the laptop's backend and database. The planned in-phone database (Chaquopy) is blocked | No sync exists. It's one database, on the laptop. Two databases (phone + computer) would need a sync design that does not exist yet |
| **How it reaches the backend** | The desktop shell proxies `/api/v1` to the local backend and adds the secret token | Laptop builds: WebView opened at the laptop's dev server via `adb reverse` (USB/emulator). Standalone builds: a native bridge to the in-process Python core, which is a stub today | The standalone path answers "core unavailable" |
| **ASTA** | Chat with the laptop's local model (Ollama, `qwen3.5:4b`), tools to add/change tasks and events with confirmation, memory | ⏸ **On hold: hidden in the phone app** since 2026-12-15 (owner). The prototype code is kept and is not built in | ASTA is desktop-only for now |
| **Documents and files** | Upload through the browser file dialog; export downloads in the browser | Android file picker (all 8 types re-checked); data export goes to **Downloads** through a native plugin (the WebView ignores normal downloads); share from other apps into Time Manger | Phone-only: share target, Downloads saving |
| **Back button** | — | Android Back closes an open dialog or menu first, then goes back a screen | Phone-only |
| **Notifications / reminders** | In-app reminder bell; onboarding asks for browser notification permission | In-app bell only. The native Android reminder plugin exists but is not called by the web app. Opt-in notification capture (read other apps' notifications) exists, off by default | Neither has real system notifications wired end to end |
| **Voice** | Speech-to-text through the backend (Whisper, when configured) | ❌ no microphone permission yet | — |
| **Cover screen (Flip 8)** | — | Designs + research done, nothing built | Phone-only |
| **AI device check** | Hardware check in onboarding (backend) | `AiProbe` plugin built in but unused while ASTA is on hold | Phone-only |
| **Look** | Clear glass (design A) at every size | Same glass | Shared CSS |
| **Languages** | English, Hebrew, Arabic, right-to-left | Same | Hebrew re-checked 2026-12-15 |
| **Packaging** | Windows installer (Tauri + PyInstaller sidecar) | Debug APKs only: x86_64 (emulator) and **arm64-v8a (Flip 8)**, about 37.5 MB each, laptop-connected and standalone; no signing | arm64 never installed on a real phone |
| **Tests** | Web unit tests, Playwright browser tests (desktop and phone viewport), backend tests | Kotlin unit tests (35; the 9 on-device AI tests run only with `-PtmLocalAi=true`), web unit tests (157), manual emulator passes | No automated test runs inside the Android app |

### Exists on one but not the other
- **Desktop only:**
  - a working backend and database;
  - **ASTA** (hidden on the phone while on hold), with its AI and memory settings and its setup step;
  - voice input;
  - the Windows installer.
- **Phone only:**
  - Android Back button (closes dialogs first);
  - share from other apps;
  - saving exports to Downloads;
  - notification capture (off by default);
  - native reminder scheduling (not connected yet);
  - the cover-screen designs;
  - the on-device ASTA prototype (on hold: code kept, not built in).

## What is still open (phone)
1. **No backend on the phone** (ADR-0016 Decision 6: D1 or B). This is the owner's decision.
2. **First run on a real Flip 8:** install `time-manger-arm64-v8a-laptop-debug.apk` over USB with `adb reverse`.
3. **Cover-screen widgets:** step 1 proof on a real Flip 8 or Samsung Remote Test Lab.
4. **Reminders as phone notifications:** connect the web reminders to `LocalRemindersPlugin`.
5. **Small text leftovers** that mention ASTA or AI on the phone (Documents "Turn on ASTA…", Setup guide card).
6. **Month view** on a phone is cramped (it opens on the list by default).
7. **Share from other apps:** check files end to end.
