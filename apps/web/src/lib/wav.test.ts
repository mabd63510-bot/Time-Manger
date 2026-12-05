import { describe, expect, it } from "vitest";
import { downsample, encodeWav, toWavBlob } from "./wav";

describe("wav", () => {
  it("writes a 16 kHz mono 16-bit PCM header", () => {
    const view = new DataView(encodeWav(new Float32Array([0, 1, -1, 0.5])));
    const tag = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(o + i)));
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(8); // 4 samples * 2 bytes
    expect(view.byteLength).toBe(44 + 8);
    expect(view.getInt16(46, true)).toBe(32767);
    expect(view.getInt16(48, true)).toBe(-32768);
  });

  it("clamps out-of-range samples", () => {
    const view = new DataView(encodeWav(new Float32Array([5, -5])));
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32768);
  });

  it("downsamples 48 kHz to 16 kHz by averaging", () => {
    const out = downsample(new Float32Array([0, 0.3, 0.6, 1, 1, 1]), 48_000);
    expect(out).toHaveLength(2);
    expect(out[0]).toBeCloseTo(0.3, 5);
    expect(out[1]).toBeCloseTo(1, 5);
  });

  it("does not upsample", () => {
    const input = new Float32Array(10);
    expect(downsample(input, 8_000)).toBe(input);
  });

  it("reports the duration of the produced clip", () => {
    const { blob, seconds } = toWavBlob([new Float32Array(48_000), new Float32Array(48_000)], 48_000);
    expect(seconds).toBeCloseTo(2, 3);
    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBe(44 + 32_000 * 2);
  });
});
