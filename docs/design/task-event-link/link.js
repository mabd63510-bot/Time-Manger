// Linking a task to a calendar event (mockups only, "Tinted blocks" category colors).
// Open index.html?screen=<name> (&lang=he for Hebrew). Screens: task-dialog, picker, board, option-a,
// option-b, option-c, asta, event-moved, settings.
import { lang, icon, CATS, catName, chip, ltr, tasksView, calendarView, EVENTS } from "../category-colors/kit.js";

const he = lang === "he";
const T = (en, hw) => (he && hw ? hw : en);
const screen = new URLSearchParams(location.search).get("screen") || "task-dialog";
const phone = matchMedia("(max-width: 767px)").matches;

const X = {
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  unlink: '<path d="M18.8 13.4 20.5 11.7a5 5 0 0 0-7-7L12 6.2M5.2 10.6 3.5 12.3a5 5 0 0 0 7 7L12 17.8M8 2v3M2 8h3M16 22v-3M22 16h-3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  chev: '<path d="m9 18 6-6-6-6"/>', spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>', hist: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
};
const ic = (n, cls = "") => (X[n] ? `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${X[n]}</svg>` : icon(n, cls));
const cI = (c) => icon(CATS[c].icon);
const add = (h) => document.body.insertAdjacentHTML("beforeend", h);
const fld = (label, body, hint = "") => `<div class="fld"><label>${label}${hint ? `<small>${hint}</small>` : ""}</label>${body}</div>`;
const inp = (v, cls = "") => `<div class="inp ${cls}">${v}</div>`;
const bx = (on, text, extra = "") => `<div class="chk"><span class="bx ${on ? "on" : ""}">${on ? icon("check") : ""}</span>${text}${extra}</div>`;
const sel = (v) => `<span class="minisel">${v}${icon("down")}</span>`;
const optTag = (s) => add(`<div class="optn">${s}</div>`);

// The meeting the examples link to (Monday 10:00), and a few more events.
EVENTS.push([1, "10:00", "11:00", "event", "work", "Monday meeting", "פגישת יום שני"]);
const MEET = { c: "work", en: "Monday meeting", he: "פגישת יום שני", when: T("Mon 14 Dec · 10:00–11:00", "יום ב׳, 14 בדצמבר · 10:00–11:00"), short: T("Mon 10:00", "יום ב׳ 10:00") };
const evchip = (c, title, when) => `<span class="evchip c-${c}"><span class="et">${icon("cal")}</span>${title} <small>· ${when}</small>${ic("link", "lk")}</span>`;
const findCard = (en) => [...document.querySelectorAll(".tcard")].find((a) => a.querySelector("h3").textContent === en);
const findBlock = (en) => [...document.querySelectorAll(".blk")].find((a) => a.querySelector("b").textContent === en);
const catPick = (sel2, note) => `<div class="cp">${["study", "work", "personal", "home", "none"].map((c) => `<span class="cpo c-${c} ${c === sel2 ? "on" : ""}"><span class="ct">${cI(c)}</span>${catName(c)}${c === sel2 ? icon("check", "ok") : ""}</span>`).join("")}</div>${note ? `<div class="chk res" style="margin-top:6px">${ic("link")}${note}</div>` : ""}`;
const linkedBox = (c, title, when, { change = true } = {}) => `<div class="linked c-${c}"><span class="tile">${icon("cal")}</span><div class="tx"><b>${title}</b><small>${when}</small></div>
  ${change ? `<span class="btn sm">${ic("pencil")}${T("Change", "שינוי")}</span>` : ""}<span class="btn sm" title="Unlink">${ic("unlink")}${T("Unlink", "ביטול קישור")}</span></div>`;

/* ---------- screens ---------- */
const S = {};

