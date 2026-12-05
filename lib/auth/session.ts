import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "@/lib/db";
import { hmac, safeEqual } from "./secret";

export const SESSION_COOKIE = "loop_session";
export const SESSION_DAYS = 30;

function sign(id: string) {
  return `${id}.${hmac(`session:${id}`)}`;
}

function unsign(value: string | undefined): string | null {
  if (!value) return null;
  const i = value.lastIndexOf(".");
  if (i <= 0) return null;
  const id = value.slice(0, i);
  return safeEqual(value, sign(id)) ? id : null;
}

/** Start a new session for `userId` and set the cookie. Ends the previous session on this browser. */
export async function startSession(userId: string): Promise<void> {
  const jar = await cookies();
  const old = unsign(jar.get(SESSION_COOKIE)?.value);
  if (old) await db.session.deleteMany({ where: { id: old } });

  const id = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.session.create({ data: { id, userId, expiresAt } });
  jar.set(SESSION_COOKIE, sign(id), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const id = unsign(jar.get(SESSION_COOKIE)?.value);
  if (id) await db.session.deleteMany({ where: { id } });
  jar.delete(SESSION_COOKIE);
}

/** The signed-in user for this request, or null. Cached per request. */
export const getCurrentUser = cache(async () => {
  const jar = await cookies();
  const id = unsign(jar.get(SESSION_COOKIE)?.value);
  if (!id) return null;
  const session = await db.session.findUnique({
    where: { id },
    include: {
      user: {
        include: {
          member: true,
          partner: true,
          stores: {
            include: {
              store: {
                select: { id: true, name: true, slug: true, status: true, pauseReason: true },
              },
            },
          },
        },
      },
    },
  });
  if (!session || session.expiresAt <= new Date()) return null;
  const { user } = session;
  if (user.blockedAt || user.deletedAt) return null;
  return user;
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
