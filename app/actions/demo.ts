"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { attempt, type FormState } from "@/lib/actions";
import { endSession, startSession } from "@/lib/auth";
import { adminForAction } from "@/lib/auth/guards";
import { demoAccount, removeDemo } from "@/lib/demo";
import { AppError } from "@/lib/errors";

/** One-tap sign-in as the demo member or demo store owner (demo mode only, no WhatsApp code). */
export async function demoSignInAction(form: FormData) {
  const kind = form.get("kind") === "store" ? "store" : "member";
  const userId = await demoAccount(kind);
  await startSession(userId);
  redirect(kind === "store" ? "/store" : "/perks");
}

export async function exitDemoAction() {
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
