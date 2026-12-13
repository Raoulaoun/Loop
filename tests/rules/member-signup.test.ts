import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { deleteMemberUser } from "@/lib/members/privacy";
import { normalizeSrc, startMemberSignup, verifyMemberSignup } from "@/lib/members/signup";
import { makeAdmin } from "../helpers";

// Test numbers start with +999 (lib/whatsapp/test-numbers.ts).
const NUM = "+99996171000001";
const OTHER = "+99996171000002";

describe("member sign-up saved on tap (/join)", () => {
  it("saves name, number, src and time as unverified", async () => {
    const now = new Date("2026-12-10T10:00:00Z");
    const s = await startMemberSignup(
      { name: "  Rana   Khoury ", phone: NUM, src: "IG-Story_1", ip: "1.2.3.4" },
      now,
    );
    expect(s).toMatchObject({
      name: "Rana Khoury",
      phone: NUM,
      src: "ig-story_1",
      verifiedAt: null,
      userId: null,
    });
    expect(s.createdAt).toEqual(now);
  });

  it("ignores a src that isn't a plain tag", () => {
    expect(normalizeSrc("poster.dbayeh")).toBe("poster.dbayeh");
    expect(normalizeSrc("<script>")).toBeNull();
    expect(normalizeSrc("")).toBeNull();
    expect(normalizeSrc("x".repeat(100))).toBe("x".repeat(100));
    expect(normalizeSrc("x".repeat(101))).toBeNull();
  });

  it("rejects a missing name or a bad number", async () => {
    await expect(startMemberSignup({ name: " ", phone: NUM })).rejects.toMatchObject({
      code: "NAME_REQUIRED",
    });
    await expect(startMemberSignup({ name: "Rana", phone: "12" })).rejects.toMatchObject({
      code: "PHONE_INVALID",
    });
    expect(await db.memberSignup.count()).toBe(0);
  });

  it("a second tap with the same number updates the same row and keeps the first src", async () => {
    const a = await startMemberSignup({ name: "Rana", phone: NUM, src: "tiktok" });
    const b = await startMemberSignup({ name: "Rana K", phone: NUM });
    expect(b.id).toBe(a.id);
    expect(b).toMatchObject({ name: "Rana K", src: "tiktok" });
    expect(await db.memberSignup.count()).toBe(1);
  });

  it("Change number updates the waiting row", async () => {
    const a = await startMemberSignup({ name: "Rana", phone: NUM, src: "poster" });
    const b = await startMemberSignup({ name: "Rana", phone: OTHER, replaceId: a.id });
    expect(b).toMatchObject({ id: a.id, phone: OTHER, src: "poster" });
  });

  it("limits new sign-ups per IP and hour", async () => {
    for (let i = 0; i < 10; i++)
      await startMemberSignup({
        name: "X",
        phone: `+9999617100${String(i).padStart(4, "0")}`,
        ip: "9.9.9.9",
      });
    await expect(
      startMemberSignup({ name: "X", phone: "+99996171009999", ip: "9.9.9.9" }),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("is marked verified when that number's code is confirmed, and only then", async () => {
    const s = await startMemberSignup({ name: "Rana", phone: NUM });
    const someoneElse = await db.user.create({ data: { phone: OTHER, verifiedAt: new Date() } });
    await expect(verifyMemberSignup(s.id, someoneElse.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const owner = await db.user.create({ data: { phone: NUM, verifiedAt: new Date() } });
    const at = new Date("2026-12-10T10:05:00Z");
    const v = await verifyMemberSignup(s.id, owner.id, at);
    expect(v).toMatchObject({ verifiedAt: at, userId: owner.id });
    // Safe to repeat.
    const again = await verifyMemberSignup(s.id, owner.id);
    expect(again.verifiedAt).toEqual(at);
  });

  it("a verified row is never reused for a new tap", async () => {
    const s = await startMemberSignup({ name: "Rana", phone: NUM });
    const u = await db.user.create({ data: { phone: NUM, verifiedAt: new Date() } });
    await verifyMemberSignup(s.id, u.id);
    const fresh = await startMemberSignup({ name: "Rana", phone: NUM });
    expect(fresh.id).not.toBe(s.id);
  });

  it("is removed when the member is deleted on request", async () => {
    const s = await startMemberSignup({ name: "Rana", phone: NUM });
    const u = await db.user.create({ data: { phone: NUM, verifiedAt: new Date() } });
    await verifyMemberSignup(s.id, u.id);
    await startMemberSignup({ name: "Rana", phone: NUM }); // another tap, never verified
    const admin = await makeAdmin();
    await deleteMemberUser(u.id, admin.id);
    expect(await db.memberSignup.count()).toBe(0);
  });
});
