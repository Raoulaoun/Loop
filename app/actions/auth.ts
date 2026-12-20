"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, clientIp, parseForm, type FormState } from "@/lib/actions";
import { claimAgentStores } from "@/lib/agents/stores";
import { checkCode, endSession, homeFor, requestCode, startSession } from "@/lib/auth";
import { passwordSignIn } from "@/lib/auth/password";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { AppError, ERROR_MESSAGES } from "@/lib/errors";
import { JOINED_COOKIE } from "@/lib/joined";
import { joinLoop } from "@/lib/members/join";
import { startMemberSignup, verifyMemberSignup } from "@/lib/members/signup";
import { cleanSrc, pickSrc } from "@/lib/members/source";
import {
  attributionCookies,
  srcCookie,
  clearPending,
  getPending,
  safeNext,
  setPending,
  type Pending,
} from "@/lib/pending";
import { applyPartner } from "@/lib/partners/manage";
import { STORE_COOKIE } from "@/lib/auth/guards";
import { MAX_UPLOAD_BYTES, saveImage } from "@/lib/storage";
import { addPhoto } from "@/lib/stores/content";
import { startStoreSignup, verifyStoreSignup } from "@/lib/stores/signup";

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

/** /signin/viewer: username and password, viewer-only accounts (lib/auth/password.ts). */
export async function viewerSignInAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const d = parseForm(
      z.object({
        login: z.string().trim().min(1, "Enter your username.").max(60),
        password: z.string().min(1).max(200),
        next: z.string().optional(),
      }),
      form,
    );
    const user = await passwordSignIn(d.login, d.password, await clientIp());
    await startSession(user.id);
    redirect(safeNext(d.next) ?? "/admin");
  });
}

/** Where a new member lands: `next` (e.g. back to a perk they were claiming) or the perks. */
async function welcomeNewMember(next: string | undefined) {
  // Read once in the browser (components/join.tsx): pixel CompleteRegistration and the welcome.
  (await cookies()).set(JOINED_COOKIE, "1", {
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });
  redirect(next ?? "/perks");
}

/**
 * /join → "Get in and explore perks": save the name, number and `src` straight away as an
 * unverified sign-up (lib/members/signup.ts), then send the WhatsApp code. Continuing is the
 * agreement (LOOP_GENERAL_WORDING); WhatsApp alerts are asked after joining. `invite` comes
 * only from ?invite= in the link.
 */
export async function joinAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const d = parseForm(
      z.object({
        name: z.string().trim().min(1, "Add your name.").max(80),
        phone: z.string().optional(),
        invite: z.string().trim().max(20).optional(),
        src: z.string().trim().max(60).optional(),
        next: z.string().optional(),
        shop: z.string().trim().max(80).optional(),
      }),
      form,
    );
    // Already a member on this device? Skip straight to the perks.
    const me = await getCurrentUser();
    if (me?.member) redirect(safeNext(d.next) ?? "/perks");
    if (!me && !d.phone?.trim())
      throw new AppError("INVALID_INPUT", undefined, {
        fields: { phone: "Enter your WhatsApp number." },
      });
    const pending = await getPending();
    const src = cleanSrc(d.src) ?? cleanSrc(await srcCookie());
    const signup = await startMemberSignup({
      name: d.name,
      phone: me ? me.phone : d.phone!,
      src,
      ip: await clientIp(),
      replaceId: pending?.purpose === "join" ? pending.join?.signupId : null,
    });
    const join = {
      name: d.name,
      invite: d.invite || undefined,
      alerts: false,
      consent: true,
      shop: d.shop || undefined,
      // A shop's own link says so in the agreement line (SHOP_LINK_WORDING).
      shopContact: !!d.shop,
      signupId: signup.id,
      // Hidden field from /join?src=..., else the tag kept from the landing page, else "unknown".
      src: pickSrc(src),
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
      await verifyMemberSignup(signup.id, me.id);
      await welcomeNewMember(safeNext(d.next));
    }
    await sendAndGo({ phone: signup.phone, purpose: "join", next: safeNext(d.next), join });
  });
}

