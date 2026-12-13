# Putting designs 2, 3 and 5 on the Galaxy Z Flip 8 cover screen — research and build plan

Status: **research only, nothing built** (2026-12-13). The owner picked three of the five designs in
`cover-screen/`: **2 Agenda strip**, **3 Tasks first** (Hebrew, RTL) and **5 Widget grid**.
Sources are listed at the end; claims that are not confirmed for the Flip 8 are marked *(verify on the phone)*.

## 1. Short answer

- **Build three separate cover-screen widgets** in the Android app, one per design. The owner adds them from the cover
  screen and swipes between them, like Samsung's own widgets. One app can offer several widgets, so all three can be
  there at once.
- **Use plain Android widgets (RemoteViews, Kotlin, XML layouts), not Jetpack Glance.** That keeps it to Samsung's own
  sample, needs **no new dependency**, and has everything the designs need on Android 12+ (lists, tick boxes, size-aware
  layouts, a live countdown).
- **The web app hands each widget a small "snapshot"** (next events, top tasks, reminders, already translated)
  whenever data changes. The widgets draw from that snapshot and redraw themselves at the right minutes, without the app open.
- **Taps:** the whole widget opens the right screen of the app. A tick box finishes a task without opening the app.
  **+ / mic** opens a small native "quick add" screen. Whether that screen can open on the cover screen itself, instead of
  asking you to unfold, must be tried on a real Flip 8.
- **The one big unknown:** Samsung's developer guide for cover widgets was written for the Flip 5 (2023). No source
  confirms a third-party widget on the Flip 8 with One UI 9, though nothing says it was removed either. **Step 1 of the
  plan is a one-day check on a real Flip 8**, for free through Samsung's Remote Test Lab, before building the designs.

## 2. What Samsung offers on the cover screen (FlexWindow)

