// Where you pick a category, and so its color (mockups only, "Tinted blocks" style).
// Open index.html?screen=<name> (&lang=he for Hebrew). Screens: task-new, task-edit, event, quick-task,
// quick-calendar, inbox, settings, settings-delete, result-tasks, result-calendar.
import { lang, icon, CATS, catName, chip, ltr, tasksView, calendarView, EVENTS } from "../kit.js";

const he = lang === "he";
const screen = new URLSearchParams(location.search).get("screen") || "task-new";
const phone = matchMedia("(max-width: 767px)").matches;
CATS.drive = { en: "Driving lessons", he: "שיעורי נהיגה", icon: "car", tok: 5 };

// extra icons for this page
const X = {
  car: '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M3 16h18v3H3z"/><circle cx="7.5" cy="16" r="1.5"/><circle cx="16.5" cy="16" r="1.5"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  dumbbell: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', grip: '<circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  chev: '<path d="m9 18 6-6-6-6"/>', spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>', palette: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1.2"/><circle cx="12" cy="7.5" r="1.2"/><circle cx="16" cy="10" r="1.2"/>',
};
const ic = (n, cls = "") => (X[n] ? `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${X[n]}</svg>` : icon(n, cls));
const cIcon = (c) => ic(CATS[c].icon);

const L = he ? {
  newTask: "משימה חדשה", editTask: "עריכת משימה", newEvent: "אירוע חדש", title: "כותרת", category: "קטגוריה", catHint: "הצבע של המשימה בכל מקום",
  newCat: "קטגוריה חדשה", catNm: "שם", color: "צבע", icon: "סמל", add: "הוספה ובחירה", inUse: "נקודה = כבר בשימוש",
  priority: "עדיפות", low: "נמוכה", medium: "בינונית", high: "גבוהה", deadline: "תאריך יעד", today: "היום", tomorrow: "מחר", pick: "בחירת תאריך",
  preview: "כך זה ייראה", cancel: "ביטול", save: "שמירה", create: "יצירת משימה", createEv: "יצירת אירוע", date: "תאריך", time: "שעה", where: "מקום",
  suggest: "הצעת זמני עבודה", move: "העברה ליום אחר", catMenu: "קטגוריה", edit: "עריכה", details: "פרטים", del: "מחיקה",
  inbox: "תיבת ASTA", toReview: "3 לבדיקה", ibxNote: "ASTA מנחשת קטגוריה לפי המילים ולפי מה שבחרת בעבר. אפשר לשנות לפני האישור.",
  guess: "ניחוש של ASTA", change: "שינוי", approve: "אישור", dismiss: "דחייה", need: "אין קטגוריה עדיין", needHint: "אפשר לבחור, או לאשר והיא תישאר אפורה",
  taskK: "משימה", eventK: "אירוע", settings: "הגדרות", cats: "קטגוריות", reorder: "גוררים את ⋮⋮ כדי לשנות את הסדר. הסדר הזה מופיע בכל בוחר ובמקרא.",
  count: (n) => `${n} משימות ואירועים`, none: "משימות ואירועים בלי קטגוריה", rename: "שם", colorB: "צבע", iconB: "סמל",
  delTitle: "למחוק את הקטגוריה ״בית״?", delLead: "6 משימות ואירועים משתמשים ב״בית״. הם לא יימחקו.", moveTo: "להעביר אותם לקטגוריה אחרת", moveHint: "הם יקבלו את הצבע שלה",
  leave: "להשאיר אותם בלי קטגוריה", leaveHint: "הם יהפכו לאפורים עם קו מקווקו (כך זה עובד היום)", delBtn: "מחיקת הקטגוריה",
  toastTask: "״לחדש את ביטוח הרכב״ עברה ל״בית״", toastEv: "״שיחה עם הבנק״ עברה ל״אישי״", undo: "ביטול",
} : {
  newTask: "New task", editTask: "Edit task", newEvent: "New event", title: "Title", category: "Category", catHint: "the task's color everywhere",
  newCat: "New category", catNm: "Name", color: "Color", icon: "Icon", add: "Add and pick", inUse: "dot = already used",
  priority: "Priority", low: "Low", medium: "Medium", high: "High", deadline: "Deadline", today: "Today", tomorrow: "Tomorrow", pick: "Pick a date",
  preview: "How it will look", cancel: "Cancel", save: "Save", create: "Create task", createEv: "Create event", date: "Date", time: "Time", where: "Where",
  suggest: "Suggest work sessions", move: "Move to another day", catMenu: "Category", edit: "Edit", details: "Details", del: "Delete",
  inbox: "ASTA inbox", toReview: "3 to review", ibxNote: "ASTA guesses a category from the words and from what you picked before. Change it before you approve.",
  guess: "ASTA's guess", change: "Change", approve: "Approve", dismiss: "Dismiss", need: "No category yet", needHint: "pick one, or approve and it stays grey",
  taskK: "Task", eventK: "Event", settings: "Settings", cats: "Categories", reorder: "Drag ⋮⋮ to change the order. The order is used in every picker and in the legend.",
  count: (n) => `${n} tasks and events`, none: "Tasks and events without a category", rename: "Name", colorB: "Color", iconB: "Icon",
  delTitle: "Delete the category “Home”?", delLead: "6 tasks and events use Home. They are never deleted.", moveTo: "Move them to another category", moveHint: "they take its color",
  leave: "Leave them without a category", leaveHint: "they turn grey with a dashed line (what happens today)", delBtn: "Delete category",
  toastTask: "“Renew the car insurance” is now in Home", toastEv: "“Call the bank” is now in Personal", undo: "Undo",
};
const ORDER = ["study", "work", "personal", "home"];
const PAL = [["#6b3fa0", 1], ["#0f6b6b", 1], ["#a3246b", 1], ["#8a4b1f", 1], ["#0b6478", 0], ["#4a5568", 0], ["#5a6b12", 0], ["#6e5a3a", 0]];

