"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { attempt, parseForm, type FormState } from "@/lib/actions";
import { adminStoreStatus, adminUpdateStore } from "@/lib/admin/stores";
import { publishAgentStore } from "@/lib/agents/stores";
import { saveCategory, saveSettings } from "@/lib/admin/settings";
import { addViewer, createBotViewer, removeViewer, resetViewerPassword } from "@/lib/admin/viewers";
import { adminForAction } from "@/lib/auth/guards";
import { decideDispute } from "@/lib/disputes";
import { AppError } from "@/lib/errors";
import {
  addAdjustment,
  addFoundingCredit,
  confirmTopup,
  markTopupNotReceived,
  PAYMENT_METHODS,
  recordManualTopup,
  type PaymentMethod,
} from "@/lib/ledger/credit";
import { deleteMemberUser, setBlocked } from "@/lib/members/privacy";
import { parseUsd, usd } from "@/lib/money";
import { markPartnerPaid } from "@/lib/partners/earnings";
import { approvePartner, setPartnerStatus, updatePartnerTerms } from "@/lib/partners/manage";
import { decideReview } from "@/lib/review";
import { settingSchemas } from "@/lib/settings";
import { transaction } from "@/lib/tx";
import { dispatch } from "@/lib/whatsapp";

/** After an action that removes its own row from the page, come back with a message. */
function done(path: string, message: string): never {
  redirect(`${path}?done=${encodeURIComponent(message)}`);
}

async function admin() {
  const a = await adminForAction();
  if (!a) throw new AppError("FORBIDDEN");
  return a;
}

const cents = (msg = "Enter an amount in dollars, like 25 or 12.50.") =>
  z.string().transform((s, ctx) => {
    const neg = s.trim().startsWith("-");
    const c = parseUsd(s.trim().replace(/^-/, ""));
    if (c === null) {
      ctx.addIssue({ code: "custom", message: msg });
      return z.NEVER;
    }
    return neg ? -c : c;
  });

const pctToBps = z.string().transform((s, ctx) => {
  const n = Number(s.replace("%", "").trim());
  if (!Number.isFinite(n) || n < 0 || n > 100) {
    ctx.addIssue({ code: "custom", message: "Enter a percentage between 0 and 100." });
    return z.NEVER;
  }
  return Math.round(n * 100);
});

// ─── Review ──────────────────────────────────────────────────────────────────

export async function reviewAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({
        itemId: z.string(),
        decision: z.enum(["approve", "changes", "reject"]),
        note: z.string().optional(),
        founding: z.string().optional(),
      }),
      form,
    );
    await decideReview(d.itemId, d.decision, a.id, {
      note: d.note,
      foundingCredit: d.founding === "on",
    });
    revalidatePath("/admin", "layout");
    done(
      "/admin/review",
      { approve: "Approved.", changes: "Sent back for changes.", reject: "Rejected." }[d.decision],
    );
  });
}

// ─── Payments ────────────────────────────────────────────────────────────────

export async function topupDecisionAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({ topupId: z.string(), decision: z.enum(["confirm", "not_received"]) }),
      form,
    );
    const ids = await transaction((tx) =>
      d.decision === "confirm"
        ? confirmTopup(tx, d.topupId, a.id)
        : markTopupNotReceived(tx, d.topupId, a.id).then(() => [] as string[]),
    );
    await dispatch(ids);
    revalidatePath("/admin", "layout");
    done(
      "/admin/payments",
      d.decision === "confirm" ? "Confirmed. Credit added." : "Marked as not received.",
    );
  });
}

export async function manualTopupAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({
        storeId: z.string().min(1, "Pick a store."),
        pay: cents(),
        credit: cents(),
        method: z.enum(Object.keys(PAYMENT_METHODS) as [PaymentMethod, ...PaymentMethod[]], {
          message: "Pick a method.",
        }),
      }),
      form,
    );
    const ids = await transaction((tx) =>
      recordManualTopup(
        tx,
        { storeId: d.storeId, payCents: d.pay, creditCents: d.credit, method: d.method },
        a.id,
      ),
    );
    await dispatch(ids);
    revalidatePath("/admin", "layout");
    return { status: "ok", message: `Recorded ${usd(d.pay)} paid, ${usd(d.credit)} credit.` };
  });
}

