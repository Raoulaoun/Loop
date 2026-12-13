import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError, ERROR_MESSAGES } from "@/lib/errors";
import { normalizePhone } from "@/lib/phone";
import { transaction } from "@/lib/tx";

// Viewers: the read-only admin role (lib/auth/guards.ts). They sign in like everyone else, with
// a WhatsApp code to their number, and see the overview and store pages without any forms.

export async function listViewers() {
  return db.user.findMany({
    where: { roles: { has: "VIEWER" }, deletedAt: null },
    select: { id: true, phone: true, name: true, verifiedAt: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
}

/** Give a number the VIEWER role (creating the user if they haven't signed in yet). */
export async function addViewer(rawPhone: string, name: string | null, adminId: string) {
  const phone = normalizePhone(rawPhone);
  if (!phone)
    throw new AppError("PHONE_INVALID", undefined, {
      fields: { phone: ERROR_MESSAGES.PHONE_INVALID },
    });
  return transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { phone } });
    if (existing?.deletedAt) throw new AppError("FORBIDDEN", "This number's account was deleted.");
    if (existing?.roles.includes("VIEWER")) return existing;
    const user = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: { roles: { push: "VIEWER" }, name: existing.name ?? name },
        })
      : await tx.user.create({ data: { phone, name, roles: ["VIEWER"] } });
    await audit(tx, adminId, "user.grant_viewer", `user:${user.id}`);
    return user;
  });
}

export async function removeViewer(userId: string, adminId: string) {
  await transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.roles.includes("VIEWER")) return;
    await tx.user.update({
      where: { id: userId },
      data: { roles: user.roles.filter((r) => r !== "VIEWER") },
    });
    await tx.session.deleteMany({ where: { userId } });
    await audit(tx, adminId, "user.revoke_viewer", `user:${userId}`);
  });
}
