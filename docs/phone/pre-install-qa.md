# Phone app: test before installing on the owner's Flip 8

Done 2026-12-17 by the Phone session, on exactly the APKs that will be installed (see "What to install"). Every test ran on
the Android **emulator**, set up as close to the Flip 8 as the laptop allows. A real phone has not been tested yet; the
10-minute check for it is in `real-phone-checklist.md`.

## Verdict

**Safe to install on the owner's phone: yes, with these limits.**

- **It is still the laptop-connected version.**
  - The phone shows the laptop's data while the USB cable is in and the laptop runs the backend and the phone server.
  - Away from the laptop it shows a clear "Can't reach your computer" page, not your data.
  - A phone version with its own data does not exist yet (ADR-0016 Decision 6, the owner's decision).
- **No crash, freeze or error** came up in about 13,000 random taps (three stress runs), 213 button presses on every
  screen, rotation, folding/unfolding, background, kill, airplane mode, or the laptop server going away.
- **Speed and memory fit a 12 GB phone with plenty to spare.**
  - Start time, memory, idle CPU and battery signals are all well inside the targets.
  - **Scrolling smoothness could not be measured** on the emulator: even a plain test page is slow there. Check it on
    the real phone (checklist step 7).
- **Not proven by an emulator:**
  - real GPU smoothness and heat;
  - Samsung One UI behaviour, the real hinge and the cover screen;
  - real battery use;
  - the arm64 APK running natively (here it ran through ARM translation).

## What to install

All files are in `apps/mobile/android/app/build/tm-apk/` (not in git). Version `0.1.0-spike`, built 2026-12-17.

| File | For | Size | Notes |
|---|---|---|---|
| **`time-manger-arm64-v8a-laptop-release-like.apk`** | **The owner's Flip 8 (recommended)** | 33.8 MB | Optimised (R8), not debuggable, signed with the debug key. Needs the laptop over USB |
| `time-manger-arm64-v8a-laptop-debug.apk` | Flip 8, for bug reports | 37.5 MB | Same, with debug logs |
| `time-manger-arm64-v8a-standalone-debug.apk` | Samsung Remote Test Lab | 37.5 MB | No laptop; shows "Backend not running" |
| `time-manger-x86_64-*.apk` (3 files) | Emulator | 34.0–37.7 MB | Same three kinds |

**On the laptop, use the new phone server instead of `pnpm dev`:**

```powershell
pnpm --filter @time-manger/web build; node apps/mobile/scripts/laptop-server.mjs
```

Also run `pnpm api` and `adb reverse tcp:5173 tcp:5173`.

### Checks on the APK itself

| Check | Result |
|---|---|
| CPU type | `arm64-v8a` only (the Flip 8's) ✅ |
| Android versions | minSdk 26, **targetSdk 37 (Android 17)**, compiled for 37 ✅ |
| Signature | APK Signature Scheme v2, verified ✅ (debug key: fine for sideloading, not for the Play Store) |
| 16 KB memory pages (required for new Android 15+ phones) | Zip aligned to 16 KB ✅. All 21 native libraries plus 46 Python modules have 16 KB-aligned segments ✅ |
| Starts on Android 17 (arm64) | ✅ Fresh install on the emulator through ARM translation, 4-step setup, reaches the laptop, no crash |
| Release-like APK not debuggable, no DevTools | ✅ |

## How it was tested

- **Emulator `Flip_Demo`:**
  - Android 17;
  - main screen 1080 × 2520 at density 420 (411 × 912 dp, like the Flip 8 inner screen);
  - **6 GB RAM** (the laptop has 15.3 GB, so 12 GB was not possible; decision P-23);
  - real GPU (RTX 3060);
  - time zone Asia/Jerusalem.
- **Cover screen:** 948 × 1048 at density 342 (443 × 490 dp).
- **Folding:** switching between the two sizes while the app is open (P-24).
- **Builds:** speed measured on the release-like build (`--variant qa`, P-25); bugs hunted on both the debug and the
  release-like builds.
- **Data:** a separate test data folder, never the owner's data.
  - Normal data first.
  - Then **1,000 extra tasks, 500 extra events and 50 categories**.

## Results (pass/fail)

| Area | Result | Details |
|---|---|---|
| Every control pressed (crawler) | ✅ | 213 presses on Home, Calendar, Tasks and all 6 Settings tabs, 48 dialogs/menus opened and closed: no script errors, no server errors |
| Home: Now card, Get ready, Quick note, This week + More numbers, check-in | ✅ | Quick note and a full note made, edited, deleted |
| Calendar: Day, Week, Month, List, Before 6:00 strip, New event, event dialog | ✅ | |
| Tasks: day board, tabs, Overdue / No date, filters, task menu | ✅ | Slow with 339 overdue tasks (see open items) |
| Task–event links: Link to event, picker, Get ready | ✅ | |
| Categories: create, rename, reorder, assign, filter, delete | ✅ | The task keeps working after its category is deleted |
| Settings: every tab | ✅ | No AI and memory tab (ASTA on hold) |
| First-run setup | ✅ after fix | 4 steps on the phone (Welcome, Profile, Language, Finish) |
| Documents: all 8 file types through the real Android file picker | ✅ | pdf, docx, xlsx, pptx, ics, txt, md, json uploaded; a new txt file fully imported (1 document, 2 proposals, event finder) |
| Export to Downloads | ✅ | `time-manger-export-2026-12-17.zip` (54.7 KB) in `/sdcard/Download` |
| Reminders bell (view, snooze) and pop-up | ✅ after fix | |
| Hebrew and Arabic right-to-left | ✅ | Main and cover sizes; nothing wider than the screen |
| Dark mode (system) | ✅ readable | The app has only a light theme and stays light |
| Largest text (200 %) | ✅ with one cut-off | Calendar list date header cut off ("December 15, 202") |
| Largest display size (308 dp wide) | ✅ after fix | Category Delete buttons were off-screen |
| Cover-screen size | ✅ works, cramped | Header and tab bar take about a third of the height (the cover gets widgets later) |
| Fold / unfold with a half-typed form open | ✅ | Form and text survive 4 size changes |
| Rotate to landscape and back | ✅ | |
| Background 60 s, resume | ✅ | Same screen, 0.54 s |
| Killed in the background by Android, reopen | ✅ no crash | Reopens on Home, not on the last screen |
| Force stop, restart | ✅ | |
| Android Back (dialog, menu, task menu, screens) | ✅ | Closes the dialog or menu first, then goes back |
| Airplane mode | ✅ | No effect: the USB link does not use the network |
| Laptop backend stopped while open | ✅ | "Backend not running … Try again"; **Try again** brings it back (it does not retry by itself) |
| Laptop server off when the app opens | ✅ after fix | Friendly page, reconnects by itself about 4 s after the server is back |
| Stress (`adb shell monkey`) | ✅ | Seeds 4242 and 777 (5,000 events each, release-like) and 99 (3,000, debug): **0 crashes, 0 ANRs, 0 WebView crashes, 0 StrictMode warnings, 0 script errors** |

## Numbers

All measured on the release-like x86_64 build (the emulator's native type). Medians unless noted.

| Measure | Target | Result | Pass? |
|---|---|---|---|
| Cold start to first frame (`am start -W`, 7 runs) | — | **1.35 s** (1.12–1.51) | — |
| Cold start to content on screen | < 2.5 s | ≈ 1.7–1.9 s (first frame + 0.3–0.6 s page) | ✅ |
| Warm start (app in background) | < 1 s | **0.49 s** (0.41–0.52) | ✅ |
| Page load from the laptop, Home | — | **0.31 s**, 17 files, 0.53 MB (dev server before: 2.9 s, 189 files, 14.6 MB) | ✅ |
| Page load with 1,000+ tasks: Home / Calendar / Settings / **Tasks** | < 1 s | 0.59 / 0.93 / 0.59 / **2.08 s** | ⚠️ Tasks |
| Scrolling Home / Calendar week / month / 50 categories: frame time p50 / p95 / p99 | 95 % under 16.7 ms | 65 / 105–121 / 121–150 ms; about 90 % slow frames | ❓ **cannot be judged here**: a plain test page with no app code gives 57 / 105 / 125 ms on this emulator. The app costs about 8 ms per frame more, and that difference is the glass blur |
| Frames drawn while idle (20 s and 120 s on Home and Tasks) | 0 | **0** | ✅ No animation keeps the GPU busy |
| CPU while idle | near 0 | 0.3–0.9 % | ✅ |
| Battery signals, 3 min (2 idle + 1 screen off) | no wake locks | 1.4 s CPU in total, no wake locks, no alarms | ✅ |
| Memory, app process | — | 68–80 MB (was 120 MB before fix 2) | ✅ |
| Memory, WebView renderer at rest | < ~300 MB | **~230 MB** | ✅ |
| Memory, renderer during heavy use with big data | — | up to 447 MB, back to 228 MB within 30 s (cache, not a leak); JS memory flat at 11 MB over 240 screen changes | ✅ |
| APK size | — | 33.8 MB (arm64 release-like), 37.5 MB (debug) | ✅ |

**Where the emulator can mislead:**
- **Frame times:** the emulator draws the WebView through a translation layer to the laptop GPU; even a plain page misses
  the 16.7 ms target. The Flip 8's own GPU is far faster at this, but only the phone can say how smooth it really is.
- **Start times:** the laptop CPU is fast, but the emulator also pays for translation.
- **Memory:** this is an Android 17 image without Samsung's One UI.
- **Battery:** the emulator battery is simulated; only "no wake locks / no busy work while idle" is meaningful.

## Bugs found and fixed

| # | Bug | Fix | Where | Shared code? |
|---|---|---|---|---|
| 1 | The laptop build loaded the web app from the **Vite dev server**: 189 files and 14.6 MB on every page load, content after 2.9 s | A small phone server sends the built app (0.53 MB, 0.31 s), with the same security rules | `apps/mobile/scripts/laptop-server.mjs` (new) | No |
| 2 | The unused **in-phone Python core** started on every launch of the laptop build: +36 MB, ~2.8 s of background CPU | Not started when the app loads the laptop | `PythonCorePlugin.kt` | No |
| 3 | Laptop not reachable → Android's raw **"Webpage not available"**, no way back except closing the app | Friendly page in EN/HE/AR: what to check, Try again, reconnects by itself | `OfflinePage.kt` (new), `MainActivity.java` | No |
| 4 | **Permissions setup step** cannot work in the app ("Not supported in this browser", microphone "Block", text about ASTA and a browser tab) | Step hidden in the Android app (4 steps) | `apps/web/src/pages/OnboardingPage.tsx` | Android-only condition in a shared file |
| 5 | **Reminder pop-up came back after every reload or app start**, even after closing it, and covered the Settings search and tabs | The device remembers which reminders were already shown | `apps/web/src/data/reminders.tsx`, `apps/web/src/lib/reminderSeen.ts` (new, 3 tests) | **Yes**: desktop gets the same fix |
| 6 | At the largest **display size**, category **Delete** buttons were off the screen | Category rows wrap | `apps/web/src/pages/settings/CategoriesSettings.tsx` (one class) | **Yes** |

**Also added:**
- the release-like build type (`app/build.gradle` `qa`, `src/qa/AndroidManifest.xml`, `build-apk.mjs --variant qa`);
- 3 Kotlin tests for the offline page.

**Tests after the fixes:**
- web unit tests 160/160, typecheck and lint clean;
- Kotlin 38/38;
- browser tests for categories/reminders, onboarding, settings and tasks: 25 passed (desktop and phone sizes; 25 skip by design).

## Still open

| # | Item | Size | Who |
|---|---|---|---|
| 1 | **No data on the phone without the laptop** (no in-phone backend) | Big decision | Owner (ADR-0016 D1 or B) |
| 2 | **Scroll smoothness** unknown until the real phone; the glass blur is the one measurable extra cost | Check on the phone (checklist step 7); if it stutters, a "less glass on phone" option | Phone |
| 3 | Tasks page draws **every overdue task** (339 → 8,373 page elements, 2.1 s to show) | Medium (show the first ~20 + "Show all") | Desktop (shared Tasks page) |
| 4 | Task list asks for **at most 500 tasks** (`packages/contracts/src/client.ts`) | Small, but affects desktop too | Desktop |
| 5 | After the backend stops, screens need **Try again** (no retry by itself) | Small | Shared |
| 6 | After Android kills the app in the background it reopens on **Home**, not the last screen | Small | Phone |
| 7 | 200 % text: calendar list date header cut off | Small | Phone CSS |
| 8 | Cover screen: works but cramped (the plan is widgets, `cover-screen-research.md`) | — | Phone |
| 9 | Reminders are not real phone notifications yet (in-app bell only) | Medium | Phone |
| 10 | Only a light theme; Android dark mode does not change the app | — | Design |

## Screenshots

`docs/phone/pre-install-qa/`:

| File | Shows |
|---|---|
| Q1 | Fresh install of the recommended arm64 APK (4-step setup); "Can't reach your computer" page; "Backend not running" message |
| Q2 | New task form kept through fold and unfold; Hebrew at cover size |
| Q3 | 200 % text on Home and Calendar; category rows at the largest display size (Arabic) after the fix |
| Q4 | Cover-screen size: Home, Calendar, Tasks, Settings (Hebrew) |

## Decisions

P-23 to P-33 in `docs/phone/decisions.md`.
