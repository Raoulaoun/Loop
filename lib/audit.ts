import type { Prisma } from "@/lib/generated/prisma/client";
import type { Tx } from "@/lib/tx";

/** Record an admin (or system) write. Every admin action calls this inside its transaction. */
export async function audit(
  tx: Tx,
  actorId: string | null,
  action: string,
  target: string,
  data?: Prisma.InputJsonValue,
): Promise<void> {
  await tx.auditLog.create({ data: { actorId, action, target, data } });
}