| Option | What it is | Fits us? |
|---|---|---|
| **Cover-screen widget** (Samsung's official developer route) | A normal Android home-screen widget with two extra lines: a Samsung meta-data file with `<samsung-appwidget-provider display="sub_screen">`, plus `widgetCategory="keyguard"` and a minimum size. It then shows in Settings → Cover screen → Widgets, and on One UI 9 also from the cover screen's own "+" | **Yes, recommended.** Exactly what the three designs are: glanceable cards |
| Ongoing notification on the FlexWindow | An ongoing notification appears on the cover screen (Samsung's guide; the codelab says One UI 6.0+) | Partly: good for a running timer or reminder, not a full design. We already have reminder notifications |
| A full app on the cover screen | One UI 9 added an app drawer on the cover screen and "favourite apps", but "some apps may not be supported". Good Lock → MultiStar → "I ♡ Galaxy Foldable" → Launcher Widget runs any app there (Samsung calls it experimental) | Not for the designs. The whole web app squeezed into 948 × 1048 px is hard to use. Useful only for the small quick-add screen (§4.4) |
| Open an activity on the cover display | Samsung's guide: a widget tap can start an activity with `launchDisplayId` 1 (cover) or 0 (main) | For quick add / ASTA voice *(verify on the phone)* |
| Now Brief / Samsung's Reminder widget | Samsung's own cards on the One UI 9 cover home | Not something we can feed |

**New in One UI 9 / Android 17 (Flip 8, launched Aug 2026):**
- Widgets can be added and moved from the cover screen itself, without unfolding.
- A real app drawer opens with a swipe up, plus five app shortcuts.
- Now Brief is the default cover home page; users can switch back to widgets.
- Gemini opens from the cover screen by side key or voice.
- New Samsung Health and Reminder widgets.
- Owners complained that Now Brief replaced their widget page, so our widgets will appear only when the owner adds them.

Sources disagree on the minimum size: Samsung's Flex Window page and codelab say `minWidth 352dp, minHeight 339dp`;
Samsung's 2024 Good Lock blog swaps them. We will declare a size-aware layout (§4.2), so either works.

## 3. Can all three designs be there together?

Yes. Each design becomes its own widget (its own `AppWidgetProvider` receiver and its own Samsung meta-data). The cover
widget list then shows **"Time Manger – Agenda"**, **"Time Manger – Tasks"** and **"Time Manger – Overview"**, and the owner swipes
between them. One shared data snapshot feeds all three. A single widget with a "style" setting is the fallback, if
Samsung limits each app to one cover widget *(verify on the phone)*.

Limits that apply to all three:

| Limit | What it means for the designs |
|---|---|
| **Size** | The Flip 8 cover is 948 × 1048 px at about 342 ppi (≈ 443 × 490 dp), and a cover widget gets nearly all of it. Layouts are built in dp, with a smaller fallback for the Flip 7 FE / older cover screens |
| **Drawing** | Widgets use a fixed set of Android views (text, images, lists, buttons, tick boxes, clocks/countdowns), not the web app. The glass blur in design 5 becomes a light translucent card with a soft edge (no live blur). The colours, large text and big tap targets stay |
| **Interaction** | Taps only: open a screen, press a button, tick a box. Lists scroll vertically. No typing in a widget, no drag |
| **Refresh** | Android's own timer is at most once per 30 minutes. So: (a) the app redraws the widgets immediately whenever data changes; (b) exact alarms at each event's start and end move the "Now" highlight; (c) countdowns use Android's live countdown view, which ticks without waking the app; (d) a 15-minute background refresh is a safety net. No per-minute redraw (battery) |
| **Lock screen** | Cover widgets are lock-screen (`keyguard`) widgets. Samsung's Flip 8 help says to swipe to unlock the cover screen, and "some features and apps may require you to unlock or unfold". A **privacy option** ("Hide details until unlocked": show "3 events today" instead of titles) is planned |
| **Hebrew / Arabic RTL** | The app already declares `supportsRtl`. The widget text comes ready-translated in the snapshot. The direction follows the app's language: the plugin sets Android's per-app language to the one picked in the app, and the layouts use start/end, not left/right. Mixed Hebrew + English titles go through the same isolation rules as the web app *(verify the direction on the phone)* |
| **Cameras** | The two cameras sit in the bottom-left of the cover (assumed from the Flip 7). Content stays away from that corner, as in the drawings |

## 4. How each piece would work in our app (Capacitor + Kotlin)

### 4.1 Data: from the web app to the widgets
- New Capacitor plugin **`CoverData`** (Kotlin) with one method: `save(snapshot)`.
- The web app calls it on start, after every `notifyDataChanged()` (the same signal the "To review" list uses), at midnight,
  and when the language changes.
- **Snapshot (JSON, about 5 KB):**
  - language and direction;
  - today's and tomorrow's events (title, start, end, kind, colour);
  - the top 5 open tasks (id, title, due) and done/total counts;
  - due reminders;
  - the already-translated labels ("Now", "Tomorrow", "Due today"…).
- **Storage and redraw:** the snapshot is saved in app-private storage. All three widgets are told to redraw, and exact
  alarms are set for the next event boundaries (the reminder code already has the exact-alarm permission and
  `ReminderScheduler`).
- **Why a snapshot:** on the phone today the real data lives in the backend. That is the laptop now, and later the app's
  own Python core (ADR-0016). A widget cannot run JavaScript. The catch is that the widgets show the data as of the last
  time the app ran. Each widget says "updated 10:42" in small text. Once the in-app core runs on the phone, the
  15-minute background job can rebuild the snapshot without the app open.

### 4.2 Drawing (RemoteViews, no new dependency)
Android 12+ features used:
- **Size-aware layouts:** a small layout and a full-cover layout, picked by size.
- **Lists without a separate service:** `RemoteCollectionItems`.
- **Real tick boxes:** `CompoundButton` with a checked-change callback.
- **A countdown that ticks by itself:** `Chronometer` in countdown mode.

The Flip 8 runs Android 17, so all of these are available.

Jetpack Glance would also work. It writes the same widgets in Compose style, but it would add Glance + Compose runtime
and the Compose compiler plugin (Apache-2.0, needs owner approval). Not worth it for three widgets.

### 4.3 Taps that open the app
The whole widget, or a row, opens the app on the matching screen through a deep link:
- an event opens `calendar?date=…`;
- a task opens `tasks`;
- "Tomorrow ›" opens tomorrow's agenda.

If Samsung won't show the full app on the cover screen, the phone asks to unfold, which is fine for these.

### 4.4 Quick actions
| Action | How | Needs the app open? |
|---|---|---|
| **Tick a task done** (designs 3 and 5) | Tick box → broadcast → the task is marked done in the snapshot at once. The change is queued in a small "outbox" and sent to the backend the next time the app runs (now: when it can reach the laptop; later: right away to the in-app core) | No |
| **Snooze / Done on a reminder** (design 5) | Reuses the existing reminder receiver (same as the notification buttons) | No |
| **+ Add task** (designs 3 and 5) | Opens a small native **quick-add screen** made for the cover (one text line, a mic button, Save), started on the cover display (`launchDisplayId` 1). Saved items go to the same outbox | No (it is a native screen) *(cover-display start: verify on the phone)* |
| **Mic / ASTA voice** (design 5) | The same quick-add screen in voice mode, using Android's on-device speech recognizer. The text becomes a task, or a question to ASTA answered by the on-device model (`LocalAi`, built 2026-12-12). The model takes 2–12 s to start, so the first question may wait | No *(on-device speech in Hebrew and Arabic: verify on the phone)* |

## 5. The three designs as widgets

| | 2 Agenda strip | 3 Tasks first | 5 Widget grid |
|---|---|---|---|
| Widget name | Time Manger – Agenda | Time Manger – Tasks | Time Manger – Overview |
| Shows | The rest of today on a time rail, "Now" highlighted, "Tomorrow ›" | A progress ring (done/total), big tick boxes for today's top tasks, "+" | Tiles: Next event (with countdown), Due today, a live reminder (Snooze/Done), a quick-add bar with mic |
| Main views | A scrolling list; a highlighted row for the current event | Ring = pre-drawn image per percentage step (widgets cannot draw arcs live); tick-box list | 2×2 tile grid; countdown; buttons |
| Taps | Row opens that day in Calendar; "Tomorrow ›" switches the widget to tomorrow (a button that changes the widget's own state) | Tick box marks done; row opens Tasks; "+" opens quick add | Tile opens its screen; Snooze/Done; bar/mic opens quick add |
| Redraw on | Data change; each event start/end | Data change; tick | Data change; reminder due; event start |
| Hardest part | Keeping "Now" exact without per-minute updates (solved with alarms at boundaries) | Hebrew RTL ring + list order | The look without live blur; four things in one small screen |

## 6. What we can test where

| Check | Emulator (our `Flip_Demo`, Android 17) | Real Flip 8 (owner's phone or Samsung Remote Test Lab) |
|---|---|---|
| Widget layouts, size modes, Hebrew/Arabic RTL, colours | ✅ on the emulator's normal home screen (the same widget, sized to 443 × 490 dp) | ✅ final look |
| Snapshot → redraw, alarms at event boundaries, countdown, tick box → outbox, Snooze/Done | ✅ | ✅ |
| Quick-add screen and voice | ✅ on the main screen. Android's emulator can add a second display, but it takes no touch input, so only a look test | ✅ on the cover display |
| Widget appears in Settings → Cover screen → Widgets (`sub_screen`) | ❌ no Samsung software and no cover screen in the emulator (Samsung's Flip skins do not include the cover) | ✅ **the deciding test** |
| Activity starts on the cover display; what the lock screen hides; whether several cover widgets from one app are allowed; Now Brief interplay | ❌ | ✅ |
| Battery and heat over a day | ❌ | ✅ owner's phone only (Remote Test Lab sessions are short) |

Samsung lists the Galaxy Z Flip 8 in its **Remote Test Lab** (free, real devices streamed in a browser, needs a Samsung
account; the owner must sign in, not us).

## 7. Build plan

Each step ends with screenshots for the owner (owner rule: show first, build after "V").

1. **Proof on a real Flip 8 (½–1 day).** A bare "Hello" widget with Samsung's `sub_screen` meta-data and two copies of
   it (to see if several are allowed), a tap that opens the app, and a tap that starts a tiny activity on display 1.
   Install the debug APK in Remote Test Lab (or on the owner's phone) and record what One UI 9 allows.
   **If `sub_screen` no longer works:** fall back to (a) a normal home-screen widget that One UI 9 lets you add to the cover
   if its list allows third-party widgets, or (b) the app in the cover app drawer / MultiStar with a dedicated cover layout.
   Decide with the result in hand.
2. **Shared base (1–2 days).**
   - The `CoverData` plugin and the snapshot builder in the web app (`lib/coverSnapshot.ts`, with tests).
   - The private store, redraw and boundary alarms.
   - The outbox and how it is drained when the app opens.
   - The deep links.
   - "Hide details until unlocked".
   - Kotlin unit tests for snapshot parsing, the "Now" logic and the boundary times.
3. **Design 3 – Tasks first (1–2 days).** Simplest views; proves the tick box → outbox loop and Hebrew RTL.
4. **Design 2 – Agenda strip (1–2 days).** Time-rail list, "Now" highlight, "Tomorrow ›" state.
5. **Design 5 – Widget grid (2 days).** Tiles, countdown, reminder buttons; reuses the quick-add entry.
6. **Quick-add screen + voice (2 days).** Native, cover-sized; on-device speech; optional ASTA answer through `LocalAi`.
7. **Real-phone pass (1 day).** On the Flip 8: all three widgets added from the cover, swipe between them, Hebrew and
   English, lock behaviour, a day of battery use. Screenshots into `docs/phone/cover-screen/built/`.

**Dependencies:** none new with RemoteViews. Glance (Apache-2.0) only if we later want Compose-style widgets, and it
needs the owner's approval first.

**Files it will touch (later):**
- `apps/mobile/android/app/src/main/kotlin/.../cover/`: providers, store, receiver, quick-add activity.
- `res/layout/cover_*.xml` and `res/xml/cover_*_info.xml` plus the Samsung meta-data files.
- `AndroidManifest.xml`: three receivers, one activity.
- `apps/web/src/lib/coverSnapshot.ts`, and one call after `notifyDataChanged()`.

## 8. Open questions only the real phone answers

1. Does `display="sub_screen"` still put a third-party widget on the Flip 8 cover (One UI 9)?
2. Can one app have three cover widgets?
3. Can our quick-add activity open on the cover display, or does One UI 9 ask to unfold?
4. What does the cover show for our widget while the phone is locked?
5. Does Android's on-device speech recognizer take Hebrew and Arabic on the Flip 8?

## Sources

- Samsung Developer, Flex Window guide (manifest attributes, `sub_screen`, `launchDisplayId`, ongoing notifications): https://developer.samsung.com/galaxy-z/flex_window.html
- Samsung Developer codelab, "Develop a widget for Flex Window" (Flip 5; enabling in Settings → Cover screen → Widgets; Remote Test Lab): https://developer.samsung.com/codelab/galaxy-z/widget-flex-window.html
- Samsung Developer blog, "Best Practices … Powered by Good Lock" (2024-01-09; MultiStar Launcher Widget; swapped min sizes): https://developer.samsung.com/sdp/blog/en/2024/01/09/best-practices-of-app-development-for-various-screen-sizespowered-by-good-lock
- Samsung Canada, "Use and customize the FlexWindow on your Galaxy Z Flip8" (2026-08-25): https://www.samsung.com/ca/support/mobile-devices/intuitive-flexwindow-galaxy-z-flip8/
- Samsung Canada, "How to customize the Cover screen on your Galaxy Z Flip8" (2026-10-28; unlock prompts): https://www.samsung.com/ca/support/mobile-devices/customize-the-cover-screen-on-your-samsung-galaxy-z-flip8/
- SammyGuru, One UI 9 FlexWindow upgrades (2026-07-23; app drawer, Now Brief, Gemini): https://sammyguru.com/one-ui-9-galaxy-z-flip-8-flexwindow-cover-screen-upgrades/
- SamMobile, One UI 9 on the Flip 8 cover screen (updated 2026-09-13; widgets from the cover, app drawer, MultiStar): https://www.sammobile.com/news/one-ui-9-amazing-galaxy-z-flip-8-cover-screen/
- SammyGuru, owner complaints about the One UI 9 cover screen: https://sammyguru.com/galaxy-z-flip-users-arent-impressed-with-one-ui-9-cover-screen-overhaul/
- Android Central on third-party widgets on the Flip 7 cover (conflicting reviews): https://www.androidcentral.com/phones/samsung-galaxy/the-samsung-galaxy-z-flip-7-cover-screen-is-somehow-worse-than-the-flip-6 and https://www.androidcentral.com/phones/samsung-galaxy/these-3-tips-help-me-make-the-most-of-my-samsung-galaxy-z-flip-7-cover-screen
- Android Developers, widget updates (30-minute minimum for `updatePeriodMillis`, WorkManager for more): https://developer.android.com/develop/ui/views/appwidgets/advanced
- Android Developers, Glance widgets (updates, limits of RemoteViews): https://developer.android.com/develop/ui/compose/glance/glance-app-widget and https://developer.android.com/develop/ui/compose/glance/build-ui
- Android emulator secondary displays (extended controls): https://developer.android.com/studio/run/emulator-extended-controls
- Samsung forum: the Flip 5 emulator skin has no cover screen: https://forum.developer.samsung.com/t/emulator-skin-for-galaxy-z-flip5-folded/26728
- Samsung Developer news, Flip 8 in Remote Test Lab (2026-07-29): https://developer.samsung.com/sdp/news/en/2026/07/29/july-2026-samsung-dev-insight
