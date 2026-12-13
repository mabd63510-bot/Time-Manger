// Home rework: three suggestions (mockups only, not app code).
// Open index.html?design=a|b|c&theme=work|study|none (&lang=he for Hebrew). "theme" is the category of the
// event happening now; "none" means no event right now (the calm default).
import { lang, icon, ltr } from "../category-colors/kit.js";

const q = new URLSearchParams(location.search);
const design = q.get("design") || "a";
const theme = q.get("theme") || "work";
const he = lang === "he";
const T = (en, hw) => (he ? hw : en);
const phone = matchMedia("(max-width: 767px)").matches;

const X = {
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', note: '<path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
};
const ic = (n, cls = "") => (X[n] ? `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${X[n]}</svg>` : icon(n, cls));
const CAT = {
  work: { en: "Work", he: "עבודה", i: "case" }, study: { en: "Study", he: "לימודים", i: "book" },
  personal: { en: "Personal", he: "אישי", i: "heart" }, home: { en: "Home", he: "בית", i: "house" },
};
const cat = (c) => `<span class="cat c-${c}">${icon(CAT[c].i)}${CAT[c][lang]}</span>`;
const t = (s) => ltr(s);

// ---- sample day (Sunday 13 Dec, now 13:40) ----
const NOWS = {
  work: {
    c: "work", title: T("Work", "עבודה"), place: T("Office · Herzliya", "משרד · הרצליה"), from: "09:00", to: "17:00", pct: 59, left: T("3 h 20 min left", "נשארו 3 שע׳ ו-20 דק׳"),
    ready: [[1, T("Send the weekly report", "לשלוח את הדוח השבועי"), "10:15"], [1, T("Reply to Dana about the budget", "לענות לדנה על התקציב"), "11:40"], [0, T("Prepare the Q1 slides", "להכין את מצגת הרבעון"), T("due 17:00", "עד 17:00")]],
    next: { c: "study", title: T("Lecture: Statistics", "הרצאה: סטטיסטיקה"), from: "18:00", to: "19:30", in: T("in 4 h 20 min", "בעוד 4 שע׳ ו-20 דק׳"), ready: [0, 1] },
  },
  study: {
    c: "study", title: T("Lecture: Statistics", "הרצאה: סטטיסטיקה"), place: T("Hall 3 · Campus", "אולם 3 · קמפוס"), from: "18:00", to: "19:30", pct: 44, left: T("50 min left", "נשארו 50 דק׳"),
    ready: [[1, T("Read chapter 4", "לקרוא את פרק 4"), "16:30"], [0, T("Write down 3 questions", "לרשום 3 שאלות"), T("due 19:30", "עד 19:30")]],
    next: { c: "personal", title: T("Gym", "חדר כושר"), from: "20:30", to: "21:30", in: T("in 1 h 50 min", "בעוד שעה ו-50 דק׳"), ready: [0, 0] },
  },
};
const now = NOWS[theme] ?? null;
const nowTime = theme === "study" ? "18:40" : "13:40";
const KEY = [
  ["home", T("Pay the electricity bill", "לשלם את חשבון החשמל"), T("due end of day", "עד סוף היום"), "high"],
  ["personal", T("Call Dana about the trip", "להתקשר לדנה לגבי הטיול"), T("due 21:00", "עד 21:00"), "medium"],
  ["study", T("Read chapter 4", "לקרוא את פרק 4"), T("for Lecture: Statistics", "להרצאה: סטטיסטיקה"), "medium"],
];
const AGENDA = [
  ["work", "09:00", "17:00", T("Work", "עבודה"), theme === "work" ? "now" : "past"],
  ["study", "18:00", "19:30", T("Lecture: Statistics", "הרצאה: סטטיסטיקה"), theme === "study" ? "now" : theme === "work" ? "" : "past"],
  ["personal", "20:30", "21:30", T("Gym", "חדר כושר"), ""],
];
const done = (r) => r.filter((x) => x[0]).length;

