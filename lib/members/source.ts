import { hmac } from "@/lib/auth/secret";
import { db } from "@/lib/db";
import { isBot } from "@/lib/links";
import { normalizePhone } from "@/lib/phone";
import type { Tx } from "@/lib/tx";

// Where sign-ups come from, for the stats bots (lib/bot/stats.ts).
//
//  /join?src=ig_bio   the src tag rides in a hidden field on the join form (and a loop_src cookie
//                     set by proxy.ts, for visitors who land elsewhere first) and is saved on
//                     the member as Member.src. No tag: "unknown".
//  JoinVisit          one row per /join page view (device id + src), repeat views within 30
//                     minutes skipped, link-preview bots skipped.
//  JoinStart          one row per code sent from /join. The number itself is not kept, only
//                     its HMAC, so "started but never confirmed" can be counted without
//                     storing anyone's phone. Marked verifiedAt when the number joins.

export const UNKNOWN_SRC = "unknown";
const SRC_RE = /^[a-z0-9][a-z0-9_.-]{0,59}$/;
const REPEAT_WINDOW_MS = 30 * 60_000;

/** "IG_Bio" → "ig_bio". Anything that isn't a short tag (letters, digits, _ . -) → null. */
export function cleanSrc(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  return SRC_RE.test(s) ? s : null;
}

/** The first usable tag, or "unknown". */
export function pickSrc(...candidates: unknown[]): string {
  for (const c of candidates) {
    const s = cleanSrc(c);
    if (s) return s;
  }
  return UNKNOWN_SRC;
}

export function phoneHash(phone: string): string {
  return hmac(`join-phone:${normalizePhone(phone) ?? phone}`);
}

/** A /join page view. Never throws: a failed count must not break the page. */
export async function recordJoinVisit(
  input: { visitorId: string | null; userAgent: string | null; src: string },
  now = new Date(),
): Promise<boolean> {
  try {
    if (isBot(input.userAgent) || !input.visitorId) return false;
    const visitorId = input.visitorId.slice(0, 64);
    const recent = await db.joinVisit.findFirst({
      where: { visitorId, createdAt: { gt: new Date(now.getTime() - REPEAT_WINDOW_MS) } },
      select: { id: true },
    });
    if (recent) return false;
    await db.joinVisit.create({ data: { visitorId, src: input.src, createdAt: now } });
    return true;
  } catch (e) {
    console.error("join visit not recorded", e);
    return false;
  }
}

/** A code was sent from /join to this number. */
export async function recordJoinStart(phone: string, src: string, now = new Date()) {
  await db.joinStart.create({
    data: { phoneHash: phoneHash(phone), src: pickSrc(src), createdAt: now },
  });
}

/** The number became a member: its earlier starts count as verified. Runs inside joinLoop. */
export async function markJoinVerified(tx: Tx, phone: string, now = new Date()) {
  await tx.joinStart.updateMany({
    where: { phoneHash: phoneHash(phone), verifiedAt: null },
    data: { verifiedAt: now },
  });
}
