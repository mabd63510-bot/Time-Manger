import type {
  CheckInAnswersIn,
  CheckInAnswersOut,
  CheckInList,
  AddIn,
  AddOut,
  FinderOut,
  AdaptersOut,
  AnalyticsSummary,
  AuditList,
  AvailabilityOut,
  BackupList,
  BackupOut,
  CategoryCreate,
  CategoryOut,
  CategoryUpdate,
  ChatBody,
  ConfirmIn,
  ConfirmOut,
  ConnectorList,
  FeedAddOut,
  FeedDeleteOut,
  FeedIn,
  FeedList,
  FeedOut,
  FeedPatch,
  ImportUrlIn,
  RefreshOut,
  DeleteAllIn,
  DeleteAllOut,
  DocumentDetail,
  DocumentList,
  DueReminderList,
  ImportJobList,
  ImportJobOut,
  ImportTextIn,
  InboxApproveIn,
  InboxApproveOut,
  InboxEdit,
  InboxExtractOut,
  InboxList,
  InboxOut,
  ReminderCreate,
  ReminderList,
  ReminderOut,
  ReminderSnooze,
  ReminderUpdate,
  RestoreIn,
  RestoreOut,
  SpeechStatusOut,
  SuggestIn,
  SuggestOut,
  TranscriptionOut,
  CalendarOut,
  CountItem,
  EventCreate,
  EventOccurrence,
  EventOut,
  EventUpdate,
  FindIn,
  FindOut,
  HardwareOut,
  NoteCreate,
  NoteList,
  NoteOut,
  NoteUpdate,
  PreferencesOut,
  PreferencesUpdate,
  ProfileOut,
  ProfileUpdate,
  Priority,
  SessionCreate,
  SessionOut,
  SessionTransitionIn,
  SessionUpdate,
  TaskCreate,
  TaskHistoryOut,
  TaskList,
  TaskOut,
  TaskStatus,
  TaskUpdate,
  TransitionOut,
} from "./types.gen";

import type { AiMemory, AiMemoryList, AiStatus, ChatEvent, PendingList, PendingOutcome } from "./ai-types";
import { readSse } from "./sse";

export const API_BASE = "/api/v1";
export const CLIENT_HEADER = "X-Time-Manger-Client";

/** The API answered with the documented error body (or a non-JSON error). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** The backend could not be reached (network error or the dev proxy reports it is down). */
export class BackendUnreachableError extends Error {
  constructor(message = "Backend not reachable") {
    super(message);
    this.name = "BackendUnreachableError";
  }
}

/** Parse a failed Response into an ApiError. Never throws. */
export async function parseError(res: Response): Promise<ApiError | BackendUnreachableError> {
  let text = "";
  try {
    text = await res.text();
  } catch {
    /* body unreadable */
  }
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  const err = (body as { error?: { code?: unknown; message?: unknown; details?: unknown } } | undefined)?.error;
  if (err && typeof err.code === "string") {
    if (err.code === "backend_unreachable") return new BackendUnreachableError(String(err.message ?? ""));
    return new ApiError(res.status, err.code, typeof err.message === "string" ? err.message : res.statusText, err.details);
  }
  // Proxy/gateway failures without our error format mean the API is not there.
  if (res.status === 502 || res.status === 503 || res.status === 504 || (res.status === 500 && !text)) {
    return new BackendUnreachableError();
  }
  return new ApiError(res.status, "http_error", res.statusText || `HTTP ${res.status}`);
}

export type Query = Record<string, string | number | boolean | null | undefined>;

export function buildQuery(query?: Query): string {
  if (!query) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

export interface ClientOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
}

/** The API's largest page; lists are read page by page up to the end. */
export const PAGE = 500;

