# Real Flip 8 check: about 10 minutes

The emulator tests (see `pre-install-qa.md`) cannot prove everything. This list is for the first run on your own Galaxy Z
Flip 8. If anything on it fails, stop and send a bug report (last section).

## Before you start (on the laptop, once)
1. On the phone, turn on developer mode: **Settings → About phone → Software information** → tap **Build number** 7 times.
   Then turn on **Settings → Developer options → USB debugging**.
2. Connect the phone to the laptop with a USB cable and tap **Allow** on the phone ("Allow USB debugging?").
3. On the laptop, start the three parts, each in its own terminal, in the `D:\Time Manger` folder:

```powershell
pnpm api
```

```powershell
pnpm --filter @time-manger/web build; node apps/mobile/scripts/laptop-server.mjs
```

```powershell
adb reverse tcp:5173 tcp:5173
```

4. Install the app:

```powershell
adb install -r apps/mobile/android/app/build/tm-apk/time-manger-arm64-v8a-laptop-release-like.apk
```

If you need to send a bug report later, the debug APK (`time-manger-arm64-v8a-laptop-debug.apk`) logs more.

The app shows **your laptop's data**. Keep the cable in while you use it; this version has no data of its own yet.

## The check (main screen, unfolded)

| # | Do this | Good looks like |
|---|---|---|
| 1 | Open **Time Manger** from the app drawer | Setup (4 steps) or Home within about 2 seconds. No "Backend not running". If you see "Can't reach your computer", check the three laptop steps above; the app reconnects by itself |
| 2 | Home: look at the top card | "Now" with the current event, or "Free right now". Your tasks and the week numbers below |
| 3 | Home → **Quick note**: type "phone test", press **Save note** | "Note “phone test” saved." and it shows in the list |
| 4 | Bottom bar → **Calendar**; try **Day**, **Week**, **Month**, **List** | Each opens. Times are your local times; category colors show |
| 5 | Calendar → **New event**, title "phone event", **Save** | It appears in the list |
| 6 | Bottom bar → **Tasks** → **New task** "phone task" → **Link to event** → pick "phone event" → **Save** | The task shows a small chip with the event name |
| 7 | Scroll the Tasks and Calendar pages fast up and down | Smooth; no blank white areas staying for more than a moment |
| 8 | **More → Settings**; open each tab | Every tab opens; no "AI and memory" tab (ASTA is on hold for the phone) |
| 9 | Switch the language to **עב** (Hebrew), look at Home and Tasks, switch back to **EN** | Hebrew reads right to left; nothing cut off |
| 10 | Open **New task**, then press the phone's **Back** | The form closes first; the next Back goes to the previous screen |
| 11 | Press Home (leave the app), wait 30 s, open it again | Same screen as before, quickly |
| 12 | **Fold the phone** with the app open, then unfold | No crash; the app is still where you left it |
| 13 | Settings → **Data and privacy** → **Export data (zip)** | "Export downloaded"; the file is in **My Files → Downloads** |
| 14 | Delete the test items you made (note, event, task) | They disappear |

The cover screen: the app is not made for the cover screen yet (the cover widgets are a later step). If you open it there
through Samsung's Labs setting, expect a squeezed layout. That is known, not a bug report.

## If something is wrong: send a bug report
1. Take a screenshot (side key + volume down).
2. Write down which step number failed and what you saw.
3. With the phone still connected, run this on the laptop and send the file with the screenshot:

```powershell
adb logcat -d -t 2000 > phone-bug.txt
```

## Another option: Samsung Remote Test Lab (free)
Samsung lends real Galaxy phones over the internet at **developer.samsung.com/remote-test-lab**.

- **What you need:** a free Samsung account. You sign in yourself; Claude cannot sign in for you.
- **What it can prove:**
  - that the APK installs and opens on a real Samsung phone with One UI;
  - how the layout looks on the inner screen and the cover screen;
  - how the app behaves when folded.
- **What it cannot prove:** your data. It is not connected to your laptop, so the app shows "Backend not running". Use the
  standalone APK there: `time-manger-arm64-v8a-standalone-debug.apk`.
- **Availability:** sessions use daily credits, and which Flip models are listed changes. If the Flip 8 is not listed,
  the newest Flip there is the closest test.
