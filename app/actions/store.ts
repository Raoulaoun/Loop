"use server";

import { appNow } from "@/lib/clock";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, parseForm, type FormState } from "@/lib/actions";
import { STORE_COOKIE, storeForAction } from "@/lib/auth/guards";
import { validateCode } from "@/lib/claims/validate";
import { flagLead } from "@/lib/disputes";
import { AppError } from "@/lib/errors";
import { PAYMENT_METHODS, requestTopup, type PaymentMethod } from "@/lib/ledger/credit";
import { parseUsd, usd } from "@/lib/money";
import { saveImage } from "@/lib/storage";
import {
  addPhoto,
  createPerk,
  profileSchema,
  removePhoto,
  setPerkState,
  updatePerk,
  updateProfile,
  type PerkInput,
} from "@/lib/stores/content";
import { updateStoreSettings } from "@/lib/stores/settings";
import { submitStore, setSellType, updateBusiness } from "@/lib/stores/setup";
import { transaction } from "@/lib/tx";

async function owner() {
  const ctx = await storeForAction({ ownerOnly: true });
  if (!ctx) throw new AppError("FORBIDDEN");
  return ctx;
}

const money = (field: string, label = "Enter an amount in dollars, like 25.") =>
  z
    .string()
    .optional()
    .transform((s, ctx) => {
      if (!s?.trim()) return null;
      const c = parseUsd(s);
      if (c === null) {
        ctx.addIssue({ code: "custom", message: label, path: [] });
        return z.NEVER;
      }
      return c;
    })
    .describe(field);

const optInt = z
  .string()
  .optional()
  .transform((s) => (s?.trim() ? Number(s) : null))
  .pipe(z.number().int("Use a whole number.").positive("Use a number above zero.").nullable());

/** Switch between stores when a user has more than one. */
export async function switchStoreAction(form: FormData) {
  const id = String(form.get("storeId") ?? "");
  (await cookies()).set(STORE_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  redirect("/store");
}

// ─── Setup ───────────────────────────────────────────────────────────────────

export async function businessAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { storeId, user } = await owner();
    const d = parseForm(
      z.object({
        receiptsBy: z.enum(["WHATSAPP", "EMAIL"]).default("WHATSAPP"),
        invoiceEmail: z.union([z.literal(""), z.email("Check the email address.")]).optional(),
        registrationNo: z.string().trim().max(40).optional(),
        ownerName: z.string().trim().max(80).optional(),
      }),
      form,
    );
    await updateBusiness(storeId, d, user.id);
    revalidatePath("/store/setup");
    return { status: "ok", message: "Saved." };
  });
}

export async function sellTypeAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { storeId } = await owner();
    const { sellType } = parseForm(
      z.object({
        sellType: z.enum(["ONLINE", "SOCIAL", "PHYSICAL"], {
          message: "Pick how customers buy from you.",
        }),
      }),
      form,
    );
    await setSellType(storeId, sellType);
    revalidatePath("/store", "layout");
    return { status: "ok", message: "Saved." };
  });
}

export async function submitStoreAction(_: FormState): Promise<FormState> {
  return attempt(async () => {
    const { storeId, user } = await owner();
    await submitStore(storeId, user.id);
    revalidatePath("/store/setup");
    return {
      status: "ok",
      message: "Sent for review. We usually reply within a day, on WhatsApp.",
    };
  });
}

// ─── Store page ──────────────────────────────────────────────────────────────

export async function profileAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { storeId } = await owner();
    const d = parseForm(profileSchema, form);
    const { review } = await updateProfile(storeId, d);
    revalidatePath("/store/page");
    return {
      status: "ok",
      message: review
        ? "Sent for review. Your current page stays up until it's approved."
        : "Saved.",
    };
  });
}

export async function photoAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { storeId } = await owner();
    const kind = z.enum(["LOGO", "COVER", "GALLERY"]).parse(form.get("kind"));
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0)
      throw new AppError("INVALID_INPUT", "Choose a photo first.", {
        fields: { file: "Choose a photo first." },
      });
    const url = await saveImage(file, `stores/${storeId}`, kind === "LOGO" ? 800 : 2000);
    const photo = await addPhoto(storeId, kind, url);
    revalidatePath("/store/page");
    return {
      status: "ok",
      message:
        photo.reviewStatus === "WAITING" ? "Uploaded. It shows once we approve it." : "Uploaded.",
    };
  });
}

export async function removePhotoAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { storeId } = await owner();
    await removePhoto(storeId, String(form.get("photoId")));
    revalidatePath("/store/page");
    return { status: "ok", message: "Removed." };
  });
}

// ─── Perks ───────────────────────────────────────────────────────────────────

const perkForm = z.object({
  perkId: z.string().optional(),
  type: z.enum(["PERCENT_OFF", "AMOUNT_OFF", "FREE_ITEM"], { message: "Pick a perk type." }),
  value: z.string().trim().min(1, "Add the discount or the free item."),
  title: z.string().optional(),
  minSpend: money("minSpend"),
  validWhere: z.enum(["ONLINE", "IN_STORE", "BOTH"], { message: "Pick where the code works." }),
  codeValidDays: z.coerce.number().int().min(1, "At least 1 day.").max(365, "At most 365 days."),
  endsAt: z
    .string()
    .optional()
    .transform((s) => (s ? new Date(`${s}T23:59:59+02:00`) : null)),
  monthlyClaimCap: optInt,
  terms: z.string().optional(),
});

