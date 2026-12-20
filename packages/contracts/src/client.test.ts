import { describe, expect, it, vi } from "vitest";
import { ApiError, BackendUnreachableError, buildQuery, createClient, parseError } from "./client";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("parseError", () => {
  it("reads the documented error format", async () => {
    const err = await parseError(
      json(409, { error: { code: "invalid_transition", message: "Cannot move", details: { allowed: ["pending"] } } }),
    );
    expect(err).toBeInstanceOf(ApiError);
    const apiErr = err as ApiError;
    expect(apiErr.status).toBe(409);
    expect(apiErr.code).toBe("invalid_transition");
    expect(apiErr.message).toBe("Cannot move");
    expect(apiErr.details).toEqual({ allowed: ["pending"] });
  });

  it("keeps conflict details for schedule_conflict", async () => {
    const err = (await parseError(
      json(409, { error: { code: "schedule_conflict", message: "x", details: { conflicts: [{ id: "a" }] } } }),
    )) as ApiError;
    expect(err.code).toBe("schedule_conflict");
    expect((err.details as { conflicts: unknown[] }).conflicts).toHaveLength(1);
  });

  it("maps an empty proxy 500 and a 502 to backend-unreachable", async () => {
    expect(await parseError(new Response("", { status: 500 }))).toBeInstanceOf(BackendUnreachableError);
    expect(await parseError(new Response("bad gateway", { status: 502 }))).toBeInstanceOf(BackendUnreachableError);
  });

  it("maps the proxy's backend_unreachable body", async () => {
    const err = await parseError(json(503, { error: { code: "backend_unreachable", message: "down" } }));
    expect(err).toBeInstanceOf(BackendUnreachableError);
  });

  it("falls back to a generic error for non-JSON bodies", async () => {
    const err = (await parseError(new Response("<html>", { status: 418, statusText: "Teapot" }))) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("http_error");
    expect(err.status).toBe(418);
  });
});

describe("client", () => {
  it("sends the client header and a JSON body, and never an Authorization header", async () => {
    const fetchMock = vi.fn(async () => json(201, { id: "1" }));
    const c = createClient({ fetch: fetchMock as unknown as typeof fetch });
    await c.tasks.create({ title: "A" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/tasks");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-Time-Manger-Client"]).toBe("web");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain("authorization");
    expect(init.body).toBe(JSON.stringify({ title: "A" }));
  });

  it("deletes with ?confirm=true", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    const c = createClient({ fetch: fetchMock as unknown as typeof fetch });
    await c.tasks.remove("abc", "detach");
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe("/api/v1/tasks/abc?confirm=true&subtasks=detach");
  });

  it("throws ApiError on failure and BackendUnreachableError on network failure", async () => {
    const bad = createClient({
      fetch: (async () => json(404, { error: { code: "not_found", message: "no" } })) as typeof fetch,
    });
    await expect(bad.tasks.get("x")).rejects.toMatchObject({ code: "not_found", status: 404 });
    const down = createClient({
      fetch: (async () => {
        throw new TypeError("Failed to fetch");
      }) as typeof fetch,
    });
    await expect(down.health()).rejects.toBeInstanceOf(BackendUnreachableError);
  });

  it("builds queries without empty values and encodes +", () => {
    expect(buildQuery({ a: "x+y", b: undefined, c: "", d: 3 })).toBe("?a=x%2By&d=3");
  });
});

