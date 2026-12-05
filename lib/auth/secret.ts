import { createHmac, timingSafeEqual } from "node:crypto";

function sessionSecret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production")
    throw new Error("SESSION_SECRET must be set (16+ characters)");
  return "dev-only-session-secret";
}

export function hmac(value: string): string {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
