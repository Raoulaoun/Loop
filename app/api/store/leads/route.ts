import { storeForAction } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { isFreeLead } from "@/lib/christmas";
import { perkTitle } from "@/lib/perks/format";
import { storeLeads } from "@/lib/stores/leads";

const cell = (v: string) => {
  // Quote, and stop spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** CSV of the current store's opted-in leads. Owners only. */
export async function GET() {
  const ctx = await storeForAction({ ownerOnly: true });
  if (!ctx) return Response.json({ code: "FORBIDDEN" }, { status: 403 });
  const store = await db.store.findUniqueOrThrow({
    where: { id: ctx.storeId },
    select: { slug: true },
  });
  const leads = await storeLeads(ctx.storeId);
  const rows = [
    ["Name", "WhatsApp", "Perk", "Date", "charge_type"],
    ...leads.map((l) => [
      l.member.user.name ?? "",
      l.member.user.phone,
      perkTitle(l.claim.perk),
      l.createdAt.toISOString().slice(0, 10),
      isFreeLead(l) ? "free_christmas" : "paid",
    ]),
  ];
  await db.auditLog.create({
    data: {
      actorId: ctx.user.id,
      action: "leads.export",
      target: `store:${ctx.storeId}`,
      data: { rows: leads.length },
    },
  });
  return new Response(rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="loop-leads-${store.slug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
