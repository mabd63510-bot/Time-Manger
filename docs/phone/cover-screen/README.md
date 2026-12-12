# Galaxy Z Flip 8 cover screen — 5 designs

Status: **designs for the owner to choose from; nothing built.** (Owner rule: designs are shown first, built only after a "V".)

## Size and shape

- 948 × 1048 px, 4.1", ~342 ppi, up to 120 Hz (Wikipedia, devicespecifications; see `../asta-on-phone-study.md` §1).
- Every PNG here is exactly 948 × 1048, transparent outside the rounded corners.
- The two rear cameras sit inside the screen at the bottom-left (drawn as black circles). This is **assumed from the
  Flip 7's FlexWindow**; Samsung has not published a Flip 8 cutout drawing. All designs keep content away from that corner.
- Source: `cover-designs.html` (open in a browser). PNGs rendered from it with Playwright at 1:1.

## Which features, and why

The cover screen is for **a 3-second glance or one tap while the phone is closed**. Typing is slow there, so:

| Feature | Why it belongs on the cover |
|---|---|
| Next event + time until it starts | The most common question: "where do I need to be, and when?" |
| Today's top tasks with a tick box | One tap to finish a task without opening the phone |
| Due reminders with Snooze / Done | Reminders fire while the phone is closed |
| Quick add (voice first) | Capture an idea in one breath; typing on 4.1" is slow |
| ASTA by voice | Hands-free questions ("what's next?"); answers are short enough for the small screen |

Left out on purpose: charts, settings, documents, the full calendar grid, editing — they need the big screen.
The ASTA voice design assumes the on-device AI chosen in `../asta-on-phone-study.md`.

## The 5 designs

| # | File | Idea | Best for |
|---|---|---|---|
| 1 | `cover-1-now-card.png` | **Now card** (dark): one big card with the next event and a countdown, the top task under it, three round buttons (Done, Add, ASTA mic) beside the cameras | Glance-and-go; dark saves battery on AMOLED |
| 2 | `cover-2-agenda-strip.png` | **Agenda strip** (beige): the rest of today on a time rail, "Now" highlighted, "Tomorrow ›" to swipe | People with many events per day |
| 3 | `cover-3-tasks-first-hebrew.png` | **Tasks first** (white, shown in Hebrew RTL): progress ring "2/5", big tick boxes, + button | Task-driven days; shows that RTL works on the cover |
| 4 | `cover-4-asta-voice.png` | **ASTA voice** (dark): ASTA's last answer, a big hold-to-talk orb, quick prompts (What's next? / Add a task / Snooze) | Hands-free use, walking, cooking |
| 5 | `cover-5-widget-grid.png` | **Widget grid** (light glass): tiles for Next, Due today, a live Reminder with Snooze/Done, and a quick-add bar with mic | A bit of everything; closest to Samsung's own widget style |

All use only the app's colors (one blue accent `#2b66c9`, beige `#f4eee4`, ink, white; near-black for the dark ones),
large text (≥ 26 px, about 2 mm on this screen) and tap targets ≥ 104 px (about 7.7 mm, above the 48 dp guideline).

## How it would be built (later, after the owner picks)

Android does not let a normal app draw the Flip cover screen directly; the supported ways are a home-screen
**widget** placed on FlexWindow, or a full app allowed on the cover via Samsung's Labs / Good Lock MultiStar.
Plan: one Android widget (Jetpack Glance, Kotlin) that reads the next event, top tasks and due reminders from the app,
with the chosen design. Needs owner approval for the Glance dependency.