S["task-dialog"] = () => {
  tasksView("tint", "New / Edit task · linked to an event");
  add(`<div class="scrim"></div><div class="dlg center" role="dialog"><h2>${T("New task")}<span class="x">${ic("x")}</span></h2>
    ${fld("Title", inp("Prepare slides for Monday's meeting"))}
    ${fld("Linked event", linkedBox("work", MEET.en, MEET.when), "· tap the event to open it")}
    <div class="opts" style="margin:-4px 0 14px">
      ${bx(true, "Deadline before the event:", ` ${sel("1 hour before")} <span class="res">→ due Mon 14, 09:00</span>`)}
      ${bx(true, "Remind me", ` ${sel("1 day before")} <span class="res">the event if this isn't done</span>`)}
    </div>
    ${fld("Category", catPick("work", "Taken from the event (Work). Pick another to override."))}
    <div class="row2">${fld("Priority", `<span class="segs"><span>Low</span><span>Medium</span><span class="on">High</span></span>`)}${fld("Estimate", inp(`${icon("timer")}2 h`))}</div>
    <div class="foot"><span class="sp"></span><span class="btn">Cancel</span><span class="btn primary">Create task</span></div></div>`);
};

S.picker = () => {
  tasksView("tint", T("Link to event · the event picker", "קישור לאירוע · בחירת אירוע"));
  const r = (c, title, when, n = "", on = false) => `<div class="evr c-${c} ${on ? "on" : ""}"><span class="rad"></span><span class="tile">${cI(c)}</span><div class="tx"><b>${title}</b><small>${when.replace(/\d\d:\d\d–\d\d:\d\d/g, (m) => ltr(m))}</small></div>${n ? `<span class="n">${ic("link")} ${n}</span>` : ""}</div>`;
  const one = T("1 task", "משימה 1");
  add(`<div class="scrim"></div><div class="dlg center picker" role="dialog"><h2>${ic("link")}${T("Link to an event", "קישור לאירוע")}<span class="x">${ic("x")}</span></h2>
    <div style="font-size:13px;color:var(--ink-2);margin:-6px 0 10px">${T("For the task “Prepare slides for Monday's meeting”", "למשימה ״הכנת מצגת לפגישה של יום שני״")}</div>
    <div class="srch">${ic("search")}${T("Search your events…", "חיפוש באירועים…")}</div>
    <div class="frow"><span class="fc on">${T("Next 7 days", "7 הימים הבאים")}</span><span class="fc">${T("This month", "החודש")}</span><span class="fc">${icon("cal")}${T("Pick dates", "בחירת תאריכים")}</span><span class="fsep"></span>
      ${["study", "work", "personal", "home"].map((c) => `<span class="fc cat c-${c}"><i></i>${catName(c)}</span>`).join("")}</div>
    <div class="plist">
      <div class="grp">${ic("hist")}${T("Recent", "לאחרונה")}</div>
      ${r("work", T("Monday meeting", "פגישת יום שני"), T("Mon 14 · 10:00–11:00", "יום ב׳ 14 · 10:00–11:00"), one, true)}
      <div class="grp">${icon("cal")}${T("Today · Sun 13", "היום · יום א׳ 13")}</div>
      ${r("personal", T("Lunch with Maya", "ארוחת צהריים עם מאיה"), "13:00–14:00")}
      ${r("none", T("Call the bank", "שיחה עם הבנק"), "14:30–15:00")}
      <div class="grp">${icon("cal")}${T("Mon 14", "יום ב׳ 14")}</div>
      ${r("work", T("Team stand-up", "עדכון צוות"), "09:30–10:00")}
      ${r("study", T("Physics lab", "מעבדת פיזיקה"), "11:00–13:00")}
      ${phone ? "" : r("personal", T("Gym", "חדר כושר"), "18:00–19:00")}
      ${phone ? "" : `<div class="grp">${icon("cal")}${T("Tue 15", "יום ג׳ 15")}</div>${r("work", "Client meeting", "14:00–15:30", "2 tasks")}`}
    </div>
    <div class="foot"><span class="btn">${icon("plus")}${T("New event for this task", "אירוע חדש למשימה")}</span><span class="sp"></span><span class="btn primary">${ic("link")}${T("Link", "קישור")}</span></div></div>`);
};

S.board = () => {
  tasksView("tint", "Tasks board · the linked event on the card");
  const put = (title, c, ev, when) => {
    const card = findCard(title);
    card.querySelector(".meta").insertAdjacentHTML("beforeend", evchip(c, ev, when));
    return card;
  };
  const slides = put("Prepare slides for Monday's meeting", "work", "Monday meeting", "Mon 10:00");
  slides.querySelector(".evchip").classList.add("hl");
  [...slides.querySelectorAll(".meta span")].find((x) => x.textContent === "Due Mon 12:00").textContent = "Due Mon 09:00";
  put("Call Dana about the trip", "personal", "Hike – Nahal Amud", "Sat 08:00");
  put("Read chapter 4 – Statistics", "study", "Lecture: Statistics", "Wed 10:00");
  if (!phone) {
    const r = findCard("Prepare slides for Monday's meeting").querySelector(".evchip").getBoundingClientRect();
    const cr = findCard("Prepare slides for Monday's meeting").getBoundingClientRect();
    add(`<div class="pop" style="left:${cr.right + 14}px;top:${r.top - 40}px;width:320px"><div class="ehead c-work"><div><b>Monday meeting</b><small>${MEET.when}</small></div></div>
      <div class="sec">${ic("list")}Linked tasks<span class="end">1 of 2 done</span></div>
      <div class="ltask"><span class="cb"></span><div class="tx"><b>Prepare slides for Monday's meeting</b><small>Due Mon 09:00</small></div></div>
      <div class="ltask done"><span class="cb">${icon("check")}</span><div class="tx"><b>Send the agenda</b><small>Done Sat</small></div></div>
      <div style="display:flex;gap:8px;margin-top:8px"><span class="btn sm primary">${icon("cal")}Open in calendar</span><span class="btn sm">${ic("unlink")}Unlink</span></div></div>`);
  }
};

const linkedTasks = (rows) => rows.map(([done, t, s]) => `<div class="ltask ${done ? "done" : ""}"><span class="cb">${done ? icon("check") : ""}</span><div class="tx"><b>${t}</b><small>${s}</small></div>${ic("chev", "go flip")}</div>`).join("");

S["option-a"] = () => {
  calendarView("tint", "Option A · Simple link: one event per task");
  optTag("A · Simple link");
  const b = findBlock("Monday meeting");
  b?.querySelector(".bt").insertAdjacentHTML("beforeend", `<span class="badge">${ic("link")}1</span>`);
  findBlock("Hike – Nahal Amud")?.querySelector(".bt").insertAdjacentHTML("beforeend", `<span class="badge">${ic("link")}1</span>`);
  findBlock("Lecture: History")?.querySelector(".bt").insertAdjacentHTML("beforeend", `<span class="badge">${ic("link")}1</span>`);
  b?.classList.add("hl");
  const body = `<div class="ehead c-work"><div><b>Monday meeting</b><small>${MEET.when} · ${catName("work")}</small></div></div>
    <div class="sec">${ic("link")}Linked tasks</div>${linkedTasks([[false, "Prepare slides for Monday's meeting", "To do · due Mon 09:00"]])}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><span class="btn sm primary">${icon("plus")}Add task for this event</span><span class="btn sm">${ic("link")}Link a task</span></div>
    <div style="display:flex;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid rgb(38 54 74 / .1)"><span class="btn sm">${ic("pencil")}Edit</span><span class="btn sm" style="color:#a82a35">${ic("trash")}Delete</span></div>`;
  if (phone || !b) return add(`<div class="scrim"></div><div class="pop sheet">${body}</div>`);
  const r = b.getBoundingClientRect();
  add(`<div class="pop" style="left:${r.right + 10}px;top:${r.top - 20}px;width:340px">${body}</div>`);
};

S["option-b"] = () => {
  calendarView("tint", "Option B · Event checklist (recommended)");
  optTag("B · Event checklist  ★ recommended");
  const b = findBlock("Monday meeting");
  b?.querySelector(".bt").insertAdjacentHTML("beforeend", `<span class="badge part">${icon("check")}1/3</span>`);
  findBlock("Hike – Nahal Amud")?.querySelector(".bt").insertAdjacentHTML("beforeend", `<span class="badge">${icon("check")}2/2</span>`);
  findBlock("Client meeting")?.querySelector(".bt").insertAdjacentHTML("beforeend", `<span class="badge part">${icon("check")}0/2</span>`);
  b?.classList.add("hl");
  add(`<div class="scrim" style="background:rgb(24 44 92 / .12)"></div><div class="dlg side" role="dialog"><h2>${icon("cal")}Event<span class="x">${ic("x")}</span></h2>
    <div class="ehead c-work"><div><b>Monday meeting</b><small>${MEET.when} · ${ic("repeat")} every Monday</small></div></div>
    <div class="sec">${ic("list")}Get ready<span class="end">1 of 3 done</span></div><div class="pbar"><i style="width:33%"></i></div>
    ${linkedTasks([[true, "Send the agenda to the team", "Done Sat 12"], [false, "Prepare slides for Monday's meeting", "In progress · due Mon 09:00"], [false, "Book the meeting room", "To do · due Sun 18:00"]])}
    <div class="addrow">${icon("plus")}<span class="ph">Print the handouts</span><span class="btn sm primary">Add</span></div>
    <div style="margin-top:8px"><span class="btn sm">${ic("link")}Link an existing task</span></div>
    <div class="sec" style="margin-top:16px">Options</div>
    <div class="tgl"><div class="tx">Remind me if not ready<small>1 day before, and at 08:00 on the day</small></div><span class="sw on"></span></div>
    <div class="tgl"><div class="tx">Repeat this checklist every Monday<small>new to-dos are made for each week's meeting</small></div><span class="sw on"></span></div>
    <div class="tgl"><div class="tx">Tasks take the event's color<small>Work</small></div><span class="sw on"></span></div></div>`);
};

S["option-c"] = () => {
  tasksView("tint", "Option C · One task, several events");
  optTag("C · Several events per task");
  const ev = (c, t, w) => `<span class="evchip c-${c}" style="padding-inline-end:4px"><span class="et">${icon("cal")}</span>${t} <small>· ${w}</small><span style="display:grid;place-items:center;width:20px;height:20px">${ic("x")}</span></span>`;
  add(`<div class="scrim"></div><div class="dlg center" role="dialog"><h2>Edit task<span class="x">${ic("x")}</span></h2>
    ${fld("Title", inp("Study for the statistics exam"))}
    ${fld("Linked events", `<div class="multi">${ev("study", "Lecture: Statistics", "Sun 13 08:30")}${ev("study", "Review session", "Tue 22 16:00")}${ev("study", "Statistics exam", "Thu 24 09:00")}</div><div style="margin-top:8px"><span class="linkbtn">${ic("link")}Link another event</span></div>`, "· 3 events")}
    ${fld("Which event sets the deadline?", `<div class="cp">${["Lecture: Statistics", "Review session", "Statistics exam"].map((t, i) => `<span class="fc ${i === 2 ? "on" : ""}">${t}</span>`).join("")}</div><div class="chk res" style="margin-top:6px">→ due Thu 24, 08:00 (1 hour before the exam)</div>`)}
    ${fld("How it shows on the card", `<div class="pvw"><article class="tcard s-tint c-study" style="margin:0"><div class="top"><span class="ring high"></span><h3>Study for the statistics exam</h3></div><div class="meta">${chip("study", "solid")}<span class="evchip c-study"><span class="et">${icon("cal")}</span>3 events <small>· next Thu 24</small>${ic("link", "lk")}</span></div></article></div>`)}
    <div class="foot"><span class="sp"></span><span class="btn">Cancel</span><span class="btn primary">Save</span></div></div>`);
};

S.asta = () => {
  tasksView("tint", "ASTA suggestions · already linked to the event");
  const card = (kind, from, title, when, line, open = false) => `<div class="sug ${open ? "open" : ""}"><div class="k"><span class="kind">${kind}</span>${ic("mail")}${from}</div><h4>${title}</h4><div class="when">${icon("clock")}${when}</div>${line}
    <div class="acts2"><span class="btn sm primary">${icon("check")}Approve</span><span class="btn sm">${ic("pencil")}Edit</span><span class="btn sm">Dismiss</span></div></div>`;
  add(`<div class="scrim"></div><div class="dlg side" role="dialog"><h2>${icon("bot")}ASTA inbox · 2 to review<span class="x">${ic("x")}</span></h2>
    <div class="note" style="margin-bottom:12px">${ic("spark")}<span>When a task is about one of your events, ASTA links them and sets the deadline before it. Change or unlink before you approve.</span></div><div class="ibx">
    ${card("Task", "Email · Dana", "Prepare slides", "Due Mon 14, 09:00 · 1 hour before the meeting",
      `<div class="catline">${evchip("work", "Monday meeting", "Mon 10:00")}<span class="spark">${ic("spark")}ASTA's guess</span><span class="chg">Change${icon("down")}</span><span class="chg">${ic("unlink")}Unlink</span></div>`, true)}
    ${card("Event + task", "Email · Dr. Levi's clinic", "Dentist appointment", "Thu 17, 16:30–17:15",
      `<div class="catline" style="display:block"><div style="margin-bottom:6px">${chip("personal", "solid")}</div>
       <div class="ltask" style="margin:0"><span class="cb"></span><div class="tx"><b>Fill in the dentist forms</b><small>Task · linked · due Thu 17, 15:30</small></div>${ic("link", "go")}</div>
       <div class="chk res" style="margin-top:6px">One approval adds the event and its linked task.</div></div>`)}
    </div></div>`);
};

S["event-moved"] = () => {
  calendarView("tint", "When a linked event moves");
  add(`<div class="scrim"></div><div class="dlg center" role="alertdialog" style="width:560px"><h2>You moved “Monday meeting”</h2>
    <div class="moved"><s>Mon 14, 10:00</s>${ic("arrow", "flip")}<b>Tue 15, 10:00</b></div>
    <p style="margin:0 0 10px;color:var(--ink-2)">1 linked task was due before the old time: <b style="color:var(--ink)">Prepare slides for Monday's meeting</b> (due Mon 09:00).</p>
    <div class="radio on"><span class="r"></span><div><b>Move the deadline too</b><small>→ due Tue 15, 09:00 (still 1 hour before)</small></div></div>
    <div class="radio"><span class="r"></span><div><b>Keep the deadline</b><small>the task stays due Mon 09:00, still linked</small></div></div>
    <div class="radio"><span class="r"></span><div><b>Unlink the task</b><small>it keeps its deadline and no longer follows the event</small></div></div>
    ${bx(false, "Do this every time, don't ask again")}
    <div class="note" style="margin-top:12px">${icon("alert")}<span>If a linked event is <b>canceled</b> or <b>deleted</b>, you get the same kind of question: keep the tasks (unlinked), or cancel them too. Tasks are never deleted without asking.</span></div>
    <div class="foot"><span class="sp"></span><span class="btn">Undo the move</span><span class="btn primary">Done</span></div></div>`);
};

S.settings = () => {
  tasksView("tint", "Settings · smart options for linked tasks");
  document.querySelector(".topbar h1").textContent = "Settings";
  document.querySelector(".topbar .sub").textContent = "Tasks and events";
  document.querySelector(".topbar .btn.primary")?.remove();
  document.querySelectorAll(".rail a").forEach((a) => a.classList.toggle("on", a.textContent === "Settings"));
  document.querySelectorAll(".tabbar a").forEach((a, i) => a.classList.toggle("on", i === 3));
  const row = (t, s, ctl) => `<div class="tgl"><div class="tx">${t}<small>${s}</small></div>${ctl}</div>`;
  document.getElementById("content").innerHTML = `<div class="settings-grid"><div class="panel glass" style="padding:16px 18px;border-radius:22px">
    <h2 style="margin:0 0 4px;font-size:17px;display:flex;gap:8px;align-items:center">${ic("link")}Linked tasks and events</h2>
    <p style="margin:0 0 8px;font-size:13px;color:var(--ink-2)">These are defaults. You can change each one on a single task too.</p>
    ${row("Deadline of a new linked task", "before the event it is linked to", sel("1 hour before"))}
    ${row("Linked task takes the event's category", "and so its color; you can still pick another", `<span class="sw on"></span>`)}
    ${row("Remind me before the event", "only if its linked tasks are not done", `<span style="display:flex;gap:8px;align-items:center">${sel("1 day before")}<span class="sw on"></span></span>`)}
    ${row("When a linked event moves", "the linked tasks' deadlines…", sel("Ask me"))}
    ${row("When a linked event is canceled or deleted", "the linked tasks…", sel("Ask me"))}
    ${row("Show linked tasks on calendar blocks", "a small 1/3 badge on the block", `<span class="sw on"></span>`)}
    ${row("ASTA may link suggestions to events", "you still approve each one", `<span class="sw on"></span>`)}
    </div>
    <div class="panel glass" style="padding:14px 16px;border-radius:22px"><h3 style="margin:0 0 8px;font-size:14px">Choices in the lists</h3>
      <div style="font-size:13px;color:var(--ink-2);line-height:1.6"><b style="color:var(--ink)">Deadline:</b> at the event start · 1 hour before · 1 day before · no deadline<br>
      <b style="color:var(--ink)">Event moves:</b> ask me · move the deadlines too · keep the deadlines<br>
      <b style="color:var(--ink)">Event canceled or deleted:</b> ask me · keep the tasks, unlinked · cancel the tasks too</div></div></div>`;
};

await document.fonts.ready;
(S[screen] || S["task-dialog"])();
document.body.dataset.ready = "1";
