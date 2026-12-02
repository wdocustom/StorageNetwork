import { describe, expect, it } from "vitest";
import { MAX_TOTE_SERIAL, TOTE_CODE_ALPHABET, codeFromScan, encodeToteSerial, formatToteCode, normalizeToteCode, toteQrUrl } from "./tote-codes";

describe("tote codes", () => {
  it("gives every serial its own code (first 200k, plus the top of the range)", () => {
    const seen = new Set<string>();
    for (let n = 1; n <= 200_000; n++) seen.add(encodeToteSerial(n));
    for (let n = MAX_TOTE_SERIAL - 5000; n <= MAX_TOTE_SERIAL; n++) seen.add(encodeToteSerial(n));
    expect(seen.size).toBe(200_000 + 5001);
  });

  it("doesn't read as a counter", () => {
    const a = encodeToteSerial(1000);
    const b = encodeToteSerial(1001);
    expect(a.slice(0, 5)).not.toBe(b.slice(0, 5));
  });

  it("uses 7 unambiguous characters with a valid check character", () => {
    for (const n of [1, 2, 999, 123_456, MAX_TOTE_SERIAL]) {
      const code = encodeToteSerial(n);
      expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{7}$/);
      expect(normalizeToteCode(code)).toBe(code);
    }
    expect(TOTE_CODE_ALPHABET).not.toMatch(/[ILOU]/);
  });

  it("rejects out-of-range serials", () => {
    expect(() => encodeToteSerial(0)).toThrow();
    expect(() => encodeToteSerial(MAX_TOTE_SERIAL + 1)).toThrow();
  });

  it("reads codes the way people type them", () => {
    const code = encodeToteSerial(424242);
    expect(normalizeToteCode(formatToteCode(code).toLowerCase())).toBe(code);
    expect(normalizeToteCode(` ${code.slice(0, 3)} ${code.slice(3)} `)).toBe(code);
  });

  it("catches a mistyped character and swapped neighbours", () => {
    let caught = 0;
    let tried = 0;
    for (let n = 1; n <= 300; n++) {
      const code = encodeToteSerial(n * 7919);
      for (let i = 0; i < 6; i++) {
        for (const c of TOTE_CODE_ALPHABET) {
          if (c === code[i]) continue;
          tried++;
          if (normalizeToteCode(code.slice(0, i) + c + code.slice(i + 1)) === null) caught++;
        }
        if (i < 5 && code[i] !== code[i + 1]) {
          tried++;
          const swapped = code.slice(0, i) + code[i + 1] + code[i] + code.slice(i + 2);
          if (normalizeToteCode(swapped) === null) caught++;
        }
      }
    }
    // Only the 0↔Z pair (values 0 and 31, ≡ mod 31) slips through
    expect(caught / tried).toBeGreaterThan(0.99);
  });
});

describe("codeFromScan", () => {
  it("reads a label's QR URL or a typed code", () => {
    const code = encodeToteSerial(31337);
    expect(codeFromScan(toteQrUrl(code))).toBe(code);
    expect(codeFromScan(`${toteQrUrl(code)}?x=1`)).toBe(code);
    expect(codeFromScan(formatToteCode(code).toLowerCase())).toBe(code);
  });
  it("ignores other QR codes", () => {
    expect(codeFromScan("https://dallas.storage-network.app")).toBeNull();
    expect(codeFromScan("hello")).toBeNull();
    expect(codeFromScan("")).toBeNull();
  });
});