/* ---------- pieces ---------- */
const opt = (c, on, extra = "") => `<span class="cpo c-${c} ${on ? "on" : ""}" role="radio" aria-checked="${on}"><span class="ct">${cIcon(c)}</span>${catName(c)}${extra}${on ? ic("check", "ok") : ""}</span>`;
function picker(sel, { cats = ORDER, add = true, addOpen = false, guess = "", none = true } = {}) {
  return `<div class="cp" role="radiogroup" aria-label="${L.category}">${cats.map((c) => opt(c, sel === c, guess === c ? `<span class="guess">${ic("spark")}</span>` : "")).join("")}${none ? opt("none", sel === "none") : ""}${add ? `<span class="cpo add ${addOpen ? "open" : ""}">${ic("plus")}${L.newCat}</span>` : ""}</div>`;
}
const dots = (on) => `<div class="dots">${PAL.map(([c, used], i) => `<span class="${i === on ? "on" : ""} ${used ? "used" : ""}" style="--cc:${c}">${i === on ? ic("check") : ""}</span>`).join("")}</div>`;
const icos = (on, list = ["car", "book", "case", "heart", "house", "music", "dumbbell", "tag"]) => `<div class="icos">${list.map((n) => `<span class="${n === on ? "on" : ""}">${ic(n)}</span>`).join("")}</div>`;
const newCat = () => `<div class="newcat c-drive"><div class="hd">${L.newCat}</div>
  <div class="two"><div><div class="sub">${L.catNm}</div><div class="inp focus">${catName("drive")}</div></div>
  <div><div class="sub">${L.color} <small style="font-weight:400;color:var(--muted)">· ${L.inUse}</small></div>${dots(4)}</div>
  <div><div class="sub">${L.icon}</div>${icos("car")}</div></div>
  <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px"><span class="btn sm">${L.cancel}</span><span class="btn sm primary">${ic("check")}${L.add}</span></div></div>`;
const fld = (label, body, hint = "") => `<div class="fld"><label>${label}${hint ? `<small>${hint}</small>` : ""}</label>${body}</div>`;
const inp = (v, cls = "") => `<div class="inp ${cls}">${v}</div>`;
function taskPreview(c, title, extra = "") {
  return `<div class="pvw"><article class="tcard s-tint c-${c}"><div class="top"><span class="ring high"></span><h3>${title}</h3></div><div class="meta">${chip(c, "solid")}${extra}</div></article></div>`;
}
function blockPreview(c, title, time) {
  return `<div class="pvw"><div class="blkwrap"><div class="blk s-tint k-event c-${c}"><div class="bt"><b>${title}</b></div><div class="bm">${ltr(time)} · ${cIcon(c)}${catName(c)}</div></div></div></div>`;
}
const toast = (c, text) => `<div class="toast c-${c}"><span class="ct">${cIcon(c)}</span>${text}<span class="u">${L.undo}</span></div>`;
const add = (html) => document.body.insertAdjacentHTML("beforeend", html);
const tagOf = (en, hw) => (he ? hw : en);

