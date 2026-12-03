/** Synthetic demo data. Fictional names only; dates are computed relative to today. */
import type { Priority } from "@time-manger/ui";
import type { StatusKey, TaskStatus } from "@time-manger/design-tokens";

export function at(dayOffset: number, hour = 0, minute = 0): Date {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  d.setDate(d.getDate() + dayOffset);
  return d;
}

export type Category = "study" | "work" | "personal" | "health";

export interface DemoSession {
  id: string;
  start: Date;
  end: Date;
  status: TaskStatus;
}

export interface DemoTask {
  id: string;
  title: string;
  kind: "assignment" | "task";
  /** Status of the task/assignment itself (the deadline), independent of its sessions. */
  status: TaskStatus;
  priority: Priority;
  category: Category;
  due: Date;
  estimateMin: number;
  sessions: DemoSession[];
}

export function demoTasks(): DemoTask[] {
  return [
    {
      id: "t1",
      title: "Linear Algebra — Problem Set 4",
      kind: "assignment",
      status: "pending",
      priority: "high",
      category: "study",
      due: at(3, 23, 59),
      estimateMin: 240,
      sessions: [
        { id: "t1s1", start: at(-2, 10), end: at(-2, 11, 30), status: "completed" },
        { id: "t1s2", start: at(-1, 14), end: at(-1, 15, 30), status: "missed" },
        { id: "t1s3", start: at(1, 10), end: at(1, 11, 30), status: "pending" },
      ],
    },
    {
      id: "t2",
      title: "Intro to Statistics — Lab Report",
      kind: "assignment",
      status: "in_progress",
      priority: "medium",
      category: "study",
      due: at(6, 18),
      estimateMin: 180,
      sessions: [
        { id: "t2s1", start: at(0, 10, 30), end: at(0, 12), status: "in_progress" },
        { id: "t2s2", start: at(2, 9), end: at(2, 11), status: "pending" },
      ],
    },
    {
      id: "t3",
      title: "Organic Chemistry — Reading Chapter 7",
      kind: "assignment",
      status: "pending",
      priority: "low",
      category: "study",
      due: at(9, 12),
      estimateMin: 90,
      sessions: [{ id: "t3s1", start: at(4, 10), end: at(4, 11, 30), status: "pending" }],
    },
    {
      id: "t4",
      title: "Prepare notes for team sync",
      kind: "task",
      status: "completed",
      priority: "medium",
      category: "work",
      due: at(-1, 17),
      estimateMin: 30,
      sessions: [],
    },
    {
      id: "t5",
      title: "Renew library card",
      kind: "task",
      status: "missed",
      priority: "low",
      category: "personal",
      due: at(-4, 17),
      estimateMin: 20,
      sessions: [],
    },
    {
      id: "t6",
      title: "Book dental check-up",
      kind: "task",
      status: "canceled",
      priority: "low",
      category: "health",
      due: at(1, 12),
      estimateMin: 15,
      sessions: [],
    },
    {
      id: "t7",
      title: "Weekly planning review",
      kind: "task",
      status: "pending",
      priority: "high",
      category: "work",
      due: at(0, 18),
      estimateMin: 60,
      sessions: [{ id: "t7s1", start: at(0, 16), end: at(0, 17), status: "pending" }],
    },
    {
      id: "t8",
      title: "Evening run",
      kind: "task",
      status: "pending",
      priority: "medium",
      category: "health",
      due: at(2, 20),
      estimateMin: 45,
      sessions: [],
    },
  ];
}

export interface DemoCalendarEvent {
  id: string;
  title: string;
  start: Date;
  end?: Date;
  allDay: boolean;
  /** appointment = ordinary fixed event; session = work session; deadline = marker. */
  kind: "appointment" | "session" | "deadline";
  status: StatusKey;
}

export function demoCalendarEvents(): DemoCalendarEvent[] {
  const events: DemoCalendarEvent[] = [
    { id: "a1", title: "Team sync", start: at(0, 9), end: at(0, 10), allDay: false, kind: "appointment", status: "event" },
    { id: "a2", title: "Office hours — Statistics", start: at(0, 14), end: at(0, 15), allDay: false, kind: "appointment", status: "event" },
    { id: "a3", title: "Project meeting", start: at(3, 13), end: at(3, 14), allDay: false, kind: "appointment", status: "event" },
    { id: "a4", title: "Study group", start: at(-1, 18), end: at(-1, 19), allDay: false, kind: "appointment", status: "event" },
    { id: "a5", title: "Dental check-up", start: at(1, 15), end: at(1, 15, 45), allDay: false, kind: "appointment", status: "canceled" },
  ];
  for (const t of demoTasks()) {
    for (const s of t.sessions) {
      events.push({
        id: s.id,
        title: `${t.title}`,
        start: s.start,
        end: s.end,
        allDay: false,
        kind: "session",
        status: s.status,
      });
    }
    if (t.kind === "assignment" || t.status === "missed") {
      events.push({
        id: `${t.id}-due`,
        title: t.title,
        start: new Date(t.due.getFullYear(), t.due.getMonth(), t.due.getDate()),
        allDay: true,
        kind: "deadline",
        status: t.status,
      });
    }
  }
  return events;
}

export type InboxKind =
  | "task"
  | "assignment"
  | "event"
  | "reminder"
  | "note"
  | "knowledge"
  | "irrelevant";

export interface DemoInboxItem {
  id: string;
  kind: InboxKind;
  title: string;
  source: string;
  importedAt: Date;
  evidence: string;
}

