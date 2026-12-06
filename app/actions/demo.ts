"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { attempt, type FormState } from "@/lib/actions";
import { endSession, startSession } from "@/lib/auth";
import { adminForAction } from "@/lib/auth/guards";
import { demoAccount, removeDemo } from "@/lib/demo";
import { DEMO_NOW_COOKIE } from "@/lib/clock";
import { AppError } from "@/lib/errors";
import { getCurrentUser } from "@/lib/auth";
import { demoEnabled } from "@/lib/demo";
import { beirutDayStart } from "@/lib/time";

/** One-tap sign-in as the demo member or demo store owner (demo mode only, no WhatsApp code). */
export async function demoSignInAction(form: FormData) {
  const kind = form.get("kind") === "store" ? "store" : "member";
  const userId = await demoAccount(kind);
  await startSession(userId);
  redirect(kind === "store" ? "/store" : "/perks");
}

export async function exitDemoAction() {
  (await cookies()).delete(DEMO_NOW_COOKIE);
  await endSession();
  redirect("/");
}

/** Admin: delete all demo accounts, the demo store and their activity. */
export async function removeDemoAction(_: FormState): Promise<FormState> {
  return attempt(async () => {
    const a = await adminForAction();
    if (!a) throw new AppError("FORBIDDEN");
    const r = await removeDemo(a.id);
    revalidatePath("/admin");
    return {
      status: "ok",
      message: `Removed ${r.stores} demo store and ${r.users} demo accounts.`,
    };
  });
}

/**
 * Demo accounts only: pretend today is another day (noon, Beirut), to try the
 * Christmas window before, during or after it. "real" goes back to the real date.
 */
export async function setDemoDateAction(form: FormData) {
  const user = await getCurrentUser();
  if (!demoEnabled() || !user?.demo) throw new AppError("FORBIDDEN");
  const day = String(form.get("day") ?? "");
  const jar = await cookies();
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const at = new Date(beirutDayStart(day).getTime() + 12 * 3_600_000);
    jar.set(DEMO_NOW_COOKIE, at.toISOString(), { httpOnly: true, sameSite: "lax", path: "/" });
  } else {
    jar.delete(DEMO_NOW_COOKIE);
  }
  // Back to the page the bar was on.
  const ref = (await headers()).get("referer");
  let back = "/";
  try {
    if (ref) {
      const u = new URL(ref);
      back = u.pathname + u.search;
    }
  } catch {}
  redirect(back.startsWith("/") && !back.startsWith("//") ? back : "/");
}
