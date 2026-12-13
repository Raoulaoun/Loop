import { db } from "@/lib/db";
import { isBot } from "@/lib/links";
import { normalizeSrc } from "@/lib/members/signup";

// Where sign-ups come from, for the stats bots (lib/bot/stats.ts).
//
//  /join?src=ig_bio   the src tag rides in a hidden field on the join form (or comes from the
//                     loop_src cookie proxy.ts sets on any landing page) and is saved on the
//                     unverified MemberSignup row (lib/members/signup.ts) and on the member
//                     (Member.src). No tag: "unknown" on the member.
//  JoinVisit          one row per /join page view (device id + src): repeat views within 30
//                     minutes and link-preview bots are skipped. Nothing personal is kept.

export const UNKNOWN_SRC = "unknown";
const REPEAT_WINDOW_MS = 30 * 60_000;

/** "IG_Bio" → "ig_bio". Anything that isn't a short tag (letters, digits, _ . -) → null. */
export function cleanSrc(raw: unknown): string | null {
  return typeof raw === "string" ? normalizeSrc(raw) : null;
}

/** The first usable tag, or "unknown". */
export function pickSrc(...candidates: unknown[]): string {
  for (const c of candidates) {
    const s = cleanSrc(c);
    if (s) return s;
  }
  return UNKNOWN_SRC;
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
