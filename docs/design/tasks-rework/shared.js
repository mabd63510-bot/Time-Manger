// Tasks page rework: shared sample data, the proposed day rule and the app shell (mockups only, not app code).
// Open a mockup with ?lang=he for Hebrew (right to left).
export const lang = new URLSearchParams(location.search).get("lang") === "he" ? "he" : "en";
document.documentElement.lang = lang;
document.documentElement.dir = lang === "he" ? "rtl" : "ltr";

const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
  cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  tasks: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8M13 12h8M13 18h8"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flag: '<path d="M4 22V4"/><path d="M4 4h12l-2 4 2 4H4"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4M9 13h.01M15 13h.01M2 14v2M22 14v2"/>',
  play: '<path d="m7 4 13 8-13 8z"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v7H2v-7z"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  pencil: '<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
};
export const icon = (n, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

const S = {
  en: {
    app: "Time Manger", home: "Home", calendar: "Calendar", tasks: "Tasks", settings: "Settings", more: "More",
    today: "Today", tomorrow: "Tomorrow", upcoming: "Upcoming", overdue: "Overdue", nodate: "No date", done: "Done",
    newTask: "New task", session: "Session", due: "Due", allDay: "end of day", min: "min", h: "h",
    high: "High", medium: "Medium", low: "Low", inProgress: "In progress", wasDue: "was due",
    cat: { study: "Study", personal: "Personal", home: "Home", work: "Work" },
    quick: "Add a task: “Physics quiz Tuesday 9:00 #Study !high”",
  },
  he: {
    app: "Time Manger", home: "בית", calendar: "יומן", tasks: "משימות", settings: "הגדרות", more: "עוד",
    today: "היום", tomorrow: "מחר", upcoming: "בהמשך", overdue: "באיחור", nodate: "ללא תאריך", done: "הושלמו",
    newTask: "משימה חדשה", session: "זמן עבודה", due: "עד", allDay: "עד סוף היום", min: "דק׳", h: "שע׳",
    high: "גבוהה", medium: "בינונית", low: "נמוכה", inProgress: "בתהליך", wasDue: "היה עד",
    cat: { study: "לימודים", personal: "אישי", home: "בית", work: "עבודה" },
    quick: "הוספת משימה: ״בוחן בפיזיקה שלישי 9:00 #לימודים !גבוהה״",
  },
};
export const t = S[lang];

// Today in the mockups: Sunday 13 December 2026, 09:40, Asia/Jerusalem.
export const TODAY = "2026-12-13";
export const NOW = "09:40";

// Deadlines and sessions are local (Asia/Jerusalem) wall times. dateOnly = "by the end of the day" (stored 23:59).
export const tasks = [
  { id: 1, en: "Submit lab report – Chemistry", he: "הגשת דו״ח מעבדה – כימיה", cat: "study", prio: "high", due: "2026-12-11T14:00", status: "progress", est: 60 },
  { id: 2, en: "Read chapter 4 – Statistics", he: "קריאת פרק 4 – סטטיסטיקה", cat: "study", prio: "high", due: "2026-12-13T18:00", est: 90, sessions: [["2026-12-13", "10:00", "11:30"]] },
  { id: 3, en: "Pay the electricity bill", he: "תשלום חשבון חשמל", cat: "home", prio: "medium", due: "2026-12-13", dateOnly: true },
  { id: 4, en: "Call Dana about the trip", he: "להתקשר לדנה לגבי הטיול", cat: "personal", prio: "low", due: "2026-12-13T20:00" },
  { id: 5, en: "Prepare slides for Monday's meeting", he: "הכנת מצגת לפגישה של יום שני", cat: "work", prio: "high", due: "2026-12-14T12:00", est: 120, sessions: [["2026-12-13", "16:00", "17:30"]] },
  { id: 6, en: "Gym – upper body", he: "חדר כושר – פלג גוף עליון", cat: "personal", prio: "medium", due: "2026-12-13T08:00", status: "done", doneAt: "07:55" },
  { id: 7, en: "Physics quiz 3", he: "בוחן 3 בפיזיקה", cat: "study", prio: "high", due: "2026-12-14T09:00" },
  { id: 8, en: "Buy a birthday gift for Noa", he: "לקנות מתנת יום הולדת לנועה", cat: "personal", prio: "medium", due: "2026-12-14T19:00" },
  { id: 9, en: "Passport renewal appointment", he: "תור לחידוש דרכון", cat: "personal", prio: "medium", due: "2026-12-15T11:00" },
  { id: 10, en: "Weekly team report", he: "דו״ח שבועי לצוות", cat: "work", prio: "medium", due: "2026-12-15T17:00", est: 45 },
  { id: 11, en: "History essay – first draft", he: "עבודה בהיסטוריה – טיוטה ראשונה", cat: "study", prio: "high", due: "2026-12-16", dateOnly: true, est: 180, sessions: [["2026-12-15", "18:00", "20:00"], ["2026-12-16", "09:00", "10:00"]] },
  { id: 12, en: "Fill in the dentist forms", he: "למלא טפסים לרופא השיניים", cat: "home", prio: "low", due: "2026-12-17T10:00" },
  { id: 13, en: "Sprint planning notes", he: "סיכום תכנון ספרינט", cat: "work", prio: "medium", due: "2026-12-17T15:00" },
  { id: 14, en: "Statistics homework 5", he: "שיעורי בית 5 בסטטיסטיקה", cat: "study", prio: "medium", due: "2026-12-18T12:00", est: 90 },
  { id: 15, en: "Learn Git branching", he: "ללמוד branching ב-Git", cat: "study", prio: "low" },
  { id: 16, en: "Clear out the wardrobe", he: "לסדר את הארון", cat: "home", prio: "low" },
  { id: 17, en: "Book a weekend in the north", he: "להזמין סופ״ש בצפון", cat: "personal", prio: "medium" },
];
export const title = (x) => x[lang];
export const dayOf = (x) => (x.due ? x.due.slice(0, 10) : null);
export const timeOf = (x) => (x.due && !x.dateOnly ? x.due.slice(11, 16) : null);
export const isOpen = (x) => x.status !== "done";

/** The proposed day rule. A task belongs to its deadline day (local time), and also shows on each day it has a
 *  work session. Today also lists overdue open tasks and tasks with no date. */
export function forDay(day) {
  const due = tasks.filter((x) => dayOf(x) === day && isOpen(x));
  const sess = tasks.filter((x) => isOpen(x) && dayOf(x) !== day && (x.sessions || []).some((s) => s[0] === day));
  const done = tasks.filter((x) => x.status === "done" && dayOf(x) === day);
  const byTime = (a, b) => (timeOf(a) ?? "23:59").localeCompare(timeOf(b) ?? "23:59");
  return { due: due.sort(byTime), sess, done };
}
export const overdue = () => tasks.filter((x) => isOpen(x) && x.due && dayOf(x) < TODAY);
export const noDate = () => tasks.filter((x) => isOpen(x) && !x.due);
export const sessionOn = (x, day) => (x.sessions || []).find((s) => s[0] === day);

export function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const loc = lang === "he" ? "he-IL" : "en-GB";
export const fmtDay = (day, opts = { weekday: "long", day: "numeric", month: "long" }) => new Intl.DateTimeFormat(loc, { ...opts, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
export const weekday = (day, w = "short") => fmtDay(day, { weekday: w });
export const dayNum = (day) => Number(day.slice(8, 10));
export function relDay(day) {
  if (day === TODAY) return t.today;
  if (day === addDays(TODAY, 1)) return t.tomorrow;
  return fmtDay(day, { weekday: "long", day: "numeric", month: "short" });
}

export const catChip = (x) => `<span class="chip cat-${x.cat}">${t.cat[x.cat]}</span>`;
export const catDot = (x) => `<span class="dot cat-${x.cat}" title="${t.cat[x.cat]}"></span>`;
export const prio = (x, label = false) => (x.prio === "low" && !label ? "" : `<span class="prio ${x.prio}">${icon("flag")}${label || x.prio !== "low" ? t[x.prio] : ""}</span>`);
// "1h 30m" / "1:30 שע׳"; times are wrapped as left-to-right so "10:00–11:30" never flips in Hebrew.
export const ltr = (s) => `<span dir="ltr" style="unicode-bidi:isolate">${s}</span>`;
export const dur = (m) => {
  const h = Math.floor(m / 60), r = m % 60;
  if (lang === "he") return m < 60 ? `${m} ${t.min}` : `${ltr(r ? `${h}:${String(r).padStart(2, "0")}` : String(h))} ${t.h}`;
  return m < 60 ? `${m} min` : `${h}h${r ? ` ${r}m` : ""}`;
};
export const sessChip = (s) => `<span class="chip sess">${icon("clock")}${t.session} ${ltr(`${s[1]}–${s[2]}`)}</span>`;
export const overChip = (x) => `<span class="chip over">${icon("alert")}${t.wasDue} ${fmtDay(dayOf(x), { weekday: "short", day: "numeric" })}</span>`;
export const timeLabel = (x) => (!x.due ? "" : timeOf(x) ? ltr(timeOf(x)) : t.allDay);
export const check = (x) => `<span class="check ${x.status === "done" ? "done" : x.prio}">${x.status === "done" ? icon("check") : ""}</span>`;

/** App shell: glass rail + top bar on desktop, top bar + floating tab bar on phone. */
export function shell({ title: pageTitle, sub = fmtDay(TODAY), actions = "", tag }) {
  const nav = [["home", t.home], ["cal", t.calendar], ["tasks", t.tasks], ["gear", t.settings]];
  document.body.innerHTML = `
  ${tag ? `<div class="label-tag">${tag}</div>` : ""}
  <div class="app">
    <nav class="rail" aria-label="Main navigation"><div class="brand">${t.app}</div>
      ${nav.map(([i, l]) => `<a href="#" class="${i === "tasks" ? "on" : ""}">${icon(i)}${l}</a>`).join("")}
    </nav>
    <div class="main">
      <header class="topbar"><div><h1>${pageTitle}</h1><div class="sub">${sub}</div></div>
        <div class="end">${actions}<span class="round">${icon("bell")}</span>
          <span class="langs"><span class="${lang === "en" ? "on" : ""}">EN</span><span class="${lang === "he" ? "on" : ""}">עב</span><span>ع</span></span></div>
      </header>
      <main class="content" id="content"></main>
    </div>
  </div>
  <button class="fab-asta" aria-label="ASTA">${icon("bot")}</button>
  <nav class="tabbar" aria-label="Main navigation">
    ${[["home", t.home], ["cal", t.calendar], ["tasks", t.tasks], ["more", t.more]].map(([i, l]) => `<a href="#" class="${i === "tasks" ? "on" : ""}">${icon(i)}${l}</a>`).join("")}
  </nav>`;
  return document.getElementById("content");
}