export async function perkAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { storeId } = await owner();
    const d = parseForm(perkForm, form);
    const input: PerkInput = {
      type: d.type,
      value: d.value.replace(/[%$]/g, "").trim(),
      title: d.title,
      minSpendCents: d.minSpend,
      validWhere: d.validWhere,
      codeValidDays: d.codeValidDays,
      endsAt: d.endsAt,
      monthlyClaimCap: d.monthlyClaimCap,
      terms: d.terms,
    };
    let message: string;
    if (d.perkId) {
      const { review } = await updatePerk(storeId, d.perkId, input);
      message = review
        ? "Sent for review. The current version stays live until it's approved."
        : "Saved.";
    } else {
      const perk = await createPerk(storeId, input);
      message =
        perk.status === "IN_REVIEW"
          ? "Sent for review. It goes live once approved."
          : "Perk saved.";
    }
    revalidatePath("/store/perks");
    redirect(`/store/perks?saved=${encodeURIComponent(message)}`);
  });
}

export async function perkStateAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { storeId } = await owner();
    const action = z.enum(["pause", "resume", "end", "submit", "delete"]).parse(form.get("action"));
    await setPerkState(storeId, String(form.get("perkId")), action);
    revalidatePath("/store/perks");
    return {
      status: "ok",
      message: {
        pause: "Paused.",
        resume: "Live again.",
        end: "Ended.",
        submit: "Sent for review.",
        delete: "Deleted.",
      }[action],
    };
  });
}

// ─── Validate, leads ─────────────────────────────────────────────────────────

export async function validateAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const ctx = await storeForAction({ ownerOnly: false });
    if (!ctx) throw new AppError("FORBIDDEN");
    const d = parseForm(
      z.object({
        code: z.string().trim().min(4, "Enter the member's code."),
        total: money("total", "Enter the order total, like 45 or 45.50."),
      }),
      form,
    );
    const res = await validateCode(
      {
        storeId: ctx.storeId,
        userId: ctx.user.id,
        code: d.code,
        orderTotalCents: d.total,
      },
      await appNow(),
    );
    revalidatePath("/store/validate");
    return {
      status: "ok",
      // "for Demo M." already ends with a full stop: don't add a second one.
      message: `${res.code} is valid: ${res.perkTitle} for ${res.member}${res.member.endsWith(".") ? "" : "."}${d.total ? ` Order ${usd(d.total)}.` : ""}`,
      data: res,
    };
  });
}

export async function flagAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { storeId, user } = await owner();
    const d = parseForm(
      z.object({
        leadId: z.string(),
        reason: z.enum(["WRONG_NUMBER", "NO_REPLY", "DUPLICATE", "OTHER"], {
          message: "Pick a reason.",
        }),
        note: z.string().trim().max(300).optional(),
      }),
      form,
    );
    const res = await flagLead({
      storeId,
      userId: user.id,
      leadId: d.leadId,
      reason: d.reason,
      note: d.note,
    });
    revalidatePath("/store/leads");
    const message = res.autoAccepted
      ? "Flag accepted: the number doesn't work on WhatsApp, so the credit is back."
      : "Flag sent. Loop will review it.";
    redirect(`/store/leads?done=${encodeURIComponent(message)}`);
  });
}

// ─── Balance ─────────────────────────────────────────────────────────────────

export async function topupAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { storeId, user } = await owner();
    const d = parseForm(
      z.object({
        pack: z.coerce.number({ message: "Pick a pack." }).int(),
        reference: z.string().optional(),
        method: z.enum(Object.keys(PAYMENT_METHODS) as [PaymentMethod, ...PaymentMethod[]], {
          message: "Pick how you paid.",
        }),
      }),
      form,
    );
    const t = await transaction(async (tx) => {
      const open = await tx.topupRequest.count({ where: { storeId, status: "REPORTED" } });
      if (open >= 3)
        throw new AppError(
          "INVALID_INPUT",
          "You already have 3 payments waiting. We'll confirm them first.",
        );
      const t = await requestTopup(tx, storeId, d.pack, d.method, new Date(), d.reference);
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "topup.report",
          target: `store:${storeId}`,
          data: { reference: t.reference },
        },
      });
      return t;
    });
    revalidatePath("/store/balance");
    return {
      status: "ok",
      message: `Thanks. We'll confirm payment ${t.reference} and add ${usd(t.packCreditCents)} credit, usually within a day.`,
    };
  });
}

export async function storeSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { storeId, user } = await owner();
    const d = parseForm(z.object({ cap: money("cap"), alerts: z.string().optional() }), form);
    await updateStoreSettings(
      storeId,
      { monthlyCapCents: d.cap, alertsOn: d.alerts === "on" },
      user.id,
    );
    revalidatePath("/store/balance");
    return { status: "ok", message: "Saved." };
  });
}
