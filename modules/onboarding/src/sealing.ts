import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { MaskedValue, SealedValue } from "./types.js";

/**
 * Field-level encryption for SSNs, TINs, ID and account numbers (AES-256-GCM).
 * Values stay encrypted in the store and are only decrypted to build the
 * custodian opening packet.
 */
export class FieldCipher {
  private key: Buffer;

  /** @param key 32 bytes, or base64 of 32 bytes. */
  constructor(key: Buffer | string) {
    this.key = typeof key === "string" ? Buffer.from(key, "base64") : key;
    if (this.key.length !== 32) throw new Error("Field encryption key must be 32 bytes (base64-encoded)");
  }

  static generateKey(): string {
    return randomBytes(32).toString("base64");
  }

  seal(plain: string): SealedValue {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.key, iv);
    const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
    const cipher = ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), data.toString("base64")].join(".");
    return { cipher, last4: plain.slice(-4) };
  }

  open(sealed: SealedValue): string {
    const [v, iv, tag, data] = sealed.cipher.split(".");
    if (v !== "v1" || !iv || !tag || !data) throw new Error("Unrecognized sealed value");
    const d = createDecipheriv("aes-256-gcm", this.key, Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
  }
}

export function isSealed(v: unknown): v is SealedValue {
  return typeof v === "object" && v !== null && "cipher" in v && "last4" in v && Object.keys(v).length === 2;
}

/** Deep-copies a value, replacing every SealedValue with fn(sealed). */
export function mapSealed<T>(value: unknown, fn: (s: SealedValue) => unknown): T {
  if (isSealed(value)) return fn(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapSealed(v, fn)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapSealed(v, fn)])) as T;
  }
  return value as T;
}

export const mask = (s: SealedValue): MaskedValue => ({ provided: true, last4: s.last4 });

/** Invite tokens: random, shown once, stored only as a SHA-256 hash. */
export function newInviteToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