const storeSignupSchema = z.object({
  storeName: z.string().trim().min(1, "Add your store's name.").max(60),
  categoryId: z.string().min(1, "Pick a category."),
  phone: z.string().optional(),
  link: z.string().trim().max(200).optional(),
  introducerCode: z.string().trim().max(20).optional(),
  replaceId: z.string().optional(),
  src: z.string().max(200).optional(),
});

/** Optional logo from the sign-up form, checked before anything is saved. */
function signupLogo(form: FormData): File | null {
  const f = form.get("logo");
  if (!(f instanceof File) || f.size === 0) return null;
  if (!["image/jpeg", "image/png", "image/webp"].includes(f.type))
    throw new AppError("PHOTO_TYPE", undefined, { fields: { logo: ERROR_MESSAGES.PHOTO_TYPE } });
  if (f.size > MAX_UPLOAD_BYTES)
    throw new AppError("PHOTO_TOO_LARGE", undefined, {
      fields: { logo: ERROR_MESSAGES.PHOTO_TOO_LARGE },
    });
  return f;
}

async function openStore(storeId: string) {
  (await cookies()).set(STORE_COOKIE, storeId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

/**
 * /store/signup → "Create my store": save the store as unverified right away, then send the
 * WhatsApp code. Signed in already: the number is confirmed, so the panel opens directly.
 */
export async function storeSignupAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const d = parseForm(storeSignupSchema, form);
    const logo = signupLogo(form);
    const me = await getCurrentUser();
    if (!me && !d.phone?.trim())
      throw new AppError("INVALID_INPUT", undefined, {
        fields: { phone: "Enter your WhatsApp number." },
      });
    // "Change number" on the code screen edits the store that's waiting for its code.
    const pending = await getPending();
    const replaceId =
      d.replaceId && pending?.purpose === "store" && pending.store?.storeId === d.replaceId
        ? d.replaceId
        : null;
    const store = await startStoreSignup({
      storeName: d.storeName,
      categoryId: d.categoryId,
      phone: me ? me.phone : d.phone!,
      link: d.link || undefined,
      introducerCode: d.introducerCode || (await attributionCookies()).linkCode,
      replaceId,
      ip: await clientIp(),
      // Hidden field from ?src=, else the first landing page's tag (loop_src), else "unknown".
      src: pickSrc(d.src, await srcCookie()),
    });
    if (logo) await addPhoto(store.id, "LOGO", await saveImage(logo, `stores/${store.id}`, 800));
    if (me) {
      await verifyStoreSignup(store.id, me.id);
      await openStore(store.id);
      redirect("/store/setup");
    }
    await sendAndGo({ phone: store.signupPhone!, purpose: "store", store: { storeId: store.id } });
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
    // A store an agent set up from its DM, registered with this number: the code confirms it
    // and the user becomes its owner (lib/agents/stores.ts).
    const claimed = await claimAgentStores(user.id);

    let to = pending.next ?? homeFor(user);
    if (pending.purpose === "join" && pending.join) {
      const attribution = await attributionCookies();
      // Someone who's already a member, joining again from another device, just signs in.
      const wasMember = !!(await db.member.findUnique({ where: { userId: user.id } }));
      await joinLoop({
        userId: user.id,
        name: pending.join.name,
        alerts: pending.join.alerts,
        consent: pending.join.consent,
        typedCode: pending.join.invite,
        shopSlug: pending.join.shop,
        shopContact: pending.join.shopContact,
        ...attribution,
        src: pending.join.src,
      });
      if (pending.join.signupId) await verifyMemberSignup(pending.join.signupId, user.id);
      await clearPending();
      if (wasMember) redirect(pending.next ?? "/perks");
      await welcomeNewMember(pending.next);
    } else if (pending.purpose === "store" && pending.store) {
      await verifyStoreSignup(pending.store.storeId, user.id);
      await openStore(pending.store.storeId);
      to = "/store/setup";
    } else if (pending.purpose === "partner" && pending.partner) {
      await applyPartner(user.id, pending.partner);
      to = "/earn/applied";
    } else if (pending.purpose === "signin") {
      const fresh = await db.user.findUniqueOrThrow({ where: { id: user.id } });
      to = pending.next ?? homeFor(fresh);
      if (claimed.length) {
        await openStore(claimed[0]);
        to = "/store/setup";
      }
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