export function demoInbox(): DemoInboxItem[] {
  return [
    { id: "i1", kind: "assignment", title: "Linear Algebra — Problem Set 5", source: "Moodle calendar (iCal)", importedAt: at(0, 8, 5), evidence: "“Problem Set 5 is due Sunday at 23:59. Submit as a single PDF.”" },
    { id: "i2", kind: "event", title: "Guest lecture: Numerical Methods", source: "Email .eml upload", importedAt: at(0, 7, 40), evidence: "“We are pleased to invite you on Wednesday at 16:00 in Hall B.”" },
    { id: "i3", kind: "task", title: "Send signed form to the faculty office", source: "Pasted text", importedAt: at(-1, 19, 12), evidence: "“Please return the signed form to the faculty office by next Tuesday.”" },
    { id: "i4", kind: "reminder", title: "Bring calculator to the midterm", source: "PDF: Syllabus.pdf", importedAt: at(-1, 12, 30), evidence: "“Students must bring a non-programmable calculator to the midterm.”" },
    { id: "i5", kind: "note", title: "Eigenvalues recap", source: "Personal notes", importedAt: at(-2, 21, 3), evidence: "“Eigenvectors of a symmetric matrix are orthogonal when eigenvalues differ.”" },
    { id: "i6", kind: "knowledge", title: "Office hours are Thursday 14:00", source: "Chat export (.txt)", importedAt: at(-2, 9, 15), evidence: "“Prof. Example holds office hours every Thursday at 14:00.”" },
    { id: "i7", kind: "irrelevant", title: "Campus cafeteria menu", source: "Chat export (.txt)", importedAt: at(-3, 11, 45), evidence: "“Today's special: vegetable soup and bread.”" },
  ];
}

export interface DemoNote {
  id: string;
  title: string;
  body: string;
  updatedAt: Date;
  tags: string[];
}

export function demoNotes(): DemoNote[] {
  return [
    { id: "n1", title: "Linear Algebra — lecture 9", body: "Basis and dimension. A set of vectors is a basis if it is linearly independent and spans the space. Ask about example 3 in office hours.", updatedAt: at(-1, 20), tags: ["study", "math"] },
    { id: "n2", title: "Team sync — action items", body: "Share the draft agenda, confirm the demo date and collect feedback from the pilot group.", updatedAt: at(0, 10, 15), tags: ["work"] },
    { id: "n3", title: "Statistics lab ideas", body: "Compare sample means with a bootstrap. Plot the histogram before and after the transformation.", updatedAt: at(-3, 16), tags: ["study"] },
    { id: "n4", title: "Weekend plan", body: "Long run on Saturday morning, groceries, and two hours of reading for Organic Chemistry.", updatedAt: at(-2, 8, 30), tags: ["personal"] },
  ];
}

export type DocType = "pdf" | "docx" | "xlsx" | "pptx" | "image" | "text";
export type DocProcessing = "processed" | "processing" | "queued" | "needs_ocr";

export interface DemoDocument {
  id: string;
  name: string;
  type: DocType;
  sizeKb: number;
  addedAt: Date;
  processing: DocProcessing;
}

export function demoDocuments(): DemoDocument[] {
  return [
    { id: "d1", name: "Syllabus — Linear Algebra.pdf", type: "pdf", sizeKb: 420, addedAt: at(-5), processing: "processed" },
    { id: "d2", name: "Lab report template.docx", type: "docx", sizeKb: 86, addedAt: at(-4), processing: "processed" },
    { id: "d3", name: "Study schedule.xlsx", type: "xlsx", sizeKb: 54, addedAt: at(-3), processing: "processing" },
    { id: "d4", name: "Lecture 9 slides.pptx", type: "pptx", sizeKb: 2310, addedAt: at(-1), processing: "queued" },
    { id: "d5", name: "Whiteboard photo.png", type: "image", sizeKb: 1180, addedAt: at(-1), processing: "needs_ocr" },
    { id: "d6", name: "Reading list.txt", type: "text", sizeKb: 4, addedAt: at(0), processing: "processed" },
  ];
}

export interface DemoMemory {
  id: string;
  text: string;
  source: string;
  createdAt: Date;
}

export function demoMemory(): DemoMemory[] {
  return [
    { id: "m1", text: "Prefers deep-work blocks in the morning.", source: "ASTA conversation (demo)", createdAt: at(-6) },
    { id: "m2", text: "Studies Linear Algebra and Statistics this term.", source: "Syllabus — Linear Algebra.pdf", createdAt: at(-5) },
    { id: "m3", text: "Wants a reminder the evening before each deadline.", source: "Settings (demo)", createdAt: at(-3) },
    { id: "m4", text: "Keeps Thursday afternoons free for office hours.", source: "ASTA conversation (demo)", createdAt: at(-2) },
  ];
}

/** Weekly work minutes (planned vs completed), Monday to Sunday. */
export const weeklyMinutes = [
  { day: 1, planned: 150, done: 150 },
  { day: 2, planned: 120, done: 90 },
  { day: 3, planned: 180, done: 180 },
  { day: 4, planned: 90, done: 60 },
  { day: 5, planned: 120, done: 0 },
  { day: 6, planned: 60, done: 45 },
  { day: 0, planned: 0, done: 0 },
] as const;

export const categoryMinutes: { category: Category; minutes: number }[] = [
  { category: "study", minutes: 330 },
  { category: "work", minutes: 140 },
  { category: "health", minutes: 90 },
  { category: "personal", minutes: 40 },
];

export const integrationSources = [
  "google_calendar",
  "outlook",
  "moodle",
  "ical",
  "gmail",
  "notion",
  "telegram",
  "whatsapp",
  "google_drive",
  "onedrive",
  "folders",
  "web",
] as const;
export type IntegrationId = (typeof integrationSources)[number];