export async function creditLineAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({
        storeId: z.string().min(1, "Pick a store."),
        kind: z.enum(["FOUNDING", "ADJUSTMENT"]),
        amount: cents(),
        note: z.string().trim().max(200).optional(),
        isCash: z.string().optional(),
      }),
      form,
    );
    const ids = await transaction((tx) =>
      d.kind === "FOUNDING"
        ? addFoundingCredit(tx, d.storeId, d.amount, a.id, d.note)
        : addAdjustment(
            tx,
            { storeId: d.storeId, cents: d.amount, note: d.note ?? "", isCash: d.isCash === "on" },
            a.id,
          ),
    );
    await dispatch(ids);
    revalidatePath("/admin", "layout");
    return {
      status: "ok",
      message: `${d.kind === "FOUNDING" ? "Founding credit" : "Adjustment"} of ${usd(d.amount, { sign: true })} added.`,
    };
  });
}

// ─── Flags ───────────────────────────────────────────────────────────────────

export async function disputeAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({ disputeId: z.string(), decision: z.enum(["accept", "reject"]) }),
      form,
    );
    await decideDispute(d.disputeId, d.decision === "accept", a.id);
    revalidatePath("/admin", "layout");
    done(
      "/admin/flags",
      d.decision === "accept" ? "Accepted and refunded." : "Rejected. The charge stands.",
    );
  });
}

// ─── Partners ────────────────────────────────────────────────────────────────

export async function approvePartnerAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({
        partnerId: z.string(),
        code: z.string().trim().min(3, "Codes use 3–20 letters and numbers."),
        share: pctToBps,
        months: z.coerce.number().int().min(1).max(120),
      }),
      form,
    );
    const p = await approvePartner(
      d.partnerId,
      { code: d.code, shareBps: d.share, months: d.months },
      a.id,
    );
    revalidatePath("/admin", "layout");
    done("/admin/partners", `Approved with code ${p.code}. We sent it on WhatsApp.`);
  });
}

export async function partnerTermsAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({
        partnerId: z.string(),
        share: pctToBps,
        months: z.coerce.number().int().min(1).max(120),
      }),
      form,
    );
    await updatePartnerTerms(d.partnerId, { shareBps: d.share, months: d.months }, a.id);
    revalidatePath("/admin/partners");
    return { status: "ok", message: "Saved. Applies to months not yet worked out." };
  });
}

export async function partnerStatusAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({ partnerId: z.string(), status: z.enum(["DECLINED", "PAUSED", "APPROVED"]) }),
      form,
    );
    await setPartnerStatus(d.partnerId, d.status, a.id);
    revalidatePath("/admin", "layout");
    done(
      "/admin/partners",
      { DECLINED: "Declined.", PAUSED: "Paused.", APPROVED: "Active again." }[d.status],
    );
  });
}

export async function payPartnerAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const res = await markPartnerPaid(String(form.get("partnerId")), a.id);
    revalidatePath("/admin/partners");
    done("/admin/partners", `Marked ${res.label} as paid.`);
  });
}

// ─── Stores ──────────────────────────────────────────────────────────────────

export async function storeStatusAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({
        storeId: z.string(),
        action: z.enum(["pause", "resume", "suspend", "unsuspend"]),
        reason: z.string().trim().max(200).optional(),
      }),
      form,
    );
    await adminStoreStatus(d.storeId, d.action, a.id, d.reason);
    revalidatePath("/admin", "layout");
    return { status: "ok", message: "Done." };
  });
}

export async function storeUpdateAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({
        storeId: z.string(),
        price: cents("Enter the price per lead, like 1.50."),
        cap: z.string().optional(),
        notes: z.string().max(2000).optional(),
      }),
      form,
    );
    let capCents: number | null = null;
    if (d.cap?.trim()) {
      capCents = parseUsd(d.cap);
      if (capCents === null || capCents <= 0)
        throw new AppError("INVALID_INPUT", undefined, {
          fields: { cap: "Enter an amount, or leave empty for no limit." },
        });
    }
    await adminUpdateStore(
      d.storeId,
      {
        leadPriceCents: d.price,
        monthlyCapCents: capCents,
        internalNotes: d.notes?.trim() || null,
      },
      a.id,
    );
    revalidatePath(`/admin/stores/${d.storeId}`);
    return { status: "ok", message: "Saved." };
  });
}

// ─── Members ─────────────────────────────────────────────────────────────────

export async function blockAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const blocked = form.get("blocked") === "1";
    await setBlocked(String(form.get("userId")), blocked, a.id);
    revalidatePath("/admin/members");
    return { status: "ok", message: blocked ? "Blocked." : "Unblocked." };
  });
}

export async function deleteMemberAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    if (form.get("confirm") !== "DELETE")
      throw new AppError("INVALID_INPUT", "Type DELETE to confirm.", {
        fields: { confirm: "Type DELETE to confirm." },
      });
    await deleteMemberUser(String(form.get("userId")), a.id);
    revalidatePath("/admin/members");
    redirect("/admin/members?deleted=1");
  });
}

