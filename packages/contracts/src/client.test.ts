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
