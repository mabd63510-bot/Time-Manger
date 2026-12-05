import type {
  AvailabilityOut,
  CalendarOut,
  CountItem,
  EventCreate,
  EventOut,
  EventUpdate,
  FindIn,
  FindOut,
  NoteCreate,
  NoteList,
  NoteOut,
  NoteUpdate,
  PreferencesOut,
  PreferencesUpdate,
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

  const get = <T>(path: string, query?: Query) => request<T>("GET", path, { query });
  const post = <T>(path: string, body?: unknown, query?: Query) => request<T>("POST", path, { body, query });
  const patch = <T>(path: string, body: unknown) => request<T>("PATCH", path, { body });
  const del = (path: string, query?: Query) => request<void>("DELETE", path, { query: { confirm: true, ...query } });

  return {
    request,
    health: () => get<{ status: string; version: string; ai: string }>("/health"),
    tasks: {
      list: (q: { status?: TaskStatus; priority?: Priority; category?: string; parent_id?: string } = {}) =>
        get<TaskList>("/tasks", { limit: 500, ...q }),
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
        get<SessionOut[]>("/work-sessions", { limit: 500, ...q }),
      create: (body: SessionCreate) => post<SessionOut>("/work-sessions", body),
      update: (id: string, body: SessionUpdate) => patch<SessionOut>(`/work-sessions/${id}`, body),
      transition: (id: string, body: SessionTransitionIn) => post<SessionOut>(`/work-sessions/${id}/transition`, body),
      remove: (id: string) => del(`/work-sessions/${id}`),
    },
    events: {
      create: (body: EventCreate) => post<EventOut>("/events", body),
      get: (id: string) => get<EventOut>(`/events/${id}`),
      update: (id: string, body: EventUpdate) => patch<EventOut>(`/events/${id}`, body),
      remove: (id: string) => del(`/events/${id}`),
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
  };
}

export type ApiClient = ReturnType<typeof createClient>;

/** Shared instance used by the web app. */
export const api: ApiClient = createClient();
