# Phone version: where we are, and how it differs from desktop

Written 2026-12-15 by the Phone session (updated the same day: **ASTA is on hold for the phone version**, owner decision), checked against the code in `D:\Time Manger`
(branch `feature/phase-2-backend`, HEAD `0c982df`, plus the Desktop session's uncommitted work in progress).

## Step 1 — Where the phone version is right now

### The one thing to know first
**The phone app cannot work on its own yet.** It is an Android app (Capacitor) that shows the same web app as the desktop.
The backend (tasks, calendar, documents) is the same Python server as on desktop. It was meant to run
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
| Screens: Home, Calendar, Tasks, Settings, onboarding, More menu (and the ASTA panel, now on hold) | ✅ work | Every screen and control clicked on the `Flip_Demo` emulator (Android 17, 1080 × 2520), 2026-12-12 |
| Phone layout: bottom tab bar, calendar week list, one task column at a time with tabs, shorter headers, glass look | ✅ | Same pass. Hebrew and Arabic right-to-left checked |
| Android Back button goes back one screen | ✅ | Emulator |
| Documents: import any of the 8 file types through the Android file picker, paste text, search, view, delete, event finder | ✅ | Emulator, all 8 types |
| "To review" list for what imports propose (Add / Not needed / Save as note) | ✅ | Emulator and browser tests. This was the documents bug: the Inbox screen had been removed |
| Exports (data zip, memory) save to the phone's Downloads | ✅ | Emulator: both files appeared in `/sdcard/Download` |
| Share to Time Manger from other apps | ⚠️ text only verified | Earlier spike (ADR-0016). Files not verified end to end |
| **ASTA** (chat panel and the on-device prototype) | ⏸ **on hold** — not part of the current phone version (owner, 2026-12-15) | Not a gap or a to-do for this version. What exists in the code today is listed below under "ASTA on hold" |
| Reminders as phone notifications | ❌ not connected | A native reminder plugin exists (`LocalRemindersPlugin`), but the web app never calls it. Reminders show only in the in-app bell while the app is open |
| Microphone / voice | ❌ | No `RECORD_AUDIO` permission or WebView mic flow yet (only needed later for voice quick-add on the cover screen) |

**Emulator vs real phone:** everything above was tested on the emulator only. **Nothing has run on a real Galaxy Z Flip 8**
(or any real phone). Still unknown on a real phone:
- the arm64 build;
- Samsung's cover screen;
- notifications and permissions.

### ASTA on hold: what is in the phone code today

The owner decided ASTA is **not included in the phone version for now**. Nothing was removed; the prototype's code and
docs stay (`docs/phone/asta-on-phone-study.md`, `docs/phone/asta-prototype/`, decisions P-8 to P-17). This is what a phone
build without ASTA would have to **hide** (not delete):

| Piece | Where | Size | Shown on the phone today? | To leave it out of the phone build |
|---|---|---|---|---|
| ASTA button (round, bottom-right) and the ASTA sheet (full-screen chat on phones) | `apps/web/src/components/asta/` (Asta.tsx, PendingCardView, voice; ~1,100 lines), mounted once in `components/Shell.tsx` | Shared with desktop | **Yes**, on every screen | One condition in `Shell.tsx`: don't render `<Asta />` when running in the Android app (`Capacitor.isNativePlatform()`). Desktop keeps it. ~3 lines |
| "AI on this phone (test)" card (download the model, start, ask) | `apps/web/src/components/PhoneAiCard.tsx` + `lib/localAi.ts` (~315 lines, 5 tests), placed in Settings → AI and memory | Web only | **Yes**, in the Android app only | Remove the one `<PhoneAiCard />` line in `SettingsPage.tsx` (or put it behind a flag). The files can stay |
| ASTA's memory list and the "AI model" status card | `pages/MemoryPage.tsx`, `pages/settings/AiSettings.tsx` in the Settings → AI and memory tab | Shared with desktop | Yes | Hide the "AI and memory" tab in the Android app (one condition in `SettingsPage.tsx`) |
| AI step in first-run setup | `pages/onboarding/AiStep.tsx` | Shared | Yes | Skip that step in the Android app (one condition in `OnboardingPage.tsx`) |
| On-device model plugin (Gemma 4 E2B on LiteRT-LM) and device check | `LocalAiPlugin.kt` (385 lines, 9 tests), `AiProbePlugin.kt` (85 lines, 5 tests), registered in `MainActivity.java` | Kotlin | Only through the test card | Can stay registered and unused, or be unregistered (2 lines) |
| LiteRT-LM library + GPU entries in the manifest + Kotlin Gradle plugin 2.4.21 | `apps/mobile/android/app/build.gradle`, `build.gradle`, `AndroidManifest.xml` | **~24.5 MB of native code per CPU type** in the APK (x86_64: liblitertlm_jni 11.9 MB, libLiteRt 8.3 MB, GPU accelerator 4.1 MB). The APK is 66 MB in total | Not visible | Optional: take the dependency line out to shrink the APK by about a third. The Kotlin plugin can stay at 2.4.21 either way. If removed, `LocalAiPlugin.kt` must be moved out of the build too |
| The 2.6 GB model file | Not in the APK or git. Downloaded in the app on demand; a laptop copy is in `D:\TimeMangerModels\litert\` | — | Only if someone pressed Download | Nothing to do; hiding the card means it is never downloaded |

**How big the change would be:** hiding ASTA in the phone build is small: about 4 conditions in 4 web files
(Shell, Settings ×2, Onboarding), plus optionally removing one Gradle line to make the APK ~24 MB smaller. It's under an
hour, plus a re-run of the phone pass. Desktop is unaffected because the conditions only apply inside the Android app.
**Not done now**, per the owner's instruction (report only).

Two things this does **not** touch: the AI used to read imported documents (the "To review" proposals) runs in the backend
and is not ASTA. On the cover screen, design 5's mic would become **voice quick-add only** (speech to a task), with no
ASTA question and answer.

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

**Risks:**
- **No backend on the phone** (above): the biggest one. Without it, a phone away from the laptop has no data.
- **Samsung cover widgets:** the developer guide dates from the Flip 5. On the Flip 8 it may need a different route.
- **ASTA visible while on hold:** until the phone build hides it, the ASTA button and the test card still appear in the
  phone app (see "ASTA on hold").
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
| **Screens** | Home, Calendar, Tasks, Settings (Profile, General, Connections, Documents, AI and memory, Data and privacy, About), ASTA panel, onboarding | The same screens; the ASTA panel is on hold for the phone and will be hidden there | Same list. ⚠️ Desktop is removing Notes and Analytics (uncommitted). The phone APK still has the 12-12 set |
| **Navigation** | Floating glass side menu | Floating glass **bottom tab bar** (Home, Calendar, Tasks + More) | Chosen by screen width (< 768 px = phone layout), so the website on a narrow window looks like the phone |
| **Calendar** | Opens in the week grid (time grid) | Opens in the **week list** (grids cut event names off on a narrow screen) | Same code, chosen by width. ⚠️ Desktop's new category colors and task–event links are not in the phone APK yet |
| **Tasks** | All columns side by side; drag cards between them | **One column at a time** with To do / Done / Canceled tabs and counts; drag hint hidden | ⚠️ Desktop reworked the Tasks page on 12-13. The tabs are still in the code, but this was not re-checked on the phone |
| **Home** | ⚠️ Home design A (Now card) since 12-13 | Older Home (APK from 12-12) | Out of date on the phone until a rebuild |
| **Page headers** | Title + intro text | Intro text hidden on Calendar, Tasks, Settings | Space |
| **Where data is stored** | SQLite on the computer (`time-manger.db` in the app's data folder), backend started by the desktop app | **Nowhere on the phone yet.** In tests the phone uses the laptop's backend and database. The planned in-phone database (Chaquopy) is blocked | No sync exists. It's one database, on the laptop. Two databases (phone + computer) would need a sync design that does not exist yet |
| **How it reaches the backend** | The desktop shell proxies `/api/v1` to the local backend and adds the secret token | Debug: WebView opened at the laptop's dev server via `adb reverse` (USB/emulator). Standalone: a native bridge to the in-process Python core, which is a stub today | The standalone path answers "core unavailable" |
| **ASTA** | Chat with the laptop's local model (Ollama, `qwen3.5:4b`), tools to add/change tasks and events with confirmation, memory | ⏸ **On hold, not in the current phone version** (owner, 2026-12-15). The code still shows the ASTA button/sheet and the on-device test card (Gemma 4 E2B) until the phone build hides them | ASTA is desktop-only for now |
| **Documents and files** | Upload through the browser file dialog; export downloads in the browser | Android file picker (works); exports go to **Downloads** through a native plugin (the WebView ignores normal downloads); share from other apps into Time Manger | Phone-only: share target, Downloads saving |
| **Notifications / reminders** | In-app reminder bell; onboarding asks for browser notification permission | In-app bell only. The native Android reminder plugin exists but is not called by the web app. Opt-in notification capture (read other apps' notifications) exists, off by default | Neither has real system notifications wired end to end |
| **Voice** | Speech-to-text through the backend (Whisper, when configured) | ❌ no microphone permission yet | — |
| **Cover screen (Flip 8)** | — | Designs + research done, nothing built | Phone-only |
| **AI device check** | Hardware check in onboarding (backend) | `AiProbe`: RAM, storage, chip, Android version, whether Gemini Nano exists. Only used by the on-hold ASTA test card | Phone-only plugin, unused while ASTA is on hold |
| **Look** | Clear glass (design A) at every size since 12-12 | Same glass | Shared CSS |
| **Languages** | English, Hebrew, Arabic, right-to-left | Same | Shared |
| **Packaging** | Windows installer (Tauri + PyInstaller sidecar) | Debug APK only (x86_64 for the emulator, 66 MB, of which ~24.5 MB is the on-hold LiteRT-LM library); no arm64 build, no signing | — |
| **Tests** | Web unit tests, Playwright browser tests (desktop and phone viewport), backend tests | Kotlin unit tests (44), web tests in the phone viewport, manual emulator passes | No automated test runs inside the Android app |

### Exists on one but not the other
- **Desktop only:** a working backend and database; **ASTA** (on hold for the phone); voice input; the
  Windows installer; ⚠️ the newest screens (Home design A, reworked Tasks, task–event links, category colors) until the
  phone is rebuilt.
- **Phone only:**
  - Android Back button;
  - share from other apps;
  - saving exports to Downloads;
  - the on-device ASTA prototype and the AI device check (both on hold: kept in the code, to be hidden in the phone build);
  - notification capture (off by default);
  - native reminder scheduling (not connected yet);
  - the cover-screen designs.
