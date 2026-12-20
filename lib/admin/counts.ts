import { db } from "@/lib/db";

/** Badges in the admin sidebar: things waiting for a decision. */
export async function adminQueues() {
  const [review, payments, flags, applications, agentDrafts] = await Promise.all([
    db.reviewItem.count({ where: { status: "WAITING" } }),
    db.topupRequest.count({ where: { status: "REPORTED" } }),
    db.dispute.count({ where: { status: "OPEN" } }),
    db.partner.count({ where: { status: "APPLIED" } }),
    // Stores agents made from DMs that aren't in the review queue yet (lib/agents/stores.ts).
    db.store.count({
      where: { demo: false, intake: { isNot: null }, status: { in: ["UNVERIFIED", "SETTING_UP"] } },
    }),
  ]);
  return { review, payments, flags, applications, agentDrafts };
}
