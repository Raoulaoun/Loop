import { db } from "@/lib/db";
import type { MessageStatus } from "@/lib/generated/prisma/client";
import type { DeliveryStatus } from "./provider";

const ORDER: Record<MessageStatus, number> = {
  QUEUED: 0,
  SENT: 1,
  DELIVERED: 2,
  READ: 3,
  FAILED: 1.5,
};

/**
 * Apply delivery statuses from the provider's webhook. Statuses can arrive out
 * of order or twice, so a message only moves forward (READ is never undone;
 * FAILED replaces QUEUED or SENT only).
 */
export async function applyStatuses(updates: { providerId: string; status: DeliveryStatus }[]) {
  let changed = 0;
  for (const u of updates) {
    const msg = await db.message.findUnique({ where: { providerId: u.providerId } });
    if (!msg) continue;
    if (ORDER[u.status] <= ORDER[msg.status]) continue;
    const r = await db.message.updateMany({
      where: { id: msg.id, status: msg.status },
      data: { status: u.status },
    });
    changed += r.count;
  }
  return changed;
}
