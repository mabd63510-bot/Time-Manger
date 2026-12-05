import { describe, expect, it } from "vitest";
import { readSse, SseParser } from "./sse";

describe("SseParser", () => {
  it("parses events split across arbitrary chunks", () => {
    const text = 'event: delta\ndata: {"type":"delta","text":"Hi"}\n\nevent: done\ndata: {"type":"done"}\n\n';
    for (const size of [1, 3, 7, text.length]) {
      const p = new SseParser();
      const out = [];
      for (let i = 0; i < text.length; i += size) out.push(...p.push(text.slice(i, i + size)));
      expect(out.map((m) => m.event)).toEqual(["delta", "done"]);
      expect(JSON.parse(out[0]!.data)).toEqual({ type: "delta", text: "Hi" });
    }
  });

  it("handles CRLF, comments, multi-line data and a default event name", () => {
    const p = new SseParser();
    const out = p.push(": keep-alive\r\ndata: a\r\ndata: b\r\n\r\n");
    expect(out).toEqual([{ event: "message", data: "a\nb" }]);
  });

  it("waits when CRLF is split between chunks", () => {
    const p = new SseParser();
    expect(p.push("data: x\r")).toEqual([]);
    expect(p.push("\n\r\n")).toEqual([{ event: "message", data: "x" }]);
  });

  it("flushes an unterminated final message", () => {
    const p = new SseParser();
    expect(p.push("event: done\ndata: {}")).toEqual([]);
    expect(p.end()).toEqual([{ event: "done", data: "{}" }]);
  });
});

describe("readSse", () => {
  it("reads a streamed body including multi-byte characters split across chunks", async () => {
    const bytes = new TextEncoder().encode('event: delta\ndata: {"text":"שלום"}\n\n');
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes.slice(0, 22));
        c.enqueue(bytes.slice(22));
        c.close();
      },
    });
    const got = [];
    for await (const m of readSse(stream)) got.push(JSON.parse(m.data));
    expect(got).toEqual([{ text: "שלום" }]);
  });
});