/* ---------- screens ---------- */
const S = {};
S["task-new"] = () => {
  tasksView("tint", tagOf("New task · pick or add a category", "משימה חדשה · בחירה או הוספה של קטגוריה"));
  add(`<div class="scrim"></div><div class="dlg center" role="dialog"><h2>${L.newTask}<span class="x">${ic("x")}</span></h2>
    ${fld(L.title, inp(he ? "לקבוע שיעור נהיגה" : "Book a driving lesson", ""))}
    ${fld(L.category, picker("", { addOpen: true }), `· ${L.catHint}`)}${newCat()}
    <div class="row2" style="margin-top:12px">${fld(L.priority, `<span class="segs"><span>${L.low}</span><span class="on">${L.medium}</span><span>${L.high}</span></span>`)}
    ${fld(L.deadline, `<span class="segs"><span>${L.today}</span><span class="on">${L.tomorrow}</span><span>${L.pick}</span></span>`)}</div>
    <div class="foot"><span class="sp"></span><span class="btn">${L.cancel}</span><span class="btn primary">${L.create}</span></div></div>`);
};
S["task-edit"] = () => {
  tasksView("tint", tagOf("Edit task · one tap changes the color", "עריכת משימה · נגיעה אחת משנה את הצבע"));
  const title = he ? "קריאת פרק 4 – סטטיסטיקה" : "Read chapter 4 – Statistics";
  add(`<div class="scrim"></div><div class="dlg center" role="dialog"><h2>${L.editTask}<span class="x">${ic("x")}</span></h2>
    ${fld(L.title, inp(title))}
    ${fld(L.category, picker("study"), `· ${L.catHint}`)}
    <div class="row2">${fld(L.priority, `<span class="segs"><span>${L.low}</span><span>${L.medium}</span><span class="on">${L.high}</span></span>`)}
    ${fld(L.deadline, inp(`${icon("cal")}${he ? "היום, 18:00" : "Today, 18:00"}`))}</div>
    ${fld(L.preview, taskPreview("study", title, `<span>${icon("flag")}${ltr("18:00")}</span>`))}
    <div class="foot"><span class="btn" style="color:#a82a35">${ic("trash")}${L.del}</span><span class="sp"></span><span class="btn">${L.cancel}</span><span class="btn primary">${L.save}</span></div></div>`);
};
S.event = () => {
  calendarView("tint", tagOf("New event · same picker as tasks", "אירוע חדש · אותו בוחר כמו במשימות"));
  const title = he ? "תור לרופא שיניים" : "Dentist appointment";
  add(`<div class="scrim"></div><div class="dlg center" role="dialog"><h2>${L.newEvent}<span class="x">${ic("x")}</span></h2>
    ${fld(L.title, inp(title))}
    <div class="row2">${fld(L.date, inp(`${icon("cal")}${he ? "יום ה׳, 17 בדצמבר" : "Thu 17 December"}`))}${fld(L.time, inp(ltr("16:30 – 17:15")))}</div>
    ${fld(L.where, inp(he ? "מרפאת ד״ר לוי" : "Dr. Levi's clinic"))}
    ${fld(L.category, picker("personal"), `· ${he ? "הצבע של האירוע ביומן" : "the event's color in the calendar"}`)}
    ${fld(L.preview, blockPreview("personal", title, "16:30–17:15"))}
    <div class="foot"><span class="sp"></span><span class="btn">${L.cancel}</span><span class="btn primary">${L.createEv}</span></div></div>`);
};
function findCard(en, hw) {
  return [...document.querySelectorAll(".tcard")].find((a) => a.querySelector("h3").textContent === (he ? hw : en));
}
function findBlock(en, hw) {
  return [...document.querySelectorAll(".blk")].find((a) => a.querySelector("b").textContent === (he ? hw : en));
}
const catRows = (sel) => `<div class="mh">${L.catMenu}</div>${[...ORDER, "none"].map((c) => `<div class="mi c-x c-${c} ${c === "home" ? "act" : ""}"><span class="ct">${cIcon(c)}</span>${catName(c)}${c === sel ? `<span class="chk">${ic("check")}</span>` : ""}</div>`).join("")}<hr><div class="mi" style="color:var(--accent)">${ic("plus")}${L.newCat}…</div>`;
S["quick-task"] = () => {
  tasksView("tint", tagOf("Quick change · ⋯ menu on a task card", "שינוי מהיר · תפריט ⋯ בכרטיס משימה"));
  const card = findCard("Renew the car insurance", "לחדש את ביטוח הרכב");
  const more = card.querySelector(".more");
  more.classList.add("hl");
  if (phone) {
    add(`<div class="scrim"></div><div class="menu sheet" role="menu"><div class="mh" style="font-size:14px;color:var(--ink)">${card.querySelector("h3").textContent}</div>${catRows("none")}</div>`);
    return;
  }
  const r = more.getBoundingClientRect();
  add(`<div class="menu" role="menu" style="left:${r.right + 6}px;top:${r.top - 4}px" id="m1">
    <div class="mi">${icon("clock")}${L.suggest}</div><div class="mi">${icon("cal")}${L.move}</div>
    <div class="mi act">${ic("palette")}${L.catMenu}<span class="end">${chip("none")}${ic("chev", "flip")}</span></div>
    <hr><div class="mi">${ic("pencil")}${L.edit}</div><div class="mi">${icon("eye")}${L.details}</div><div class="mi red">${ic("trash")}${L.del}</div></div>`);
  const m1 = document.getElementById("m1");
  m1.style.top = Math.min(r.top - 4, innerHeight - m1.offsetHeight - 12) + "px";
  const m = m1.getBoundingClientRect();
  add(`<div class="menu" role="menu" id="m2" style="left:${m.right + 4}px;top:${m.top + 60}px">${catRows("none")}</div>`);
  const m2 = document.getElementById("m2");
  m2.style.top = Math.min(m.top + 60, innerHeight - m2.offsetHeight - 12) + "px";
};
S["quick-calendar"] = () => {
  calendarView("tint", tagOf("Quick change · tap a calendar block", "שינוי מהיר · נגיעה בבלוק ביומן"));
  const b = findBlock("Call the bank", "שיחה עם הבנק");
  b.classList.add("hl");
  const body = `<h3>${b.querySelector("b").textContent}</h3><div class="when">${he ? "יום א׳, 13 בדצמבר" : "Sun 13 December"} · ${ltr("14:30–15:00")}</div>
    ${fld(L.category, picker("none"))}<div style="display:flex;gap:8px"><span class="btn sm">${ic("pencil")}${L.edit}</span><span class="btn sm" style="color:#a82a35">${ic("trash")}${L.del}</span></div>`;
  if (phone) return add(`<div class="scrim"></div><div class="pop sheet" role="dialog">${body}</div>`);
  const r = b.getBoundingClientRect();
  add(`<div class="pop" role="dialog" style="left:${r.right + 10}px;top:${r.top - 90}px">${body}</div>`);
};
S.inbox = () => {
  tasksView("tint", tagOf("ASTA inbox · category before approving", "תיבת ASTA · קטגוריה לפני האישור"));
  const card = (kind, from, title, when, line, open = false) => `<div class="sug ${open ? "open" : ""}"><div class="k"><span class="kind">${kind}</span>${ic("mail")}${from}</div><h4>${title}</h4><div class="when">${icon("clock")}${when}</div>${line}
    <div class="acts2"><span class="btn sm primary">${ic("check")}${L.approve}</span><span class="btn sm">${ic("pencil")}${L.edit}</span><span class="btn sm">${L.dismiss}</span></div></div>`;
  add(`<div class="scrim"></div><div class="dlg side" role="dialog"><h2>${icon("bot")}${L.inbox} · ${L.toReview}<span class="x">${ic("x")}</span></h2>
    <div class="note" style="margin-bottom:12px">${ic("spark")}<span>${L.ibxNote}</span></div><div class="ibx">
    ${card(L.taskK, he ? "מייל · פרופ׳ כהן" : "Email · Prof. Cohen", he ? "בוחן 4 בפיזיקה" : "Physics quiz 4", he ? "יום ה׳ 17, 09:00" : "Thu 17, 09:00",
      `<div class="catline">${chip("study", "solid")}<span class="spark">${ic("spark")}${L.guess}</span><span class="chg">${L.change}${icon("down")}</span></div>`)}
    ${card(L.eventK, he ? "מייל · אופיר (לקוח)" : "Email · Ofir (client)", he ? "פגישה עם לקוח – הדגמה" : "Client meeting – demo", he ? "יום ה׳ 17, 14:00–15:00" : "Thu 17, 14:00–15:00",
      `<div class="catline" style="display:block">${picker("work", { guess: "work", add: true })}</div>`, true)}
    ${card(L.taskK, he ? "מייל · העירייה" : "Email · City hall", he ? "תשלום ארנונה" : "Pay the city tax", he ? "עד יום ג׳ 22" : "Due Tue 22",
      `<div class="catline"><span class="need">${ic("tag")} ${L.need}</span><span>${L.needHint}</span><span class="chg">${L.change}${icon("down")}</span></div>`)}
    </div></div>`);
};
function settingsPage(tag, rowsHtml) {
  tasksView("tint", tag);
  document.querySelector(".topbar h1").textContent = L.settings;
  document.querySelector(".topbar .sub").textContent = L.cats;
  document.querySelector(".topbar .btn.primary")?.remove();
  document.querySelectorAll(".rail a, .tabbar a").forEach((a, i, all) => a.classList.toggle("on", all.length && (a.textContent === L.settings || (a.closest(".tabbar") && i === all.length - 1))));
  document.getElementById("content").innerHTML = `<div class="setwrap panel glass" style="padding:16px 18px;border-radius:22px">
    <h2 style="margin:0 0 4px;font-size:17px">${L.cats}</h2><p style="margin:0 0 10px;font-size:13px;color:var(--ink-2)">${L.reorder}</p>${rowsHtml}
    <div style="margin-top:10px"><span class="btn">${icon("plus")}${L.newCat}</span></div></div>`;
}
const counts = { study: 14, work: 9, personal: 11, home: 6 };
const srow = (c, cls = "", inner = "") => `<div class="srow c-${c} ${cls}">${c === "none" ? `<span style="width:18px"></span>` : `<span class="grip">${ic("grip")}</span>`}<span class="sw">${cIcon(c)}</span>
  <div class="nm"><b>${catName(c)}</b><small>${c === "none" ? L.none : L.count(counts[c])}</small></div>
  ${c === "none" ? "" : `<span class="tools"><span class="btn sm">${ic("pencil")}<span class="l">${L.edit}</span></span><span class="btn sm" style="color:#a82a35">${ic("trash")}<span class="l">${L.del}</span></span></span>`}${inner}</div>`;
