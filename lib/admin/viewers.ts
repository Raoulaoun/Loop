import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError, ERROR_MESSAGES } from "@/lib/errors";
import { generatePassword, hashPassword, normalizeLogin } from "@/lib/auth/password";
import { normalizePhone } from "@/lib/phone";
import { transaction } from "@/lib/tx";

// Viewers: the read-only admin role (lib/auth/guards.ts). They see the overview and store pages
// without any forms. Two kinds:
//  - a person: signs in with a WhatsApp code to their number, like everyone else;
//  - a bot viewer: a username and password (lib/auth/password.ts), no number. Its phone field
//    holds "login:<username>", which can't receive a code. The password is shown once when
//    made or reset and only its hash is kept.

export async function listViewers() {
  return db.user.findMany({
    where: { roles: { has: "VIEWER" }, deletedAt: null },
    select: {
      id: true,
      phone: true,
      name: true,
      login: true,
      verifiedAt: true,
      createdAt: true,
    },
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
      data: { roles: user.roles.filter((r) => r !== "VIEWER"), passwordHash: null },
    });
    await tx.session.deleteMany({ where: { userId } });
    await audit(tx, adminId, "user.revoke_viewer", `user:${userId}`);
  });
}

const loginPhone = (login: string) => `login:${login}`;

function checkLogin(raw: string): string {
  const login = normalizeLogin(raw);
  if (!login)
    throw new AppError("INVALID_INPUT", undefined, {
      fields: { login: "3 to 40 letters, digits, dots, dashes or underscores." },
    });
  return login;
}

/** A bot viewer with a username and a new random password. The password is returned once. */
export async function createBotViewer(rawLogin: string, name: string | null, adminId: string) {
  const login = checkLogin(rawLogin);
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  const user = await transaction(async (tx) => {
    if (await tx.user.findFirst({ where: { OR: [{ login }, { phone: loginPhone(login) }] } }))
      throw new AppError("LOGIN_TAKEN", undefined, {
        fields: { login: "That username is taken." },
      });
    const u = await tx.user.create({
      data: { phone: loginPhone(login), login, name, roles: ["VIEWER"], passwordHash },
    });
    await audit(tx, adminId, "user.create_bot_viewer", `user:${u.id}`, { login });
    return u;
  });
  return { user, login, password };
}

/** A new random password for a bot viewer; signs it out everywhere. Returned once. */
export async function resetViewerPassword(userId: string, adminId: string) {
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  const login = await transaction(async (tx) => {
    const u = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (!u.login || !u.roles.includes("VIEWER")) throw new AppError("FORBIDDEN");
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId } });
    await audit(tx, adminId, "user.reset_viewer_password", `user:${userId}`);
    return u.login;
  });
  return { login, password };
}

/**
 * First-time setup from the server (scripts/bot-viewer.ts, run before each deploy): when
 * BOT_VIEWER_LOGIN and BOT_VIEWER_PASSWORD_HASH are set and that username doesn't exist yet,
 * create it. Never changes an existing account: passwords are reset in Admin → Settings.
 */
export async function bootstrapBotViewer(rawLogin: string, passwordHash: string, name: string) {
  const login = checkLogin(rawLogin);
  if (!passwordHash.startsWith("scrypt$"))
    throw new Error("BOT_VIEWER_PASSWORD_HASH is not a scrypt hash");
  return transaction(async (tx) => {
    const existing = await tx.user.findFirst({
      where: { OR: [{ login }, { phone: loginPhone(login) }] },
    });
    if (existing) return { created: false, id: existing.id };
    const u = await tx.user.create({
      data: { phone: loginPhone(login), login, name, roles: ["VIEWER"], passwordHash },
    });
    await audit(tx, null, "user.create_bot_viewer", `user:${u.id}`, { login, via: "deploy" });
    return { created: true, id: u.id };
  });
}
