import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { transaction } from "@/lib/tx";

// Password sign-in, only for viewer-only accounts (the read-only admin role, lib/auth/guards.ts),
// e.g. the stats bot, which has no WhatsApp number. Everyone else signs in with a WhatsApp code.
//
// - The password is never stored: scrypt with a random salt ("scrypt$N$r$p$salt$hash").
// - An account can use it only while its roles are exactly [VIEWER]. Give it any other role and
//   the password stops working, so it can never open an admin, store or member account.
// - 10 failed tries an hour lock that username, 30 an hour lock that IP. A wrong username and a
//   wrong password get the same answer and take as long.

const PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LEN = 64;
const HOUR = 3_600_000;
export const MAX_FAILS_PER_LOGIN = 10;
export const MAX_FAILS_PER_IP = 30;

function scrypt(password: string, salt: Buffer, len: number, p = PARAMS): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password, salt, len, p, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

const LOGIN_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;
/** "Stats-Bot " → "stats-bot". 3–40 lowercase letters, digits, dot, dash or underscore. */
export function normalizeLogin(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  return LOGIN_RE.test(s) ? s : null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEY_LEN);
  return [
    "scrypt",
    PARAMS.N,
    PARAMS.r,
    PARAMS.p,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = await scrypt(password, Buffer.from(salt, "base64url"), want.length, {
    ...PARAMS,
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return got.length === want.length && timingSafeEqual(got, want);
}

/** A random 32-character password (letters, digits, - and _). */
export function generatePassword(): string {
  return randomBytes(24).toString("base64url");
}

/** Only viewer-only accounts may use a password. */
export const canUsePassword = (u: { roles: string[]; passwordHash: string | null }) =>
  !!u.passwordHash && u.roles.length === 1 && u.roles[0] === "VIEWER";

// Compared against when the username doesn't exist, so both cases take as long.
let dummyHash: Promise<string> | null = null;

/** Check a username and password. Returns the user to start a session for, or throws. */
export async function passwordSignIn(
  rawLogin: string,
  password: string,
  ip: string | null,
  now = new Date(),
) {
  const login = normalizeLogin(rawLogin) ?? rawLogin.trim().toLowerCase().slice(0, 60);
  const pw = password.slice(0, 200);
  const since = new Date(now.getTime() - HOUR);
  const [byLogin, byIp] = await Promise.all([
    db.passwordAttempt.count({ where: { login, ok: false, createdAt: { gt: since } } }),
    ip ? db.passwordAttempt.count({ where: { ip, ok: false, createdAt: { gt: since } } }) : 0,
  ]);
  if (byLogin >= MAX_FAILS_PER_LOGIN || byIp >= MAX_FAILS_PER_IP)
    throw new AppError("LOGIN_LOCKED");

  const user = await db.user.findUnique({ where: { login } });
  let ok = false;
  if (user?.passwordHash) {
    const match = await verifyPassword(pw, user.passwordHash);
    ok = match && canUsePassword(user) && !user.blockedAt && !user.deletedAt;
  } else {
    await verifyPassword(pw, await (dummyHash ??= hashPassword("not-a-password")));
  }

  await transaction(async (tx) => {
    await tx.passwordAttempt.create({ data: { login, ip, ok, createdAt: now } });
    if (ok && user && !user.verifiedAt)
      await tx.user.update({ where: { id: user.id }, data: { verifiedAt: now } });
  });
  if (!ok || !user) throw new AppError("LOGIN_WRONG");
  return user;
}