S.settings = () => {
  const editRow = `<div class="srow c-work editing"><span class="grip">${ic("grip")}</span><span class="sw">${cIcon("work")}</span>
    <div class="nm"><b>${catName("work")}</b><small>${L.count(9)}</small></div><span class="tools"><span class="btn sm">${L.cancel}</span><span class="btn sm primary">${L.save}</span></span>
    <div class="edit">${fld(L.rename, inp(catName("work"), "focus"))}${fld(L.colorB, dots(1))}${fld(L.iconB, icos("case", ["case", "book", "heart", "house", "car", "music", "dumbbell", "tag"]))}</div></div>`;
  settingsPage(tagOf("Settings · rename, color, icon, order", "הגדרות · שם, צבע, סמל וסדר"),
    srow("study") + editRow + srow("personal") + `<div class="dropline"></div>` + srow("home", "lift") + srow("none"));
};
S["settings-delete"] = () => {
  settingsPage(tagOf("Settings · deleting a category", "הגדרות · מחיקת קטגוריה"), ORDER.map((c) => srow(c)).join("") + srow("none"));
  add(`<div class="scrim"></div><div class="dlg center" role="alertdialog" style="width:540px"><h2>${L.delTitle}</h2><p style="margin:0 0 12px;color:var(--ink-2)">${L.delLead}</p>
    <div class="radio on"><span class="r"></span><div><b>${L.moveTo}</b><small>${L.moveHint}</small>${picker("personal", { cats: ["study", "work", "personal"], add: false, none: false })}</div></div>
    <div class="radio"><span class="r"></span><div><b>${L.leave}</b><small>${L.leaveHint}</small></div></div>
    <div class="foot"><span class="sp"></span><span class="btn">${L.cancel}</span><span class="btn danger">${ic("trash")}${L.delBtn}</span></div></div>`);
};
S["result-tasks"] = () => {
  tasksView("tint", tagOf("Result · the card turns Home's color", "התוצאה · הכרטיס מקבל את הצבע של ״בית״"));
  const card = findCard("Renew the car insurance", "לחדש את ביטוח הרכב");
  card.classList.replace("c-none", "c-home");
  card.querySelector(".cchip").outerHTML = chip("home", "solid");
  card.classList.add("flash");
  if (phone) card.scrollIntoView({ block: "center" });
  add(toast("home", L.toastTask));
};
S["result-calendar"] = () => {
  EVENTS.find((e) => e[5] === "Call the bank")[4] = "personal";
  EVENTS.push([4, "16:30", "17:15", "event", "personal", "Dentist appointment", "תור לרופא שיניים"]);
  calendarView("tint", tagOf("Result · blocks take the category color", "התוצאה · הבלוקים מקבלים את צבע הקטגוריה"));
  findBlock("Call the bank", "שיחה עם הבנק")?.classList.add("flash");
  findBlock("Dentist appointment", "תור לרופא שיניים")?.classList.add("flash");
  add(toast("personal", L.toastEv));
};

await document.fonts.ready;
(S[screen] || S["task-new"])();
document.body.dataset.ready = "1";
