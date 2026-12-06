import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { demoEnabled } from "@/lib/demo";

// "Now" for a request. Always the real time, except for a demo account in demo mode
// that picked a date in the demo bar (to try the Christmas window before or after it).
// Real members, stores and scheduled jobs never see a faked date.

export const DEMO_NOW_COOKIE = "loop_demo_now";

export async function appNow(): Promise<Date> {
  if (!demoEnabled()) return new Date();
  const raw = (await cookies()).get(DEMO_NOW_COOKIE)?.value;
  if (!raw) return new Date();
  const user = await getCurrentUser();
  if (!user?.demo) return new Date();
  const at = new Date(raw);
  return Number.isNaN(at.getTime()) ? new Date() : at;
}
