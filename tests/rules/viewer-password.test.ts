import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => import("../fake-headers"));

import { viewerAction } from "@/app/actions/admin";
import { viewerSignInAction } from "@/app/actions/auth";
import { IDLE } from "@/lib/actions";
import {
  bootstrapBotViewer,
  createBotViewer,
  removeViewer,
  resetViewerPassword,
} from "@/lib/admin/viewers";
import {
  hashPassword,
  MAX_FAILS_PER_LOGIN,
  passwordSignIn,
  verifyPassword,
} from "@/lib/auth/password";
import { getCurrentUser, startSession } from "@/lib/auth/session";
import { requestCode } from "@/lib/auth/verification";
import { db } from "@/lib/db";
import { ERROR_MESSAGES } from "@/lib/errors";
import { runJob } from "@/lib/jobs";
import { resetFakeRequest } from "../fake-headers";
import { makeAdmin } from "../helpers";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

async function redirected(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const digest = (e as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw e;
  }
  throw new Error("expected a redirect");
}

beforeEach(() => resetFakeRequest());

describe("viewer passwords", () => {
  it("only a hash is stored; the right password verifies, a wrong one doesn't", async () => {
    const admin = await makeAdmin();
    const { user, password } = await createBotViewer("Stats-Bot", "Stats bot", admin.id);
    expect(password).toHaveLength(32);
    const saved = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(saved.login).toBe("stats-bot");
    expect(saved.roles).toEqual(["VIEWER"]);
    expect(saved.passwordHash).not.toContain(password);
    expect(saved.passwordHash).toMatch(/^scrypt\$/);
    expect(await verifyPassword(password, saved.passwordHash!)).toBe(true);
    expect(await verifyPassword(`${password}x`, saved.passwordHash!)).toBe(false);
    const logs = JSON.stringify(await db.auditLog.findMany());
    expect(logs).toContain("user.create_bot_viewer");
    expect(logs).not.toContain(password);
    // No WhatsApp number: the placeholder can't get a code.
    await expect(requestCode(saved.phone, null)).rejects.toThrow();
  });

  it("signs in at /signin/viewer and lands on the admin overview as a viewer", async () => {
    const admin = await makeAdmin();
    const { password } = await createBotViewer("stats-bot", null, admin.id);
    expect(await redirected(viewerSignInAction(IDLE, form({ login: "stats-bot", password })))).toBe(
      "/admin",
    );
    const me = await getCurrentUser();
    expect([me?.login, me?.roles]).toEqual(["stats-bot", ["VIEWER"]]);
  });

  it("wrong password and unknown username get the same answer", async () => {
    const admin = await makeAdmin();
    await createBotViewer("stats-bot", null, admin.id);
    for (const [login, pw] of [
      ["stats-bot", "wrong-password-123456"],
      ["nobody", "wrong-password-123456"],
    ]) {
      const r = await viewerSignInAction(IDLE, form({ login, password: pw }));
      expect([r.status, r.message]).toEqual(["error", ERROR_MESSAGES.LOGIN_WRONG]);
    }
    expect(await getCurrentUser()).toBeNull();
  });

  it("10 wrong tries in an hour lock the username, even for the right password", async () => {
    const admin = await makeAdmin();
    const { password } = await createBotViewer("stats-bot", null, admin.id);
    for (let i = 0; i < MAX_FAILS_PER_LOGIN; i++)
      await expect(passwordSignIn("stats-bot", "nope", "1.2.3.4")).rejects.toThrow(
        ERROR_MESSAGES.LOGIN_WRONG,
      );
    await expect(passwordSignIn("stats-bot", password, "5.6.7.8")).rejects.toThrow(
      ERROR_MESSAGES.LOGIN_LOCKED,
    );
    // An hour later it works again.
    const later = new Date(Date.now() + 61 * 60_000);
    expect((await passwordSignIn("stats-bot", password, "5.6.7.8", later)).login).toBe("stats-bot");
  });

  it("a password never opens anything but a viewer-only account", async () => {
    const admin = await makeAdmin();
    const { user, password } = await createBotViewer("stats-bot", null, admin.id);
    // Someone gives the bot account the admin role: its password stops working.
    await db.user.update({ where: { id: user.id }, data: { roles: ["VIEWER", "ADMIN"] } });
    await expect(passwordSignIn("stats-bot", password, null)).rejects.toThrow(
      ERROR_MESSAGES.LOGIN_WRONG,
    );
    // A password hash planted on an admin does nothing either.
    await db.user.update({
      where: { id: admin.id },
      data: { login: "raoul", passwordHash: await hashPassword("admin-password-123") },
    });
    await expect(passwordSignIn("raoul", "admin-password-123", null)).rejects.toThrow(
      ERROR_MESSAGES.LOGIN_WRONG,
    );
  });

  it("a new password replaces the old one and signs the bot out; removing ends it", async () => {
    const admin = await makeAdmin();
    const { user, password } = await createBotViewer("stats-bot", null, admin.id);
    await startSession(user.id);
    const fresh = await resetViewerPassword(user.id, admin.id);
    expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
    await expect(passwordSignIn("stats-bot", password, null)).rejects.toThrow();
    expect((await passwordSignIn("stats-bot", fresh.password, null)).id).toBe(user.id);
    await removeViewer(user.id, admin.id);
    await expect(passwordSignIn("stats-bot", fresh.password, null)).rejects.toThrow();
    expect(
      await db.auditLog.count({
        where: {
          actorId: admin.id,
          action: { in: ["user.reset_viewer_password", "user.revoke_viewer"] },
        },
      }),
    ).toBe(2);
  });

  it("only an admin can make bot viewers or reset passwords", async () => {
    const admin = await makeAdmin();
    const { user, password } = await createBotViewer("stats-bot", null, admin.id);
    await redirected(viewerSignInAction(IDLE, form({ login: "stats-bot", password })));
    for (const f of <Record<string, string>[]>[
      { op: "bot", login: "evil-bot" },
      { op: "reset", userId: user.id },
    ]) {
      const r = await viewerAction(IDLE, form(f));
      expect([r.status, r.message]).toEqual(["error", ERROR_MESSAGES.FORBIDDEN]);
    }
    expect(await db.user.count({ where: { login: "evil-bot" } })).toBe(0);
    expect(
      await verifyPassword(
        password,
        (await db.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash!,
      ),
    ).toBe(true);
  });

  it("the deploy-time setup creates the bot once and never overwrites it", async () => {
    const first = await bootstrapBotViewer(
      "stats-bot",
      await hashPassword("first-password-1234"),
      "Stats bot",
    );
    expect(first.created).toBe(true);
    const again = await bootstrapBotViewer(
      "stats-bot",
      await hashPassword("second-password-123"),
      "x",
    );
    expect(again.created).toBe(false);
    expect((await passwordSignIn("stats-bot", "first-password-1234", null)).id).toBe(first.id);
    await expect(bootstrapBotViewer("x-bot", "plain-text", "x")).rejects.toThrow();
  });

  it("cleanup drops password tries older than a week", async () => {
    const old = new Date(Date.now() - 8 * 86_400_000);
    await db.passwordAttempt.createMany({
      data: [
        { login: "a", ok: false, createdAt: old },
        { login: "a", ok: false },
      ],
    });
    expect((await runJob("cleanup")).passwordTries).toBe(1);
  });
});
