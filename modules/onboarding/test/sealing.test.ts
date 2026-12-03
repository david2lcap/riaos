import { describe, expect, it } from "vitest";
import { FieldCipher } from "../src/index.js";
import { mapSealed, mask } from "../src/sealing.js";

describe("FieldCipher", () => {
  const cipher = new FieldCipher(FieldCipher.generateKey());

  it("round-trips and keeps only the last four in clear", () => {
    const s = cipher.seal("123456789");
    expect(s.last4).toBe("6789");
    expect(s.cipher).not.toContain("123456789");
    expect(cipher.open(s)).toBe("123456789");
  });

  it("uses a fresh IV each time", () => {
    expect(cipher.seal("123456789").cipher).not.toBe(cipher.seal("123456789").cipher);
  });

  it("rejects tampered data and the wrong key", () => {
    const s = cipher.seal("123456789");
    const parts = s.cipher.split(".");
    parts[3] = Buffer.from("999999999").toString("base64");
    expect(() => cipher.open({ ...s, cipher: parts.join(".") })).toThrow();
    expect(() => new FieldCipher(FieldCipher.generateKey()).open(s)).toThrow();
  });

  it("rejects keys of the wrong length", () => {
    expect(() => new FieldCipher(Buffer.alloc(16).toString("base64"))).toThrow(/32 bytes/);
  });

  it("masks sealed values anywhere in a structure", () => {
    const doc = { a: [{ ssn: cipher.seal("123456789") }], b: { n: 1 } };
    expect(mapSealed(doc, mask)).toEqual({ a: [{ ssn: { provided: true, last4: "6789" } }], b: { n: 1 } });
  });
});
