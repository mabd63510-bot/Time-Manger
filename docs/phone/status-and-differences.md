# Phone version: where we are, and how it differs from desktop

Written 2026-12-15 by the Phone session, checked against the code in `D:\Time Manger`
(branch `feature/phase-2-backend`, HEAD `0c982df`, plus the Desktop session's uncommitted work in progress).

## Step 1 — Where the phone version is right now

### The one thing to know first
**The phone app cannot work on its own yet.** It is an Android app (Capacitor) that shows the same web app as the desktop.
The backend (tasks, calendar, documents, ASTA's chat) is the same Python server as on desktop. It was meant to run
*inside* the phone (Chaquopy, ADR-0016), but that is **blocked**: one required package (`pydantic-core`, needed by FastAPI)
has no Android build. The phone APK therefore contains only a stub backend, and its built-in screens say "Backend not running".

**Every phone test so far** pointed the app's WebView at the laptop's dev server through `adb reverse`, which works over
USB or with the emulator. So the phone was showing the **laptop's** data and using the **laptop's** backend. On a real phone
away from the laptop, today's APK would open but show no data.

Fixing this is the biggest open decision, ADR-0016 "Decision 6":
- **D1:** build the missing Android packages on a Linux builder (needs owner approval for the NDK / Rust targets).
- **B:** a "thin client" that talks to the home computer over the network.

### What works on the phone app today (tested on the emulator, connected to the laptop backend)

| Area | Status | How it was checked |
|---|---|---|
| Screens: Home, Calendar, Tasks, Settings, ASTA panel, onboarding, More menu | ✅ work | Every screen and control clicked on the `Flip_Demo` emulator (Android 17, 1080 × 2520), 2026-12-12 |
| Phone layout: bottom tab bar, calendar week list, one task column at a time with tabs, shorter headers, glass look | ✅ | Same pass. Hebrew and Arabic right-to-left checked |
| Android Back button goes back one screen | ✅ | Emulator |
| Documents: import any of the 8 file types through the Android file picker, paste text, search, view, delete, event finder | ✅ | Emulator, all 8 types |
| "To review" list for what imports propose (Add / Not needed / Save as note) | ✅ | Emulator and browser tests. This was the documents bug: the Inbox screen had been removed |
| Exports (data zip, memory) save to the phone's Downloads | ✅ | Emulator: both files appeared in `/sdcard/Download` |
| Share to Time Manger from other apps | ⚠️ text only verified | Earlier spike (ADR-0016). Files not verified end to end |
| **ASTA on the phone itself** (Gemma 4 E2B on LiteRT-LM) | ✅ works, as a test card | Settings → AI and memory → "AI on this phone (test)": in-app download (2.6 GB, Wi-Fi only, SHA-256 checked), start, ask. Emulator CPU only: first words in 1.5–3.8 s, a full plan in about 10 s, correct in English, Hebrew and Arabic. **Not wired into ASTA's chat panel yet** |
| ASTA's normal chat panel | ⚠️ only through the laptop | It uses the backend's AI (Ollama on the laptop). With the laptop's AI off it correctly shows "AI is off" |
| Reminders as phone notifications | ❌ not connected | A native reminder plugin exists (`LocalRemindersPlugin`), but the web app never calls it. Reminders show only in the in-app bell while the app is open |
| Microphone / voice | ❌ | No `RECORD_AUDIO` permission or WebView mic flow yet |

**Emulator vs real phone:** everything above was tested on the emulator only. **Nothing has run on a real Galaxy Z Flip 8**
(or any real phone). Still unknown on a real phone:
- the arm64 build;
- speed, heat and battery of the on-device model (a Flip 8 should be about 3× the emulator);
- Samsung's cover screen;
- notifications and permissions.

### Cover-screen widgets (designs 2 Agenda strip, 3 Tasks first, 5 Widget grid)

| Piece | Status |
|---|---|
| 5 designs at the real 948 × 1048 size | ✅ done (`docs/phone/cover-screen/`); owner picked 2, 3 and 5 |
| Research and build plan | ✅ done (`docs/phone/cover-screen-research.md`, commit `65523d6`) |
| Step 1: proof on a real Flip 8 (does Samsung's `sub_screen` widget flag still work on One UI 9?) | ❌ not started. Needs a real Flip 8 or Samsung Remote Test Lab (the owner must sign in) |
| Steps 2–7: data snapshot, the three widgets, quick-add screen + voice, real-phone pass | ❌ not started (about 10–12 working days) |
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
6. Copying the AI model to the phone with `adb push` into the app's shared folder does not work (Android hides it from the
   app). The in-app download works. For developers the copy goes through `run-as`.

**Risks:**
- **No backend on the phone** (above): the biggest one. Without it, a phone away from the laptop has no data.
- **Samsung cover widgets:** the developer guide dates from the Flip 5. On the Flip 8 it may need a different route.
- **On-device AI on a real phone:** untested on arm64. Memory next to other apps on 12 GB, heat, and the model staying
  loaded in the background are all unknown.
- **Shared code drift:** Desktop changes the shared web code every day. The phone app gets them only after a rebuild,
  and phone-only layout (task tabs, calendar list) can break without anyone seeing it, because there is no phone browser
  test for the newest screens.
- **No release build:** debug key only, no signing, no Play policy review (notification access).

### How the phone app is built and installed

- **Built from:** `apps/mobile`.
  1. `pnpm --filter @time-manger/web build` builds the web app into `apps/web/dist`.
  2. `pnpm --filter @time-manger/mobile sync` (`cap sync android`) copies it into the Android project.
  3. `node apps/mobile/scripts/build-apk.mjs --abis x86_64` (emulator) or `--abis arm64-v8a` (real phones) makes a debug APK.
- **Needs on the laptop:** JDK 21, the Android SDK, and a Python 3.13 for Chaquopy.
- **Latest APK:** `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`.
  - Built **2026-12-12 13:34**, version `0.1.0-spike`, **x86_64 only** (emulator; it will not install on a real Flip 8,
    which needs `arm64-v8a`).
  - It is not in git. `build/` is ignored.
- **Install:** `adb install -r app-debug.apk` on the emulator or a USB-connected phone. To see real data, the laptop backend
  and dev server must run and `adb reverse tcp:5173 tcp:5173` must be set; the app's WebView is then opened at the dev
  server. This is a developer setup, not something the owner can use on their own.
- **Built before the Desktop session's recent changes. The APK does NOT contain:**
  - **Tasks page rework:** better day board, tasks only on their own day, overdue dates (commits `8ed3777`, `752b77b`);
  - **task–event links:** "Get ready" checklist, phone layout fixes (`bdd6915`, `c8b6cd8`, `e4d3513`);
  - **category colors:** tinted blocks, category icons and order (`e4d3513`, `0c982df`);
  - **Home design A:** Now card (`0c982df`);
  - **the Desktop session's uncommitted work in progress:** Notes and Analytics pages removed, a new `pages/home/` folder,
    note dialog, event themes.

  In total, 51 web/UI files changed since the APK. The backend changed too (3 new migrations: task–event links, link
  deadline at event end, category order and icons). The backend runs on the laptop, so the phone sees those as soon as the
  laptop backend is updated. The phone **screens** only see them after a rebuild.
- **To bring them into the phone app:**
  1. Wait until Desktop has committed its current work. The working tree is mid-change, and Notes/Analytics are being removed.
  2. Rebuild web, sync and the APK, as above.
  3. Re-run the phone pass on the emulator. Above all, check that the phone-only layout still holds on the new Tasks page
     (one column + tabs) and the new Home and calendar colors.
  4. Build an `arm64-v8a` APK for a real phone. No new dependencies are needed for this.

## Step 2 — Desktop version vs phone version

Both run **the same web app** (`apps/web`, React) and talk to **the same backend API** (`backend/`, FastAPI + SQLite).
The desktop wraps them in a Windows window (Tauri, `apps/desktop`). The phone wraps the web app in an Android app
(Capacitor, `apps/mobile`).

| Topic | Desktop (Windows app / website) | Phone (Android app) | Notes |
|---|---|---|---|
| **Code** | `apps/web` + `apps/desktop` (Rust shell, starts the backend as a bundled program) | `apps/web` + `apps/mobile` (Kotlin plugins: Back button, file save, reminders, notification capture, share target, AI probe, on-device AI, Python core stub) | About 95% of the screens are shared code. Phone-only code is the Kotlin in `apps/mobile` plus a few phone checks in the web code (`lib/download.ts`, `lib/localAi.ts`, `PhoneAiCard`) |
| **Screens** | Home, Calendar, Tasks, Settings (Profile, General, Connections, Documents, AI and memory, Data and privacy, About), ASTA panel, onboarding | The same screens | Same list. ⚠️ Desktop is removing Notes and Analytics (uncommitted). The phone APK still has the 12-12 set |
| **Navigation** | Floating glass side menu | Floating glass **bottom tab bar** (Home, Calendar, Tasks + More) | Chosen by screen width (< 768 px = phone layout), so the website on a narrow window looks like the phone |
| **Calendar** | Opens in the week grid (time grid) | Opens in the **week list** (grids cut event names off on a narrow screen) | Same code, chosen by width. ⚠️ Desktop's new category colors and task–event links are not in the phone APK yet |
| **Tasks** | All columns side by side; drag cards between them | **One column at a time** with To do / Done / Canceled tabs and counts; drag hint hidden | ⚠️ Desktop reworked the Tasks page on 12-13. The tabs are still in the code, but this was not re-checked on the phone |
| **Home** | ⚠️ Home design A (Now card) since 12-13 | Older Home (APK from 12-12) | Out of date on the phone until a rebuild |
| **Page headers** | Title + intro text | Intro text hidden on Calendar, Tasks, Settings | Space |
| **Where data is stored** | SQLite on the computer (`time-manger.db` in the app's data folder), backend started by the desktop app | **Nowhere on the phone yet.** In tests the phone uses the laptop's backend and database. The planned in-phone database (Chaquopy) is blocked | No sync exists. It's one database, on the laptop. Two databases (phone + computer) would need a sync design that does not exist yet |
| **How it reaches the backend** | The desktop shell proxies `/api/v1` to the local backend and adds the secret token | Debug: WebView opened at the laptop's dev server via `adb reverse` (USB/emulator). Standalone: a native bridge to the in-process Python core, which is a stub today | The standalone path answers "core unavailable" |
| **ASTA** | Chat with the laptop's local model (Ollama, `qwen3.5:4b`), tools to add/change tasks and events with confirmation, memory | Chat panel: the laptop's model through the backend (needs the laptop). Separate test card: **Gemma 4 E2B running on the phone** (no internet, no tools yet) | On-device ASTA is phone-only and not yet in the chat panel. Desktop ASTA has tools; the phone model does not |
| **Documents and files** | Upload through the browser file dialog; export downloads in the browser | Android file picker (works); exports go to **Downloads** through a native plugin (the WebView ignores normal downloads); share from other apps into Time Manger | Phone-only: share target, Downloads saving |
| **Notifications / reminders** | In-app reminder bell; onboarding asks for browser notification permission | In-app bell only. The native Android reminder plugin exists but is not called by the web app. Opt-in notification capture (read other apps' notifications) exists, off by default | Neither has real system notifications wired end to end |
| **Voice** | Speech-to-text through the backend (Whisper, when configured) | ❌ no microphone permission yet | — |
| **Cover screen (Flip 8)** | — | Designs + research done, nothing built | Phone-only |
| **AI device check** | Hardware check in onboarding (backend) | `AiProbe`: RAM, storage, chip, Android version, whether Gemini Nano exists | Phone-only plugin |
| **Look** | Clear glass (design A) at every size since 12-12 | Same glass | Shared CSS |
| **Languages** | English, Hebrew, Arabic, right-to-left | Same | Shared |
| **Packaging** | Windows installer (Tauri + PyInstaller sidecar) | Debug APK only (x86_64 for the emulator); no arm64 build, no signing | — |
| **Tests** | Web unit tests, Playwright browser tests (desktop and phone viewport), backend tests | Kotlin unit tests (44), web tests in the phone viewport, manual emulator passes | No automated test runs inside the Android app |

### Exists on one but not the other
- **Desktop only:** a working backend and database; ASTA with tools (add/change tasks and events); voice input; the
  Windows installer; ⚠️ the newest screens (Home design A, reworked Tasks, task–event links, category colors) until the
  phone is rebuilt.
- **Phone only:**
  - Android Back button;
  - share from other apps;
  - saving exports to Downloads;
  - on-device ASTA (test card, offline);
  - the AI device check;
  - notification capture (off by default);
  - native reminder scheduling (not connected yet);
  - the cover-screen designs.