// ─── Agent-made stores ───────────────────────────────────────────────────────

/** Publish a store an agent made from its DM (lib/agents/stores.ts). */
export async function publishAgentStoreAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const storeId = String(form.get("storeId") ?? "");
    await publishAgentStore(storeId, a.id, {
      numberConfirmed: form.get("numberConfirmed") === "on",
      foundingCredit: form.get("foundingCredit") === "on",
    });
    revalidatePath(`/admin/stores/${storeId}`);
    return { status: "ok", message: "Published. The store is live." };
  });
}

// ─── Settings ────────────────────────────────────────────────────────────────

export async function settingsAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const n = (k: string) => Number(String(form.get(k) ?? "").trim());
    const money = (k: string) => parseUsd(String(form.get(k) ?? "")) ?? NaN;
    const packs = [0, 1, 2]
      .map((i) => ({ payCents: money(`packPay${i}`), creditCents: money(`packCredit${i}`) }))
      .filter((p) => !Number.isNaN(p.payCents) || !Number.isNaN(p.creditCents));
    const pct = (k: string) => Math.round(Number(String(form.get(k) ?? "").replace("%", "")) * 100);
    const values = {
      topupPacks: packs,
      foundingCreditLeads: n("foundingCreditLeads"),
      christmasWindow: {
        firstDay: String(form.get("christmasFirstDay") ?? ""),
        lastDay: String(form.get("christmasLastDay") ?? ""),
      },
      partnerShareBps: pct("partnerShare"),
      partnerMonths: n("partnerMonths"),
      introducerShareBps: pct("introducerShare"),
      introducerMonths: n("introducerMonths"),
      payoutMinimumCents: money("payoutMinimum"),
      payoutHoldDays: n("payoutHoldDays"),
      pendingDays: n("pendingDays"),
      creditExpiryMonths: n("creditExpiryMonths"),
      maxLivePerksPerStore: n("maxLivePerksPerStore"),
      storeQualifications: String(form.get("storeQualifications") ?? "")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
      paymentDetails: {
        WHISH: String(form.get("payWHISH") ?? ""),
        OMT: String(form.get("payOMT") ?? ""),
        BANK: String(form.get("payBANK") ?? ""),
        CASH: String(form.get("payCASH") ?? ""),
      },
    } satisfies Partial<Record<keyof typeof settingSchemas, unknown>>;
    if (packs.some((p) => !(p.creditCents >= p.payCents)))
      throw new AppError(
        "INVALID_INPUT",
        "Each pack's credit must be at least what the store pays.",
      );
    const changed = await saveSettings(values, a.id);
    revalidatePath("/admin/settings");
    return {
      status: "ok",
      message: changed ? `Saved ${changed} change${changed === 1 ? "" : "s"}.` : "Nothing changed.",
    };
  });
}

export async function categoryAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({
        id: z.string().optional(),
        name: z.string().trim().min(1, "Add a name.").max(60),
        price: cents("Enter the price per lead, like 1.50."),
        apply: z.string().optional(),
      }),
      form,
    );
    await saveCategory(
      {
        id: d.id || undefined,
        name: d.name,
        leadPriceCents: d.price,
        applyToStores: d.apply === "on",
      },
      a.id,
    );
    revalidatePath("/admin/settings");
    return { status: "ok", message: "Saved." };
  });
}

// ─── Viewers (read-only admin role) ──────────────────────────────────────────

export async function viewerAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const a = await admin();
    const d = parseForm(
      z.object({
        op: z.enum(["add", "bot", "reset", "remove"]),
        phone: z.string().optional(),
        login: z.string().optional(),
        name: z.string().trim().max(80).optional(),
        userId: z.string().optional(),
      }),
      form,
    );
    let message = "Viewer removed.";
    if (d.op === "add") {
      if (!d.phone)
        throw new AppError("INVALID_INPUT", undefined, { fields: { phone: "Enter a number." } });
      await addViewer(d.phone, d.name || null, a.id);
      message = "Viewer added.";
    } else if (d.op === "bot") {
      const r = await createBotViewer(d.login ?? "", d.name || null, a.id);
      message = `Bot viewer "${r.login}" made. Password, shown only now: ${r.password}`;
    } else if (d.op === "reset" && d.userId) {
      const r = await resetViewerPassword(d.userId, a.id);
      message = `New password for "${r.login}", shown only now: ${r.password}`;
    } else if (d.userId) await removeViewer(d.userId, a.id);
    revalidatePath("/admin/settings");
    return { status: "ok", message };
  });
}
