import { cookies } from "next/headers";
import { z } from "zod";
import { hmac, safeEqual } from "@/lib/auth/secret";

// What someone was doing when we sent them a code: signing in, joining as a
// member, or creating a store. Kept in a signed, short-lived cookie between
// the phone step and the code step.

const PENDING_COOKIE = "loop_pending";
const TTL_SECONDS = 15 * 60;

export const pendingSchema = z.object({
  phone: z.string(),
  purpose: z.enum(["signin", "join", "store", "partner"]),
  next: z.string().optional(),
  devCode: z.string().optional(),
  join: z
    .object({
      name: z.string(),
      invite: z.string().optional(),
      alerts: z.boolean(),
      consent: z.boolean(),
      shop: z.string().optional(),
      shopContact: z.boolean().optional(),
      /** The unverified row saved on tap (lib/members/signup.ts). */
      signupId: z.string().optional(),
      /** ?src= tag from the join link (lib/members/source.ts). */
      src: z.string().optional(),
    })
    .optional(),
  store: z
    .object({
      /** The unverified store saved at sign-up (lib/stores/signup.ts). */
      storeId: z.string(),
    })
    .optional(),
  partner: z
    .object({
      name: z.string(),
      type: z.enum(["CREATOR", "STORE_INTRODUCER"]),
      displayName: z.string(),
      link: z.string().optional(),
      audience: z.string().optional(),
    })
    .optional(),
});
export type Pending = z.infer<typeof pendingSchema>;

export async function setPending(p: Pending) {
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  (await cookies()).set(PENDING_COOKIE, `${body}.${hmac(`pending:${body}`)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: TTL_SECONDS,
    path: "/",
  });
}

export async function getPending(): Promise<Pending | null> {
  const raw = (await cookies()).get(PENDING_COOKIE)?.value;
  if (!raw) return null;
  const i = raw.lastIndexOf(".");
  const body = raw.slice(0, i);
  if (i <= 0 || !safeEqual(raw.slice(i + 1), hmac(`pending:${body}`))) return null;
  try {
    const parsed = pendingSchema.safeParse(JSON.parse(Buffer.from(body, "base64url").toString()));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function clearPending() {
  (await cookies()).delete(PENDING_COOKIE);
}

/** Only allow same-site relative paths as "next". */
export function safeNext(next: string | null | undefined): string | undefined {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\"))
    return undefined;
  return next;
}

/** Attribution cookies set by proxy.ts. */
export async function attributionCookies() {
  const jar = await cookies();
  return {
    linkCode: jar.get("loop_ref")?.value ?? null,
    utmSource: jar.get("loop_utm")?.value ?? null,
    deviceId: jar.get("loop_device")?.value ?? null,
    campaignSlug: jar.get("loop_campaign")?.value ?? null,
  };
}

/** The ?src= tag proxy.ts kept from the visitor's landing page, if any. */
export async function srcCookie(): Promise<string | null> {
  return (await cookies()).get("loop_src")?.value ?? null;
}