// ---- shared pieces ----
function shell(label) {
  document.body.className = `th-${now ? now.c : "none"} ${now ? "tinted" : ""}`;
  const nav = [["home", T("Home", "בית")], ["cal", T("Calendar", "יומן")], ["tasks", T("Tasks", "משימות")], ["gear", T("Settings", "הגדרות")]];
  document.body.innerHTML = `
  <div class="label-tag">${label}</div>
  <div class="app">
    <nav class="rail"><div class="brand">Time Manger</div>${nav.map(([i, l]) => `<a class="${i === "home" ? "on" : ""}">${icon(i)}${l}</a>`).join("")}</nav>
    <div class="main">
      <header class="topbar"><div><h1>${T("Home", "בית")}</h1><div class="sub">${T("Sunday, 13 December", "יום ראשון, 13 בדצמבר")} · ${t(nowTime)}</div></div>
        <div class="end"><span class="round">${icon("bell")}</span><span class="langs"><span class="${he ? "" : "on"}">EN</span><span class="${he ? "on" : ""}">עב</span><span>ع</span></span></div></header>
      <main class="content" id="content"></main>
    </div>
  </div>
  <button class="fab-asta" aria-label="ASTA">${icon("bot")}</button>
  <nav class="tabbar">${[["home", T("Home", "בית")], ["cal", T("Calendar", "יומן")], ["tasks", T("Tasks", "משימות")], ["more", T("More", "עוד")]].map(([i, l]) => `<a class="${i === "home" ? "on" : ""}">${icon(i)}${l}</a>`).join("")}</nav>`;
  return document.getElementById("content");
}
const checklist = (rows) => rows.map(([on, txt, when]) => `<div class="ck ${on ? "off" : ""}"><span class="bx ${on ? "on" : ""}">${on ? icon("check") : ""}</span><span class="t">${txt}</span><small>${t(when)}</small></div>`).join("");
const progress = (rows) => {
  const d = done(rows), n = rows.length;
  return `<div class="row" style="gap:8px"><div class="bar-p ${d === n ? "done" : ""}" style="flex:1"><i style="width:${(100 * d) / n}%"></i></div><b class="small">${t(`${d}/${n}`)}</b></div>`;
};
const readyPill = ([d, n]) => (n === 0 ? "" : d === n ? `<span class="pill ready">${ic("list")}${T("Ready", "מוכן")}</span>` : `<span class="pill left">${ic("list")}${t(`${d}/${n}`)} ${T("ready", "מוכן")}</span>`);
const keyTasks = (n = 3) => `<div class="glass pad"><div class="h2">${T("Today's key tasks", "המשימות החשובות להיום")}<span class="end">${T("All tasks", "כל המשימות")}</span></div>
  ${KEY.slice(0, n).map(([c, title, due, pr]) => `<div class="kt"><span class="check ${pr}"></span><div class="tt"><b>${title}</b><small>${cat(c)}${t(due)}</small></div><span class="act btn sm">${icon("check")}${T("Done", "בוצע")}</span></div>`).join("")}</div>`;
const quickAdd = () => `<div class="glass qa">${icon("plus")}<span class="ph">${T("Add a task… e.g. “Call mom tomorrow 18:00”", "הוספת משימה… למשל ”להתקשר לאמא מחר ב-18:00“")}</span><span class="btn primary sm">${T("Add", "הוספה")}</span></div>`;
const stats = () => `<div class="stats"><div class="glass stat"><b class="num">${t("12")}</b><span>${T("done this week", "הושלמו השבוע")}</span></div><div class="glass stat"><b class="num">${t("2")}</b><span>${T("missed sessions", "זמני עבודה שהוחמצו")}</span></div><div class="glass stat desk-only"><b class="num">${t("9.5 h")}</b><span>${T("focused time", "זמן עבודה")}</span></div></div>`;
const nextCard = (cls = "glass") => {
  if (!now) return "";
  const n = now.next;
  return `<div class="${cls} a-next c-${n.c}"><span class="ev-tile">${icon(CAT[n.c].i)}</span><div class="tx"><small>${T("Next", "הבא")}</small><b>${n.title}</b><small>${t(`${n.from}–${n.to}`)} · ${n.in}</small></div><span class="when">${readyPill(n.ready)}</span></div>`;
};
const calm = () => `<div class="calm-note">${ic("sun")}${T("Nothing on your calendar right now. The page keeps its calm blue until your next event starts.", "אין כרגע אירוע ביומן. הדף נשאר בכחול הרגוע עד שהאירוע הבא מתחיל.")}</div>`;

// ---- A. Now card: one big card in the event's color ----
function designA(c) {
  const hero = now
    ? `<section class="a-now" aria-label="${T("Now", "עכשיו")}">
        <div class="lbl"><span class="live"></span>${T("Now", "עכשיו")} · ${CAT[now.c][lang]}</div>
        <h2>${now.title} · ${T("until", "עד")} ${t(now.to)}</h2>
        <div class="sub">${now.place}</div>
        <div class="tbar"><i style="width:${now.pct}%"></i></div><div class="tl"><span>${t(now.from)}</span><span>${now.left}</span><span>${t(now.to)}</span></div>
        <div class="a-ready"><div class="h2">${ic("list")}${T("Get ready", "להתכונן")}<span class="end">${T("Add", "הוספה")}</span></div>${progress(now.ready)}${checklist(now.ready)}</div>
      </section>`
    : `<section class="a-empty"><div class="lbl small muted">${T("Now", "עכשיו")}</div><h2 style="margin:4px 0">${T("Free time · next: Lecture at 18:00", "זמן פנוי · הבא: הרצאה ב-18:00")}</h2>${calm()}</section>`;
  c.innerHTML = `<div class="grid2"><div class="stack">${hero}${nextCard()}</div><div class="stack">${keyTasks()}${quickAdd()}${stats()}</div></div>`;
}

