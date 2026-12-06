"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, clientIp, parseForm, type FormState } from "@/lib/actions";
import { checkCode, endSession, homeFor, requestCode, startSession } from "@/lib/auth";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { joinLoop } from "@/lib/members/join";
import {
  attributionCookies,
  clearPending,
  getPending,
  safeNext,
  setPending,
  type Pending,
} from "@/lib/pending";
import { applyPartner } from "@/lib/partners/manage";
import { createStore, receiptsInput } from "@/lib/stores/signup";

const VERIFY_PATH: Record<Pending["purpose"], string> = {
  signin: "/signin/verify",
  join: "/join/verify",
  store: "/store/signup/verify",
  partner: "/earn/verify",
};

async function sendAndGo(p: Omit<Pending, "devCode">) {
  const { phone, devCode } = await requestCode(p.phone, await clientIp());
  await setPending({ ...p, phone, devCode });
  redirect(VERIFY_PATH[p.purpose]);
}

/** /signin: send a code to any number. */
export async function signInAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { phone, next } = parseForm(
      z.object({
        phone: z.string().min(1, "Enter your WhatsApp number."),
        next: z.string().optional(),
      }),
      form,
    );
    await sendAndGo({ phone, purpose: "signin", next: safeNext(next) });
  });
}

/** /join: name, number, invite code, consent. */
export async function joinAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const d = parseForm(
      z.object({
        name: z.string().trim().min(1, "Add your name.").max(80),
        phone: z.string().optional(),
        invite: z.string().trim().max(20).optional(),
        consent: z.literal("on", { message: "Tick the box to agree." }),
        alerts: z.string().optional(),
        next: z.string().optional(),
        shop: z.string().trim().max(80).optional(),
        shopContact: z.string().optional(),
      }),
      form,
    );
    // Already a member on this device? Skip straight to the perks.
    const me = await getCurrentUser();
    if (me?.member) redirect(safeNext(d.next) ?? "/perks");
    const join = {
      name: d.name,
      invite: d.invite || undefined,
      alerts: d.alerts === "on",
      consent: true,
      shop: d.shop || undefined,
      shopContact: d.shopContact === "on",
    };
    // Signed in already (a store owner or partner joining as a member): the number is verified.
    if (me) {
      await joinLoop({
        userId: me.id,
        ...join,
        typedCode: join.invite,
        shopSlug: join.shop,
        ...(await attributionCookies()),
      });
      redirect(safeNext(d.next) ?? "/perks");
    }
    if (!d.phone)
      throw new AppError("INVALID_INPUT", undefined, {
        fields: { phone: "Enter your WhatsApp number." },
      });
    await sendAndGo({
      phone: d.phone,
      purpose: "join",
      next: safeNext(d.next),
      join,
    });
  });
}

const storeSignupSchema = z.object({
  storeName: z.string().trim().min(1, "Add your store's name.").max(60),
  ownerName: z.string().trim().min(1, "Add your name.").max(80),
  phone: z.string().optional(),
  receiptsBy: z.enum(["WHATSAPP", "EMAIL"]).default("WHATSAPP"),
  email: z.union([z.literal(""), z.email("Check the email address.")]).optional(),
  categoryId: z.string().min(1, "Pick a category."),
  link: z.string().trim().max(200).optional(),
  sellType: z.enum(["ONLINE", "SOCIAL", "PHYSICAL"], {
    message: "Pick how customers buy from you.",
  }),
  introducerCode: z.string().trim().max(20).optional(),
  terms: z.literal("on", { message: "Agree to the partner terms to continue." }),
});

/** /store/signup: create the store right away when signed in, otherwise verify the number first. */
export async function storeSignupAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const d = parseForm(storeSignupSchema, form);
    const store = {
      storeName: d.storeName,
      ownerName: d.ownerName,
      email: d.email || undefined,
      receiptsBy: d.receiptsBy,
      categoryId: d.categoryId,
      link: d.link || undefined,
      sellType: d.sellType,
      introducerCode: d.introducerCode || undefined,
    };
    receiptsInput(store.receiptsBy, store.email); // ask for a missing email before any code is sent
    const me = await getCurrentUser();
    if (me) {
      await createStore(me.id, store);
      redirect("/store/setup");
    }
    if (!d.phone)
      throw new AppError("INVALID_INPUT", undefined, {
        fields: { phone: "Enter your WhatsApp number." },
      });
    await sendAndGo({ phone: d.phone, purpose: "store", store });
  });
}

/** Code step, for all three purposes. */
export async function verifyAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const pending = await getPending();
    if (!pending) redirect("/signin");
    const code = String(form.get("code") ?? "");
    const user = await checkCode(pending.phone, code);
    await startSession(user.id);

    let to = pending.next ?? homeFor(user);
    if (pending.purpose === "join" && pending.join) {
      const attribution = await attributionCookies();
      await joinLoop({
        userId: user.id,
        name: pending.join.name,
        alerts: pending.join.alerts,
        consent: pending.join.consent,
        typedCode: pending.join.invite,
        shopSlug: pending.join.shop,
        shopContact: pending.join.shopContact,
        ...attribution,
      });
      to = pending.next ?? "/perks";
    } else if (pending.purpose === "store" && pending.store) {
      await createStore(user.id, pending.store);
      to = "/store/setup";
    } else if (pending.purpose === "partner" && pending.partner) {
      await applyPartner(user.id, pending.partner);
      to = "/earn/applied";
    } else if (pending.purpose === "signin") {
      const fresh = await db.user.findUniqueOrThrow({ where: { id: user.id } });
      to = pending.next ?? homeFor(fresh);
    }
    await clearPending();
    redirect(to);
  });
}

export async function resendAction(): Promise<FormState> {
  return attempt(async () => {
    const pending = await getPending();
    if (!pending) redirect("/signin");
    const { devCode } = await requestCode(pending.phone, await clientIp());
    await setPending({ ...pending, devCode });
    return { status: "ok", message: "We sent a new code." };
  });
}

/** Signs out. A form may pass `next` to land somewhere else, e.g. back on a sign-up form. */
export async function signOutAction(form?: FormData) {
  await endSession();
  redirect(safeNext(String(form?.get("next") ?? "")) ?? "/");
}

/** /earn application. Signed in: apply now. Otherwise verify the number first. */
export async function partnerApplyAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const d = parseForm(
      z.object({
        name: z.string().trim().max(80).optional(),
        phone: z.string().optional(),
        type: z.enum(["CREATOR", "STORE_INTRODUCER"], {
          message: "Pick how you'd work with Loop.",
        }),
        displayName: z.string().trim().min(1, "Add the name people know you by.").max(80),
        link: z.string().trim().max(200).optional(),
        audience: z.string().trim().max(500).optional(),
      }),
      form,
    );
    const partner = {
      name: d.name || d.displayName,
      type: d.type,
      displayName: d.displayName,
      link: d.link || undefined,
      audience: d.audience || undefined,
    };
    const me = await getCurrentUser();
    if (me) {
      await applyPartner(me.id, partner);
      redirect("/earn/applied");
    }
    if (!d.phone)
      throw new AppError("INVALID_INPUT", undefined, {
        fields: { phone: "Enter your WhatsApp number." },
      });
    await sendAndGo({ phone: d.phone, purpose: "partner", partner });
  });
}
