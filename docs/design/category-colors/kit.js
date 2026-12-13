// Category colors: shared sample data and screens for the three suggestions (mockups only, not app code).
// Open a page with ?view=tasks or ?view=calendar, and &lang=he for Hebrew (right to left).
const q = new URLSearchParams(location.search);
export const lang = q.get("lang") === "he" ? "he" : "en";
export const view = q.get("view") === "calendar" ? "calendar" : "tasks";
document.documentElement.lang = lang;
document.documentElement.dir = lang === "he" ? "rtl" : "ltr";

const P = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
  cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  tasks: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8M13 12h8M13 18h8"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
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
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/>',
  // category icons
  book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5V4.5M8 7h8"/>',
  case: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  heart: '<path d="M20.8 8.6a5 5 0 0 0-8.8-3.2 5 5 0 0 0-8.8 3.2C3.2 14 12 20 12 20s8.8-6 8.8-11.4z"/>',
  house: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5M10 21v-6h4v6"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
};
export const icon = (n, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

// Each category: a name, an icon (so color is never the only clue) and one of the app's 8 category colors.
export const CATS = {
  study: { en: "Study", he: "לימודים", icon: "book", tok: 1 },
  work: { en: "Work", he: "עבודה", icon: "case", tok: 2 },
  personal: { en: "Personal", he: "אישי", icon: "heart", tok: 3 },
  home: { en: "Home", he: "בית", icon: "house", tok: 4 },
  none: { en: "No category", he: "ללא קטגוריה", icon: "tag", tok: 0 },
};
export const catName = (c) => CATS[c][lang];

const S = {
  en: { app: "Time Manger", home: "Home", calendar: "Calendar", tasks: "Tasks", settings: "Settings", more: "More", today: "Today",
    overdue: "Overdue", nodate: "No date", todo: "To do", prog: "In progress", done: "Done", doToday: "Do today", newTask: "New task",
    start: "Start", complete: "Complete", session: "Session", due: "Due", endOfDay: "end of day", wasDue: "Was due Fri 11", missed: "Missed",
    week: "Week", day: "Day", month: "Month", list: "List", newEvent: "New event", doneAt: "Done 07:55", tasksN: (n) => `${n} ${n === 1 ? "task" : "tasks"}`,
    show: "Show", legend: "Categories", closed: "1 canceled or missed on this day", allPr: "All priorities", allCat: "All categories" },
  he: { app: "Time Manger", home: "בית", calendar: "יומן", tasks: "משימות", settings: "הגדרות", more: "עוד", today: "היום",
    overdue: "באיחור", nodate: "ללא תאריך", todo: "לביצוע", prog: "בתהליך", done: "הושלמו", doToday: "להיום", newTask: "משימה חדשה",
    start: "התחלה", complete: "סיום", session: "זמן עבודה", due: "עד", endOfDay: "עד סוף היום", wasDue: "היה עד יום ו׳ 11", missed: "הוחמץ",
    week: "שבוע", day: "יום", month: "חודש", list: "רשימה", newEvent: "אירוע חדש", doneAt: "הושלמה 07:55", tasksN: (n) => (n === 1 ? "משימה אחת" : `${n} משימות`),
    show: "הצגה", legend: "קטגוריות", closed: "משימה אחת בוטלה או הוחמצה ביום הזה", allPr: "כל העדיפויות", allCat: "כל הקטגוריות" },
};
export const t = S[lang];
export const ltr = (s) => `<span dir="ltr" style="unicode-bidi:isolate">${s}</span>`;

// Tasks on today's board (Sunday 13 December 2026).
const TASKS = {
  overdue: [{ en: "Submit lab report – Chemistry", he: "הגשת דו״ח מעבדה – כימיה", cat: "study", prio: "high" }],
  nodate: [
    { en: "Learn Git branching", he: "ללמוד branching ב-Git", cat: "study", prio: "low" },
    { en: "Clear out the wardrobe", he: "לסדר את הארון", cat: "home", prio: "low" },
    { en: "Book a weekend in the north", he: "להזמין סופ״ש בצפון", cat: "personal", prio: "medium" },
  ],
  todo: [
    { en: "Prepare slides for Monday's meeting", he: "הכנת מצגת לפגישה של יום שני", cat: "work", prio: "high", due: "Mon 12:00", dueHe: "יום ב׳ 12:00", sess: "16:00–17:30", est: "2h" },
    { en: "Call Dana about the trip", he: "להתקשר לדנה לגבי הטיול", cat: "personal", prio: "low", time: "20:00" },
    { en: "Renew the car insurance", he: "לחדש את ביטוח הרכב", cat: "none", prio: "medium", time: "eod" },
    { en: "Pay the electricity bill", he: "תשלום חשבון חשמל", cat: "home", prio: "medium", time: "eod" },
  ],
  prog: [{ en: "Read chapter 4 – Statistics", he: "קריאת פרק 4 – סטטיסטיקה", cat: "study", prio: "high", time: "18:00", sess: "10:00–11:30", est: "1h 30m" }],
  done: [{ en: "Gym – upper body", he: "חדר כושר – פלג גוף עליון", cat: "personal", prio: "medium", done: true }],
};

// Calendar week Sun 13 – Sat 19 Dec. kind: event | session (planned work time for a task) | deadline.
export const EVENTS = [
  [0, "08:30", "10:00", "event", "study", "Lecture: Statistics", "הרצאה: סטטיסטיקה"],
  [0, "10:00", "11:30", "session", "study", "Read chapter 4", "קריאת פרק 4"],
  [0, "13:00", "14:00", "event", "personal", "Lunch with Maya", "ארוחת צהריים עם מאיה"],
  [0, "14:30", "15:00", "event", "none", "Call the bank", "שיחה עם הבנק"],
  [0, "16:00", "17:30", "session", "work", "Slides for Monday", "מצגת ליום שני"],
  [0, "18:00", "18:30", "deadline", "study", "Read chapter 4", "קריאת פרק 4"],
  [0, "20:00", "20:30", "deadline", "personal", "Call Dana", "להתקשר לדנה"],
  [1, "09:00", "09:30", "deadline", "study", "Physics quiz 3", "בוחן 3 בפיזיקה"],
  [1, "09:30", "10:00", "event", "work", "Team stand-up", "עדכון צוות"],
  [1, "11:00", "13:00", "event", "study", "Physics lab", "מעבדת פיזיקה"],
  [1, "12:00", "12:30", "deadline", "work", "Slides due", "הגשת מצגת"],
  [1, "18:00", "19:00", "event", "personal", "Gym", "חדר כושר", true],
  [2, "11:00", "12:00", "event", "personal", "Passport office", "משרד הפנים – דרכון"],
  [2, "14:00", "15:30", "event", "work", "Client meeting", "פגישה עם לקוח"],
  [2, "18:00", "20:00", "session", "study", "History essay", "עבודה בהיסטוריה"],
  [3, "10:00", "11:30", "event", "study", "Lecture: History", "הרצאה: היסטוריה"],
  [3, "16:00", "17:00", "event", "home", "Plumber visit", "ביקור אינסטלטור"],
  [4, "10:00", "10:30", "deadline", "home", "Dentist forms", "טפסים לרופא שיניים"],
  [4, "15:00", "16:00", "event", "work", "Sprint planning", "תכנון ספרינט"],
  [5, "12:00", "12:30", "deadline", "study", "Statistics HW 5", "ש״ב 5 בסטטיסטיקה"],
  [5, "19:00", "21:00", "event", "personal", "Family dinner", "ארוחת שישי עם המשפחה"],
  [6, "08:00", "12:00", "event", "personal", "Hike – Nahal Amud", "טיול בנחל עמוד"],
];
const DAYS = ["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"];
const loc = lang === "he" ? "he-IL" : "en-GB";
const fmt = (d, o) => new Intl.DateTimeFormat(loc, { ...o, timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** The category marker used by every style: icon + name, colored by the category. */
export const chip = (c, cls = "") => `<span class="cchip c-${c} ${cls}">${icon(CATS[c].icon)}${catName(c)}</span>`;
const dot = (c) => `<span class="cdot c-${c}" title="${catName(c)}">${icon(CATS[c].icon)}</span>`;

function shell(active, tag, actions) {
  const nav = [["home", t.home], ["cal", t.calendar], ["tasks", t.tasks], ["gear", t.settings]];
  document.body.innerHTML = `
  <div class="label-tag">${tag}</div>
  <div class="app">
    <nav class="rail" aria-label="Main navigation"><div class="brand">${t.app}</div>
      ${nav.map(([i, l]) => `<a href="#" class="${i === active ? "on" : ""}">${icon(i)}${l}</a>`).join("")}</nav>
    <div class="main">
      <header class="topbar"><div><h1>${active === "cal" ? t.calendar : t.tasks}</h1><div class="sub">${fmt(DAYS[0], { weekday: "long", day: "numeric", month: "long" })}</div></div>
        <div class="end">${actions}<span class="round">${icon("bell")}</span>
          <span class="langs"><span class="${lang === "en" ? "on" : ""}">EN</span><span class="${lang === "he" ? "on" : ""}">עב</span><span>ع</span></span></div>
      </header>
      <main class="content" id="content"></main>
    </div>
  </div>
  <button class="fab-asta" aria-label="ASTA">${icon("bot")}</button>
  <nav class="tabbar" aria-label="Main navigation">
    ${[["home", t.home], ["cal", t.calendar], ["tasks", t.tasks], ["more", t.more]].map(([i, l]) => `<a href="#" class="${i === active ? "on" : ""}">${icon(i)}${l}</a>`).join("")}</nav>`;
  return document.getElementById("content");
}

// ---------- Tasks board ----------
function card(x, style, col) {
  const title = x[lang];
  const ring = x.done ? `<span class="ring done">${icon("check")}</span>` : `<span class="ring ${x.prio}"></span>`;
  const when = x.done ? t.doneAt : x.due ? `${t.due} ${lang === "he" ? x.dueHe : x.due}` : x.time === "eod" ? `${icon("flag")}${t.endOfDay}` : x.time ? `${icon("flag")}${ltr(x.time)}` : "";
  const catPart = style === "dot" ? `<span class="cname">${dot(x.cat)}${catName(x.cat)}</span>` : chip(x.cat, style === "tint" ? "solid" : "");
  const pr = x.prio === "low" ? "" : `<span class="prio ${x.prio}">${icon("flag")}${lang === "he" ? (x.prio === "high" ? "גבוהה" : "בינונית") : x.prio === "high" ? "High" : "Medium"}</span>`;
  const acts = x.done ? "" : col === "prog" ? `<span class="btn sm primary">${icon("check")}${t.complete}</span>` : `<span class="btn sm">${icon("play")}${t.start}</span><span class="btn sm primary">${icon("check")}${t.complete}</span>`;
  return `<article class="tcard s-${style} c-${x.cat} ${x.done ? "is-done" : ""}">
    <div class="top">${ring}<h3>${title}</h3>${pr}</div>
    <div class="meta">${catPart}<span>${when}</span>${x.sess ? `<span class="chip sess">${icon("clock")}${t.session} ${ltr(x.sess)}</span>` : ""}${x.est ? `<span>${icon("timer")}${x.est}</span>` : ""}</div>
    <div class="acts">${acts}<span class="sp"></span><span class="more">${icon("more")}</span></div></article>`;
}
function mini(x, style, over) {
  const mark = style === "dot" ? dot(x.cat) : style === "tint" ? `<span class="mchip c-${x.cat}">${icon(CATS[x.cat].icon)}</span>` : "";
  return `<div class="mini s-${style} c-${x.cat}">${mark}<span class="ring ${x.prio}"></span><div class="mt"><b>${x[lang]}</b>${over ? `<small><span class="badge-miss">${icon("alert")}${t.missed}</span>${t.wasDue}</small>` : `<small>${catName(x.cat)}</small>`}</div><span class="do">${t.doToday}</span><span class="more">${icon("more")}</span></div>`;
}
function dayStrip(style) {
  const counts = [5, 3, 3, 1, 2, 1, 0];
  const mix = [["study", "work", "personal", "home", "none"], ["study", "work", "personal"], ["personal", "work", "study"], ["home"], ["home", "work"], ["study"], []];
  return `<div class="strip"><span class="nav">${icon("left", "flip")}</span>${DAYS.map((d, i) => `<div class="dp ${i === 0 ? "on" : ""}"><span class="wd">${i === 0 ? t.today : fmt(d, { weekday: "short" })}</span><span class="dn">${Number(d.slice(8))}</span><span class="cnt">${t.tasksN(counts[i])}</span>${style === "dot" ? `<span class="mix">${mix[i].map((c) => `<i class="c-${c}"></i>`).join("")}</span>` : ""}</div>`).join("")}<span class="nav">${icon("right", "flip")}</span></div>`;
}

export function tasksView(style, tag) {
  const el = shell("tasks", tag, `<span class="btn primary desk-only">${icon("plus")}${t.newTask}</span>`);
  const col = (k, name, items) => `<section class="col soft k-${k}"><h2>${name}<span class="n">${items.length}</span></h2>${items.map((x) => card(x, style, k)).join("")}${k === "done" ? `<div class="fold">${icon("down")}${t.closed}</div>` : ""}</section>`;
  el.innerHTML = `${dayStrip(style)}
  <div class="bar"><span class="ttl">${t.today} · ${fmt(DAYS[0], { weekday: "long", day: "numeric", month: "long" })}</span><span class="end"><span class="sel">${t.allCat}${icon("down")}</span><span class="sel">${t.allPr}${icon("down")}</span></span></div>
  ${style === "dot" ? legend() : ""}
  <section class="lane over"><h2>${icon("alert")}${t.overdue} · 1</h2><div class="row">${TASKS.overdue.map((x) => mini(x, style, true)).join("")}</div></section>
  <section class="lane soft"><h2>${icon("inbox")}${t.nodate} · 3</h2><div class="row">${TASKS.nodate.map((x) => mini(x, style)).join("")}</div></section>
  <div class="seg"><span class="on">${t.todo} · 4</span><span>${t.prog} · 1</span><span>${t.done} · 1</span></div>
  <div class="board">${col("todo", t.todo, TASKS.todo)}${col("prog", t.prog, TASKS.prog)}${col("done", t.done, TASKS.done)}</div>`;
}

// ---------- Calendar ----------
function legend(off = "") {
  return `<div class="legend"><span class="lt">${t.legend}</span>${["study", "work", "personal", "home", "none"].map((c) => `<span class="lchip c-${c} ${c === off ? "off" : ""}">${dot(c)}${catName(c)}${icon(c === off ? "eyeoff" : "eye", "eye")}</span>`).join("")}</div>`;
}
const mins = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
function block(e, style, H0, PX) {
  const [, a, b, kind, c, en, he, done] = e;
  const top = ((mins(a) - H0 * 60) / 60) * PX;
  const h = Math.max(kind === "deadline" ? 20 : 24, ((mins(b) - mins(a)) / 60) * PX - 3);
  const kindIcon = kind === "session" ? icon("clock") : kind === "deadline" ? icon("flag") : done ? icon("check") : "";
  const mark = style === "dot" ? dot(c) : style === "tint" ? "" : `<span class="bi">${icon(CATS[c].icon)}</span>`;
  const time = kind === "deadline" ? ltr(a) : ltr(`${a}–${b}`);
  return `<div class="blk s-${style} k-${kind} c-${c} ${done ? "is-done" : ""}" style="top:${top}px;height:${h}px">
    <div class="bt">${mark}${style === "tint" && kindIcon ? `<span class="ki">${kindIcon}</span>` : ""}<b>${lang === "he" ? he : en}</b>${style !== "tint" && kindIcon ? `<span class="ki">${kindIcon}</span>` : ""}</div>
    ${h > 34 ? `<div class="bm">${time}${style === "tint" && h > 52 ? ` · ${icon(CATS[c].icon)}${catName(c)}` : ""}</div>` : ""}</div>`;
}

export function calendarView(style, tag) {
  const el = shell("cal", tag, `<span class="btn primary desk-only">${icon("plus")}${t.newEvent}</span>`);
  const phone = matchMedia("(max-width: 767px)").matches;
  const H0 = 8, H1 = phone ? 21 : 21, PX = phone ? 50 : 41;
  const hours = Array.from({ length: H1 - H0 }, (_, i) => H0 + i);
  const days = phone ? [0] : [0, 1, 2, 3, 4, 5, 6];
  const tools = `<div class="ctools"><span class="nav">${icon("left", "flip")}</span><span class="btn sm">${t.today}</span><span class="nav">${icon("right", "flip")}</span>
    <b class="range">${phone ? fmt(DAYS[0], { weekday: "long", day: "numeric", month: "long" }) : ltr(lang === "he" ? "13–19 בדצמבר 2026" : "13–19 December 2026")}</b>
    <span class="views">${[t.month, t.week, t.day, t.list].map((v, i) => `<span class="${(phone ? i === 2 : i === 1) ? "on" : ""}">${v}</span>`).join("")}</span></div>`;
  el.innerHTML = `${tools}${style === "dot" ? legend("home") : ""}
  <div class="cal soft ${phone ? "one" : ""}">
    <div class="chead"><span></span>${days.map((d) => `<span class="${d === 0 ? "today" : ""}">${fmt(DAYS[d], { weekday: "short" })} <b>${Number(DAYS[d].slice(8))}</b></span>`).join("")}</div>
    <div class="cbody" style="height:${hours.length * PX}px">
      <div class="hours">${hours.map((h) => `<span style="height:${PX}px">${ltr(`${String(h).padStart(2, "0")}:00`)}</span>`).join("")}</div>
      ${days.map((d) => `<div class="dcol ${d === 0 ? "today" : ""}" style="background-size:100% ${PX}px">${EVENTS.filter((e) => e[0] === d && !(style === "dot" && e[4] === "home")).map((e) => block(e, style, H0, PX)).join("")}${d === 0 ? `<div class="now" style="top:${((mins("09:40") - H0 * 60) / 60) * PX}px"></div>` : ""}</div>`).join("")}
    </div>
  </div>`;
}
