import { db } from "@/lib/db";

/** Badges in the admin sidebar: things waiting for a decision. */
export async function adminQueues() {
  const [review, payments, flags, applications] = await Promise.all([
    db.reviewItem.count({ where: { status: "WAITING" } }),
    db.topupRequest.count({ where: { status: "REPORTED" } }),
    db.dispute.count({ where: { status: "OPEN" } }),
    db.partner.count({ where: { status: "APPLIED" } }),
  ]);
  return { review, payments, flags, applications };
}