describe("Phase 2 endpoints", () => {
  const sse = (text: string) => new Response(text, { status: 200, headers: { "Content-Type": "text/event-stream" } });

  it("uploads a file as a raw body with a percent-encoded X-Filename and the client header", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, { id: "j1" }));
    const api = createClient({ fetch: fetchMock });
    const progress = vi.fn();
    await api.imports.file(new Blob(["hello"]), "קובץ 1.txt", progress);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/imports/files");
    expect(init.method).toBe("POST");
    expect(init.headers["X-Filename"]).toBe(encodeURIComponent("קובץ 1.txt"));
    expect(init.headers["X-Time-Manger-Client"]).toBe("web");
    expect(init.headers["Content-Type"]).toBe("application/octet-stream");
    expect(init.body).toBeInstanceOf(Blob);
    expect(progress).toHaveBeenCalledWith(1);
  });

  it("maps upload errors such as import_busy to ApiError", async () => {
    const api = createClient({ fetch: vi.fn().mockResolvedValue(json(429, { error: { code: "import_busy", message: "busy" } })) });
    await expect(api.imports.file(new Blob(["x"]), "a.txt")).rejects.toMatchObject({ code: "import_busy", status: 429 });
  });

  it("streams chat events, sends conversation_id and ignores malformed events", async () => {
    const body =
      'event: delta\ndata: {"type":"delta","text":"Hi"}\n\nevent: delta\ndata: not json\n\n' +
      'event: pending_confirmation\ndata: {"type":"pending_confirmation","pending":{"id":"p"}}\n\n' +
      'event: done\ndata: {"type":"done","content":"Hi","conversation_id":"c1"}\n\n';
    const fetchMock = vi.fn().mockResolvedValue(sse(body));
    const api = createClient({ fetch: fetchMock });
    const seen: string[] = [];
    for await (const ev of api.ai.chat({ message: "hello", conversation_id: "c0" })) seen.push(ev.type);
    expect(seen).toEqual(["delta", "pending_confirmation", "done"]);
    const init = fetchMock.mock.calls[0]![1];
    expect(JSON.parse(init.body)).toEqual({ message: "hello", conversation_id: "c0" });
    expect(init.headers.Accept).toBe("text/event-stream");
  });

  it("rejects a chat request with the API error code (no fake stream)", async () => {
    const api = createClient({ fetch: vi.fn().mockResolvedValue(json(409, { error: { code: "ai_off", message: "off" } })) });
    const run = async () => {
      for await (const ev of api.ai.chat({ message: "x" })) void ev;
    };
    await expect(run()).rejects.toMatchObject({ code: "ai_off" });
  });

  it("binds confirm and cancel to the conversation id", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(json(200, { status: "executed", tool: "t" })));
    const api = createClient({ fetch: fetchMock });
    await api.ai.confirm("p1", "conv 1");
    await api.ai.cancel("p2", null);
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/ai/pending/p1/confirm?conversation_id=conv+1");
    expect(fetchMock.mock.calls[1]![0]).toBe("/api/v1/ai/pending/p2/cancel");
  });

  it("sends a WAV transcription as the raw body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, { text: "hi" }));
    const api = createClient({ fetch: fetchMock });
    const wav = new Blob([new Uint8Array(8)], { type: "audio/wav" });
    await api.ai.transcribe(wav, "he");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/ai/transcribe?language=he");
    expect(init.headers["Content-Type"]).toBe("audio/wav");
    expect(init.body).toBe(wav);
  });

  it("deletes with confirm=true and restores with an explicit confirm flag", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(json(200, { status: "deleted", count: 2 })));
    const api = createClient({ fetch: fetchMock });
    await api.ai.memoryRemoveAll();
    await api.documents.remove("d1");
    await api.data.restore({ backup_name: "b.db", confirm: true });
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/ai/memories?confirm=true");
    expect(fetchMock.mock.calls[1]![0]).toBe("/api/v1/documents/d1?confirm=true");
    expect(JSON.parse(fetchMock.mock.calls[2]![1].body)).toEqual({ backup_name: "b.db", confirm: true });
  });

  it("downloads the export as a Blob", async () => {
    const api = createClient({ fetch: vi.fn().mockResolvedValue(new Response(new Uint8Array([80, 75]), { headers: { "Content-Type": "application/zip" } })) });
    const blob = await api.data.exportZip();
    expect(blob.size).toBe(2);
  });
});

describe("lists longer than one page (500)", () => {
  const task = (i: number) => ({ id: `t${i}`, title: `Task ${i}` });
  it("reads every task page by page, so more than 500 tasks are never cut off", async () => {
    const all = Array.from({ length: 1234 }, (_, i) => task(i));
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      const q = new URL(url, "http://x").searchParams;
      const offset = Number(q.get("offset"));
      const limit = Number(q.get("limit"));
      return new Response(JSON.stringify({ items: all.slice(offset, offset + limit), total: all.length }), { status: 200 });
    });
    const c = createClient({ fetch: fetchMock as unknown as typeof fetch });
    const out = await c.tasks.list({ status: "pending" });
    expect(out.items).toHaveLength(1234);
    expect(out.total).toBe(1234);
    expect(new Set(out.items.map((t) => t.id)).size).toBe(1234);
    expect(calls).toHaveLength(3);
    expect(calls.every((u) => u.includes("status=pending") && u.includes("limit=500"))).toBe(true);
  });

  it("reads every work session until a short page", async () => {
    const all = Array.from({ length: 501 }, (_, i) => ({ id: `s${i}` }));
    const fetchMock = vi.fn(async (url: string) => {
      const q = new URL(url, "http://x").searchParams;
      const offset = Number(q.get("offset"));
      return new Response(JSON.stringify(all.slice(offset, offset + Number(q.get("limit")))), { status: 200 });
    });
    const c = createClient({ fetch: fetchMock as unknown as typeof fetch });
    expect(await c.sessions.list({ start: "a", end: "b" })).toHaveLength(501);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