// ---- B. Timeline: the day as a line, "now" highlighted ----
function designB(c) {
  const line = AGENDA.map(([k, a, b, title, st], i) => {
    const nl = (theme === "work" && i === 0) || (theme === "study" && i === 1) ? "" : "";
    // the "now" line only marks a gap between events; a running event is highlighted instead
    const marker = theme === "none" && i === 1
      ? `<div class="nowline"><span>${t(nowTime)}</span></div>` : "";
    return `${marker}<div class="slot"><div class="hr">${t(a)}</div><div class="it c-${k} ${st}"><b>${title}</b><small>${t(`${a}–${b}`)}</small></div></div>${nl}`;
  }).join("");
  const side = now
    ? `<div class="glass b-now"><div class="lbl">${icon(CAT[now.c].i)}${T("Now", "עכשיו")} · ${CAT[now.c][lang]} · ${now.left}</div><h2>${now.title} · ${T("until", "עד")} ${t(now.to)}</h2>
        <div class="h2" style="margin-top:12px">${ic("list")}${T("Get ready", "להתכונן")}</div>${progress(now.ready)}${checklist(now.ready)}</div>`
    : `<div class="glass b-now"><div class="lbl">${T("Now", "עכשיו")}</div><h2>${T("Free until 18:00", "פנוי עד 18:00")}</h2>${calm()}</div>`;
  c.innerHTML = `<div class="b-strip">${[T("Today", "היום"), T("Tomorrow", "מחר"), T("This week", "השבוע")].map((x, i) => `<span class="ch ${i === 0 ? "on" : ""}">${x}</span>`).join("")}</div>
  <div class="b-wrap"><div class="glass tl b-side">${line}</div><div class="stack">${side}${keyTasks(phone ? 2 : 3)}${quickAdd()}</div></div>`;
}

// ---- C. Calm band: a slim colored band on top, small tiles below ----
function designC(c) {
  const d = now ? done(now.ready) : 0, n = now ? now.ready.length : 0;
  const band = now
    ? `<div class="c-band"><span class="ev-tile">${icon(CAT[now.c].i)}</span><div class="tx"><b>${T("Now", "עכשיו")}: ${now.title} · ${T("until", "עד")} ${t(now.to)}</b><small>${now.left} · ${now.place}</small></div>
        <div class="end"><div class="ring" style="--p:${Math.round((100 * d) / n)}"><b>${t(`${d}/${n}`)}</b></div></div></div>`
    : `<div class="c-band"><span class="ev-tile">${ic("sun")}</span><div class="tx"><b>${T("Free right now", "פנוי עכשיו")}</b><small>${T("Next: Lecture: Statistics at 18:00", "הבא: הרצאה: סטטיסטיקה ב-18:00")}</small></div></div>`;
  const ready = now ? `<div class="glass pad"><div class="h2">${ic("list")}${T("Get ready", "להתכונן")} · ${now.title}</div>${checklist(now.ready)}</div>` : "";
  c.innerHTML = `<div class="greet">${T("Good afternoon", "צהריים טובים")}<small>${T("3 tasks to do today · 3 events", "3 משימות להיום · 3 אירועים")}</small></div>${band}
  <div class="c-tiles"><div class="wide stack">${ready}${keyTasks()}</div><div class="stack">${nextCard()}${quickAdd()}<div class="glass pad"><div class="h2">${ic("chart")}${T("This week", "השבוע")}</div>${stats()}</div></div></div>`;
}

const names = { a: T("A · Now card", "א · כרטיס עכשיו"), b: T("B · Day timeline", "ב · ציר היום"), c: T("C · Calm band", "ג · פס רגוע") };
const themeName = now ? CAT[now.c][lang] : T("no event (calm default)", "אין אירוע (ברירת מחדל רגועה)");
const content = shell(`${names[design] ?? names.a} — ${T("theme", "צבע")}: ${themeName}`);
(({ a: designA, b: designB, c: designC })[design] ?? designA)(content);
if (q.get("tag") === "0") document.querySelector(".label-tag")?.remove();
