import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isTeacherKey } from "./tokens";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function newUploadCode(): string {
  let out = "";
  while (out.length < 8) {
    const bytes = randomBytes(16);
    for (const byte of bytes) {
      out += ALPHABET[byte % ALPHABET.length];
      if (out.length === 8) break;
    }
  }
  return out;
}

export function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function teacherKeyFrom(request: Request): string | null {
  const key = request.headers.get("x-teacher-key")?.trim() ?? "";
  return isTeacherKey(key) ? key : null;
}

export function codesEqual(left: string, right: string): boolean {
  return bytesEqual(Buffer.from(left), Buffer.from(right));
}

export function hashesEqual(left: string, right: string): boolean {
  return bytesEqual(Buffer.from(left), Buffer.from(right));
}

export function requestAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const address = forwarded || request.headers.get("x-real-ip")?.trim() || "local";
  return address.slice(0, 200);
}

export function addressHash(address: string): string {
  return createHash("sha256").update(address).digest("hex");
}

function bytesEqual(left: Buffer, right: Buffer): boolean {
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
