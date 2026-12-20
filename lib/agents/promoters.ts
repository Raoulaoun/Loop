import { z } from "zod";
import { audit } from "@/lib/audit";
import { CODE_ALPHABET, freshCode, isValidPartnerCode, normalizePartnerCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getSetting } from "@/lib/settings";
import { transaction, type Tx } from "@/lib/tx";
import { randomInt } from "node:crypto";
import type { AgentKey } from "./auth";

// Promoter (creator) codes made by agents (/api/agent/promoters). A promoter is a Partner of type
// CREATOR, the same record /earn applications become once approved, so everything that already
// works for partner codes applies: the /r/<code> link (clicks counted, code kept 30 days in the
// loop_ref cookie, then ?ref=<code>), attribution at sign-up (Member.partnerId and sourceCode,
// rule 11), earnings and payouts in Admin → Partners. Pausing a promoter there stops new sign-ups
// being credited to the code (resolveAttribution only credits APPROVED partners).

const app = () => (process.env.APP_URL ?? "").replace(/\/$/, "");
export const promoterLink = (code: string) => `${app()}/r/${code}`;
export const promoterJoinLink = (code: string) => `${app()}/join?ref=${code}`;

export const agentPromoterSchema = z
  .object({
    instagram: z.string().trim().min(1, "Add the promoter's Instagram handle.").max(100),
    display_name: z.string().trim().min(1, "Add the name people know them by.").max(80),
    code: z.string().trim().max(20).optional(),
  })
  .strict();
export type AgentPromoterInput = z.infer<typeof agentPromoterSchema>;

/** "@Rawan.ABK", "instagram.com/rawan.abk/" → "rawan.abk"; null when not a handle. */
export function instagramHandle(raw: string): string | null {
  const h = raw
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/, "")
    .toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(h) ? h : null;
}

/** A short code from the handle plus 3 random characters, e.g. RAWAN7KQ. */
export function newPromoterCode(handle: string): string {
  const base = handle
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 6);
  let tail = "";
  for (let i = 0; i < 3; i++) tail += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  return `${base.length >= 2 ? base : "LOOP"}${tail}`;
}

async function codeTaken(tx: Tx, code: string) {
  return (
    !!(await tx.partner.findUnique({ where: { code } })) ||
    !!(await tx.member.findUnique({ where: { inviteCode: code } }))
  );
}

export type PromoterResult = {
  created: boolean;
  partnerId: string;
  code: string;
  status: "active" | "paused";
  displayName: string;
  instagram: string;
};

/** Make a promoter code, or return the one this Instagram handle already has. */
export async function agentCreatePromoter(
  input: AgentPromoterInput,
  agent: AgentKey,
  now = new Date(),
): Promise<PromoterResult> {
  const handle = instagramHandle(input.instagram);
  if (!handle)
    throw new AppError("INVALID_INPUT", "Check the fields.", {
      fields: { instagram: "Send an Instagram handle like @name or instagram.com/name." },
    });
  const requested = input.code ? normalizePartnerCode(input.code) : null;
  if (requested !== null && !isValidPartnerCode(requested))
    throw new AppError("PARTNER_CODE_INVALID");

  return transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agent-promoter-create'))`;
    const existing =
      (await tx.partner.findUnique({ where: { instagram: handle } })) ??
      (await tx.partner.findFirst({
        where: {
          type: "CREATOR",
          OR: [
            { link: { contains: `instagram.com/${handle}`, mode: "insensitive" } },
            { link: { equals: `@${handle}`, mode: "insensitive" } },
          ],
        },
      }));
    if (existing) {
      if (!existing.code || existing.status === "DECLINED" || existing.status === "APPLIED")
        throw new AppError("PROMOTER_APPLIED", undefined, { partnerId: existing.id });
      return {
        created: false,
        partnerId: existing.id,
        code: existing.code,
        status: existing.status === "PAUSED" ? "paused" : "active",
        displayName: existing.displayName,
        instagram: existing.instagram ?? handle,
      };
    }
    let code: string;
    if (requested) {
      if (await codeTaken(tx, requested)) throw new AppError("PARTNER_CODE_TAKEN");
      code = requested;
    } else
      code = await freshCode(
        () => newPromoterCode(handle),
        (c) => codeTaken(tx, c),
      );
    const partner = await tx.partner.create({
      data: {
        type: "CREATOR",
        displayName: input.display_name.replace(/\s+/g, " "),
        instagram: handle,
        link: `https://instagram.com/${handle}`,
        code,
        status: "APPROVED",
        shareBps: await getSetting(tx, "partnerShareBps"),
        months: await getSetting(tx, "partnerMonths"),
        createdBy: `agent:${agent.name}`,
        createdAt: now,
      },
    });
    await audit(tx, null, "agent.promoter.create", `partner:${partner.id}`, {
      agent: agent.name,
      apiKeyId: agent.id,
      code,
      instagram: handle,
    });
    return {
      created: true,
      partnerId: partner.id,
      code,
      status: "active",
      displayName: partner.displayName,
      instagram: handle,
    };
  });
}

/** Promoters made by agents or with an Instagram handle, with sign-up counts (no member data). */
export async function agentListPromoters() {
  const rows = await db.partner.findMany({
    where: { type: "CREATOR", code: { not: null }, status: { in: ["APPROVED", "PAUSED"] } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const counts = await promoterCounts(rows.map((r) => r.id));
  return rows.map((r) => promoterJson(r, counts.get(r.id)));
}

export async function promoterCounts(ids: string[]) {
  const [joined, claimed] = await Promise.all([
    db.member.groupBy({ by: ["partnerId"], where: { partnerId: { in: ids } }, _count: true }),
    db.member.groupBy({
      by: ["partnerId"],
      where: { partnerId: { in: ids }, activatedAt: { not: null } },
      _count: true,
    }),
  ]);
  const out = new Map<string, { joined: number; claimed: number }>();
  for (const id of ids) out.set(id, { joined: 0, claimed: 0 });
  for (const r of joined) if (r.partnerId) out.get(r.partnerId)!.joined = r._count;
  for (const r of claimed) if (r.partnerId) out.get(r.partnerId)!.claimed = r._count;
  return out;
}

export function promoterJson(
  p: {
    id: string;
    code: string | null;
    displayName: string;
    instagram: string | null;
    status: string;
    createdBy: string | null;
    createdAt: Date;
  },
  counts = { joined: 0, claimed: 0 },
) {
  return {
    id: p.id,
    code: p.code,
    display_name: p.displayName,
    instagram: p.instagram,
    status: p.status === "PAUSED" ? "paused" : "active",
    link: p.code ? promoterLink(p.code) : null,
    join_link: p.code ? promoterJoinLink(p.code) : null,
    created_by: p.createdBy ?? "applied on /earn",
    created_at: p.createdAt.toISOString(),
    members_joined: counts.joined,
    members_claimed: counts.claimed,
  };
}
