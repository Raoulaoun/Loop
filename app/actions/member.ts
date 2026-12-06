"use server";

import { appNow } from "@/lib/clock";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, parseForm, type FormState } from "@/lib/actions";
import { getCurrentUser } from "@/lib/auth/session";
import { claimPerk } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import { withdrawStoreConsent } from "@/lib/members/consent";
import { safeNext } from "@/lib/pending";

/** Claim button on /s/[storeSlug]. Signed-out visitors go to /join and come back. */
export async function claimAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const d = parseForm(
      z.object({
        perkId: z.string().min(1),
        slug: z.string().min(1),
        optIn: z.string().optional(),
        back: z.string().optional(),
      }),
      form,
    );
    const me = await getCurrentUser();
    // Where to come back to after joining: the perks page (with this perk open) or the store page.
    const back = safeNext(d.back) ?? `/s/${encodeURIComponent(d.slug)}`;
    if (!me) redirect(`/join?next=${encodeURIComponent(back)}`);
    if (!me.member) redirect(`/join?next=${encodeURIComponent(back)}`);
    const { claim } = await claimPerk(me.member.id, d.perkId, d.optIn === "on", await appNow());
    redirect(`/me/claimed/${claim.code}`);
  });
}

/** My Loop: stop a store contacting me (future leads only; past charges stand). */
export async function withdrawConsentAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const storeId = String(form.get("storeId") ?? "");
    const me = await getCurrentUser();
    if (!me?.member) redirect("/signin");
    await withdrawStoreConsent(me.member.id, storeId);
    return { status: "ok", message: "Done. That store won't see you in its leads from now on." };
  });
}

/** My Loop: switch the WhatsApp alerts consent on or off. */
export async function alertsAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const me = await getCurrentUser();
    if (!me?.member) redirect("/signin");
    const on = form.get("on") === "1";
    const { setAlertsConsent } = await import("@/lib/members/consent");
    await setAlertsConsent(me.member.id, on);
    return { status: "ok", message: on ? "WhatsApp alerts on." : "WhatsApp alerts off." };
  });
}

export async function updateProfileAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const me = await getCurrentUser();
    if (!me?.member) redirect("/signin");
    const d = parseForm(
      z.object({
        name: z.string().trim().min(1, "Add your name.").max(80),
        area: z.string().trim().max(60).optional(),
        ageBand: z.enum(["", "18-24", "25-34", "35-44", "45+"]).optional(),
      }),
      form,
    );
    await db.$transaction([
      db.user.update({ where: { id: me.id }, data: { name: d.name } }),
      db.member.update({
        where: { id: me.member.id },
        data: { area: d.area || null, ageBand: d.ageBand || null },
      }),
    ]);
    return { status: "ok", message: "Saved." };
  });
}
