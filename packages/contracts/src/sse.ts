/** One parsed Server-Sent Event. `data` is the raw (joined) data field. */
export interface SseMessage {
  event: string;
  data: string;
}

/**
 * Incremental SSE parser: feed text chunks, get complete messages. Handles CRLF, chunk boundaries inside a
 * line, multi-line data fields, comments and a missing event name (defaults to "message").
 */
export class SseParser {
  private buffer = "";
  private event = "";
  private data: string[] = [];

  push(chunk: string): SseMessage[] {
    this.buffer += chunk;
    const out: SseMessage[] = [];
    let idx: number;
    while ((idx = this.buffer.search(/\r\n|\n|\r/)) !== -1) {
      const sep = this.buffer.startsWith("\r\n", idx) ? 2 : 1;
      // A lone "\r" at the very end may be the first half of "\r\n": wait for more input.
      if (this.buffer[idx] === "\r" && sep === 1 && idx === this.buffer.length - 1) break;
      const line = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + sep);
      const msg = this.line(line);
      if (msg) out.push(msg);
    }
    return out;
  }

  /** Flush a final unterminated message at end of stream. */
  end(): SseMessage[] {
    const out: SseMessage[] = [];
    if (this.buffer) {
      const msg = this.line(this.buffer);
      this.buffer = "";
      if (msg) out.push(msg);
    }
    const last = this.line("");
    if (last) out.push(last);
    return out;
  }

  private line(line: string): SseMessage | null {
    if (line === "") {
      if (this.data.length === 0) {
        this.event = "";
        return null;
      }
      const msg = { event: this.event || "message", data: this.data.join("\n") };
      this.event = "";
      this.data = [];
      return msg;
    }
    if (line.startsWith(":")) return null;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") this.event = value;
    else if (field === "data") this.data.push(value);
    return null;
  }
}

/** Async iterate the messages of a streamed response body. Malformed JSON events are skipped by the caller. */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseMessage> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const m of parser.push(decoder.decode(value, { stream: true }))) yield m;
    }
    for (const m of parser.push(decoder.decode())) yield m;
    for (const m of parser.end()) yield m;
  } finally {
    reader.releaseLock();
  }
}