export function createClient(options: ClientOptions = {}) {
  const base = options.baseUrl ?? API_BASE;
  // Resolved lazily so tests can supply their own implementation.
  const doFetch: typeof fetch = (...a) => (options.fetch ?? fetch)(...a);

  async function request<T>(method: string, path: string, opts: { body?: unknown; query?: Query } = {}): Promise<T> {
    const headers: Record<string, string> = { [CLIENT_HEADER]: "web", Accept: "application/json" };
    const init: RequestInit = { method, headers };
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    let res: Response;
    try {
      res = await doFetch(`${base}${path}${buildQuery(opts.query)}`, init);
    } catch {
      throw new BackendUnreachableError();
    }
    if (!res.ok) throw await parseError(res);
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  /** Request with a non-JSON body and/or response. Returns the Response (already checked with `res.ok`). */
  async function raw(
    method: string,
    path: string,
    opts: { body?: BodyInit; headers?: Record<string, string>; query?: Query; signal?: AbortSignal } = {},
  ): Promise<Response> {
    const headers: Record<string, string> = { [CLIENT_HEADER]: "web", ...opts.headers };
    const init: RequestInit = { method, headers };
    if (opts.body !== undefined) init.body = opts.body;
    if (opts.signal) init.signal = opts.signal;
    let res: Response;
    try {
      res = await doFetch(`${base}${path}${buildQuery(opts.query)}`, init);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      throw new BackendUnreachableError();
    }
    if (!res.ok) throw await parseError(res);
    return res;
  }

  const get = <T>(path: string, query?: Query) => request<T>("GET", path, { query });
  const post = <T>(path: string, body?: unknown, query?: Query) => request<T>("POST", path, { body, query });
  const patch = <T>(path: string, body: unknown) => request<T>("PATCH", path, { body });
  const del = (path: string, query?: Query) => request<void>("DELETE", path, { query: { confirm: true, ...query } });

  /**
   * Every task, page by page: the API returns at most 500 per request, so an owner with more tasks
   * never silently loses some (the total from the first page says how many pages to read).
   */
  async function allTasks(q: Query): Promise<TaskList> {
    const first = await get<TaskList>("/tasks", { ...q, limit: PAGE, offset: 0 });
    const items = [...first.items];
    while (items.length < first.total) {
      const next = await get<TaskList>("/tasks", { ...q, limit: PAGE, offset: items.length });
      if (next.items.length === 0) break; // the list shrank while reading
      items.push(...next.items);
    }
    return { items, total: Math.max(first.total, items.length) };
  }

  /** Every work session in the range, page by page (no total here: read until a short page). */
  async function allSessions(q: Query): Promise<SessionOut[]> {
    const out: SessionOut[] = [];
    for (;;) {
      const page = await get<SessionOut[]>("/work-sessions", { ...q, limit: PAGE, offset: out.length });
      out.push(...page);
      if (page.length < PAGE) return out;
    }
  }

  return {
    request,
    health: () => get<{ status: string; version: string; ai: string }>("/health"),
    tasks: {
      list: (
        q: { status?: TaskStatus; priority?: Priority; category?: string; parent_id?: string; event_id?: string } = {},
      ) =>
        allTasks(q),
      get: (id: string) => get<TaskOut>(`/tasks/${id}`),
      create: (body: TaskCreate) => post<TaskOut>("/tasks", body),
      update: (id: string, body: TaskUpdate) => patch<TaskOut>(`/tasks/${id}`, body),
      remove: (id: string, subtasks?: "delete" | "detach") => del(`/tasks/${id}`, { subtasks }),
      transition: (id: string, to: TaskStatus) => post<TransitionOut>(`/tasks/${id}/transition`, { to }),
      history: (id: string) => get<TaskHistoryOut[]>(`/tasks/${id}/history`),
      subtasks: (id: string) => get<TaskList>(`/tasks/${id}/subtasks`),
      createSubtask: (id: string, body: TaskCreate) => post<TaskOut>(`/tasks/${id}/subtasks`, body),
    },
    sessions: {
      list: (q: { start?: string; end?: string; task_id?: string } = {}) =>
        allSessions(q),
      create: (body: SessionCreate) => post<SessionOut>("/work-sessions", body),
      update: (id: string, body: SessionUpdate) => patch<SessionOut>(`/work-sessions/${id}`, body),
      transition: (id: string, body: SessionTransitionIn) => post<SessionOut>(`/work-sessions/${id}/transition`, body),
      remove: (id: string) => del(`/work-sessions/${id}`),
    },
    events: {
      create: (body: EventCreate) => post<EventOut>("/events", body),
      get: (id: string) => get<EventOut>(`/events/${id}`),
      update: (id: string, body: EventUpdate) => patch<EventOut>(`/events/${id}`, body),
      /** Delete an event; its linked tasks are unlinked (`cancel`: canceled too). */
      remove: (id: string, linked_tasks?: "keep" | "cancel") => del(`/events/${id}`, { linked_tasks }),
      /** Events in the range with repeats expanded (for the event picker), with linked-task counts. */
      occurrences: (start: string, end: string) => get<EventOccurrence[]>("/events/occurrences", { start, end }),
    },
    calendar: (start: string, end: string) => get<CalendarOut>("/calendar", { start, end }),
    availability: (start: string, end: string, slot_minutes?: 15 | 30 | 60) =>
      get<AvailabilityOut>("/availability", { start, end, slot_minutes }),
    findFreeTime: (body: FindIn) => post<FindOut>("/availability/find", body),
    notes: {
      list: (q: { q?: string; folder?: string; tag?: string; pinned?: boolean } = {}) =>
        get<NoteList>("/notes", { limit: 200, ...q }),
      get: (id: string) => get<NoteOut>(`/notes/${id}`),
      create: (body: NoteCreate) => post<NoteOut>("/notes", body),
      update: (id: string, body: NoteUpdate) => patch<NoteOut>(`/notes/${id}`, body),
      remove: (id: string) => del(`/notes/${id}`),
      folders: () => get<CountItem[]>("/notes/folders"),
      tags: () => get<CountItem[]>("/notes/tags"),
    },
    preferences: {
      get: () => get<PreferencesOut>("/preferences"),
      update: (body: PreferencesUpdate) => patch<PreferencesOut>("/preferences", body),
    },
    profile: {
      get: () => get<ProfileOut>("/profile"),
      update: (body: ProfileUpdate) => patch<ProfileOut>("/profile", body),
    },
    categories: {
      list: () => get<CategoryOut[]>("/categories"),
      create: (body: CategoryCreate) => post<CategoryOut>("/categories", body),
      update: (id: string, body: CategoryUpdate) => patch<CategoryOut>(`/categories/${id}`, body),
      /** Delete; its tasks and events move to `moveTo` or become uncategorized. */
      remove: (id: string, moveTo?: string | null) => del(`/categories/${id}`, moveTo ? { move_to: moveTo } : undefined),
      reorder: (ids: string[]) => request<CategoryOut[]>("PUT", "/categories/order", { body: { ids } }),
    },
    reminders: {
      list: (q: { target_type?: string; target_id?: string; status?: string } = {}) =>
        get<ReminderList>("/reminders", { limit: 200, ...q }),
      due: (until?: string) => get<DueReminderList>("/reminders/due", { until }),
      create: (body: ReminderCreate) => post<ReminderOut>("/reminders", body),
      update: (id: string, body: ReminderUpdate) => patch<ReminderOut>(`/reminders/${id}`, body),
      remove: (id: string) => del(`/reminders/${id}`),
      dismiss: (id: string) => post<ReminderOut>(`/reminders/${id}/dismiss`),
      snooze: (id: string, body: ReminderSnooze) => post<ReminderOut>(`/reminders/${id}/snooze`, body),
    },
    schedule: {
      suggest: (body: SuggestIn) => post<SuggestOut>("/schedule/suggestions", body),
      confirm: (body: ConfirmIn) => post<ConfirmOut>("/schedule/suggestions/confirm", body),
    },
    system: {
      hardware: () => get<HardwareOut>("/system/hardware"),
    },
    analytics: {
      summary: (range: "day" | "week" | "month" | "quarter", date?: string) => get<AnalyticsSummary>("/analytics/summary", { range, date }),
    },
    /** Daily check-in: past events (per occurrence) and missed tasks that still need an answer. */
    checkIn: {
      list: () => get<CheckInList>("/check-in"),
      answer: (body: CheckInAnswersIn) => post<CheckInAnswersOut>("/check-in/answers", body),
    },
    /** Suggest events in pasted text or an imported document; only `add` creates anything. */
    eventFinder: {
      text: (text: string) => post<FinderOut>("/event-finder/text", { text }),
      document: (id: string) => post<FinderOut>(`/event-finder/documents/${id}`),
      add: (body: AddIn) => post<AddOut>("/event-finder/add", body),
    },
    imports: {
      adapters: () => get<AdaptersOut>("/imports/adapters"),
      list: () => get<ImportJobList>("/imports", { limit: 50 }),
      get: (id: string) => get<ImportJobOut>(`/imports/${id}`),
      text: (body: ImportTextIn) => post<ImportJobOut>("/imports/text", body),
      /** Fetch one https web page and import its readable text (proposals wait in the AI Inbox). */
      url: (body: ImportUrlIn) => post<ImportJobOut>("/imports/url", body),
      /**
       * Upload a file as the raw request body (no multipart). The file name travels in the percent-encoded
       * `X-Filename` header. Uses XMLHttpRequest because `fetch` cannot report upload progress.
       */
      file: (file: Blob, filename: string, onProgress?: (fraction: number) => void, signal?: AbortSignal) =>
        uploadFile<ImportJobOut>(options.fetch, `${base}/imports/files`, file, filename, onProgress, signal),
    },
    integrations: {
      list: () => get<ConnectorList>("/integrations"),
      feeds: {
        list: () => get<FeedList>("/integrations/feeds"),
        add: (body: FeedIn, refresh = true) => post<FeedAddOut>("/integrations/feeds", body, { refresh }),
        update: (id: string, body: FeedPatch) => patch<FeedOut>(`/integrations/feeds/${id}`, body),
        refresh: (id: string, force = false) => post<RefreshOut>(`/integrations/feeds/${id}/refresh`, undefined, { force }),
        /** Unsubscribe. `deleteImported` also removes everything imported from the feed; the caller must have asked the user. */
        remove: (id: string, deleteImported = false) =>
          request<FeedDeleteOut>("DELETE", `/integrations/feeds/${id}`, {
            query: { delete_imported: deleteImported, confirm: deleteImported },
          }),
      },
    },
    documents: {
      list: (q: { q?: string } = {}) => get<DocumentList>("/documents", { limit: 100, ...q }),
      get: (id: string) => get<DocumentDetail>(`/documents/${id}`),
      remove: (id: string) => del(`/documents/${id}`),
    },
    inbox: {
      list: (q: { status?: string; classification?: string } = {}) => get<InboxList>("/inbox", { limit: 200, ...q }),
      get: (id: string) => get<InboxOut>(`/inbox/${id}`),
      edit: (id: string, body: InboxEdit) => patch<InboxOut>(`/inbox/${id}`, body),
      approve: (id: string, body: InboxApproveIn = {}) => post<InboxApproveOut>(`/inbox/${id}/approve`, body),
      reject: (id: string) => post<InboxOut>(`/inbox/${id}/reject`),
      extract: (jobId: string, force = false) =>
        post<InboxExtractOut>(`/inbox/extract/${jobId}`, undefined, { force }),
    },
    audit: {
      list: (q: { entity?: string; actor?: string; action?: string; since?: string; until?: string; limit?: number; offset?: number } = {}) =>
        get<AuditList>("/audit", { limit: 50, ...q }),
    },
    data: {
      /** The export zip as a Blob (the caller offers it as a download). */
      exportZip: async () => (await raw("GET", "/data/export", { headers: { Accept: "application/zip" } })).blob(),
      backups: () => get<BackupList>("/data/backups"),
      createBackup: () => post<BackupOut>("/data/backups"),
      restore: (body: RestoreIn) => post<RestoreOut>("/data/restore", body),
      deleteAll: (body: DeleteAllIn) => post<DeleteAllOut>("/data/delete-all", body),
    },
    ai: {
      status: () => get<AiStatus>("/ai/status"),
      speech: () => get<SpeechStatusOut>("/ai/speech"),
      pending: () => get<PendingList>("/ai/pending"),
      confirm: (id: string, conversationId?: string | null) =>
        post<PendingOutcome>(`/ai/pending/${id}/confirm`, undefined, { conversation_id: conversationId }),
      cancel: (id: string, conversationId?: string | null) =>
        post<{ status: "canceled" }>(`/ai/pending/${id}/cancel`, undefined, { conversation_id: conversationId }),
      memories: (q: { kind?: string; limit?: number; offset?: number } = {}) =>
        get<AiMemoryList>("/ai/memories", { limit: 200, ...q }),
      memoryUpdate: (id: string, body: { text?: string | null; metadata?: Record<string, unknown> | null }) =>
        patch<AiMemory>(`/ai/memories/${id}`, body),
      memoryRemove: (id: string) => request<{ status: string }>("DELETE", `/ai/memories/${id}`, { query: { confirm: true } }),
      memoryRemoveAll: () => request<{ status: string; count: number }>("DELETE", "/ai/memories", { query: { confirm: true } }),
      memoryExport: async (fmt: "json" | "markdown") =>
        (await raw("GET", "/ai/memories/export", { query: { fmt } })).text(),
      /** Raw 16 kHz mono 16-bit PCM WAV body. */
      transcribe: async (wav: Blob, language: "auto" | "en" | "he" | "ar" = "auto") =>
        (await (
          await raw("POST", "/ai/transcribe", {
            body: wav,
            headers: { "Content-Type": "audio/wav", Accept: "application/json" },
            query: { language },
          })
        ).json()) as TranscriptionOut,
      /**
       * Chat over Server-Sent Events. Yields the typed events in order; the stream ends after `done` or
       * `error`. Pass an AbortSignal to stop reading. Unparseable events are skipped.
       */
      chat: async function* (body: ChatBody, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
        const res = await raw("POST", "/ai/chat", {
          body: JSON.stringify(body),
          headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
          ...(signal ? { signal } : {}),
        });
        if (!res.body) return;
        for await (const m of readSse(res.body)) {
          try {
            const ev = JSON.parse(m.data) as ChatEvent;
            if (ev && typeof ev === "object" && "type" in ev) yield ev;
          } catch {
            /* ignore a malformed event */
          }
        }
      },
    },
  };
}

function uploadFile<T>(
  fetchImpl: typeof fetch | undefined,
  url: string,
  file: Blob,
  filename: string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<T> {
  // Tests (and non-browser callers) can inject fetch; progress is then reported once at the end.
  if (fetchImpl || typeof XMLHttpRequest === "undefined") {
    const f = fetchImpl ?? fetch;
    return f(url, {
      method: "POST",
      headers: {
        [CLIENT_HEADER]: "web",
        Accept: "application/json",
        "Content-Type": "application/octet-stream",
        "X-Filename": encodeURIComponent(filename),
      },
      body: file,
      ...(signal ? { signal } : {}),
    }).then(
      async (res) => {
        if (!res.ok) throw await parseError(res);
        onProgress?.(1);
        return (await res.json()) as T;
      },
      () => {
        throw new BackendUnreachableError();
      },
    );
  }
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader(CLIENT_HEADER, "web");
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-Filename", encodeURIComponent(filename));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total);
    };
    xhr.onerror = () => reject(new BackendUnreachableError());
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        try {
          resolve(JSON.parse(xhr.responseText) as T);
        } catch {
          reject(new ApiError(xhr.status, "http_error", "Unreadable response"));
        }
      } else {
        void parseError(new Response(xhr.responseText, { status: xhr.status, statusText: xhr.statusText })).then(reject);
      }
    };
    signal?.addEventListener("abort", () => xhr.abort());
    // Send the bytes, not the Blob: the Windows desktop shell (WebView2 custom scheme) drops
    // Blob/File request bodies, so the backend would get an empty upload.
    file.arrayBuffer().then(
      (bytes) => xhr.send(bytes),
      () => reject(new ApiError(0, "file_unreadable", "The file could not be read.")),
    );
  });
}

export type ApiClient = ReturnType<typeof createClient>;

/** Shared instance used by the web app. */
export const api: ApiClient = createClient();
