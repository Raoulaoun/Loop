import { describe, expect, it, vi } from "vitest";
import { checkCode, requestCode } from "@/lib/auth/verification";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { devProvider } from "@/lib/whatsapp/dev";

describe("phone numbers", () => {
  it("normalises Lebanese numbers to E.164", () => {
    expect(normalizePhone("76157762")).toBe("+96176157762");
    expect(normalizePhone("71 234 567")).toBe("+96171234567");
    expect(normalizePhone("03 123 456")).toBe("+9613123456");
    expect(normalizePhone("+961 3 914 207")).toBe("+9613914207");
    expect(normalizePhone("0096171234567")).toBe("+96171234567");
    expect(normalizePhone("96171234567")).toBe("+96171234567");
    expect(normalizePhone("+33612345678")).toBe("+33612345678");
    expect(normalizePhone("+99996171482913")).toBe("+99996171482913");
    expect(normalizePhone("12")).toBeNull();
    expect(normalizePhone("71 23")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
  });
});

describe("sign-in codes", () => {
  it("signs in a new user, then a returning one", async () => {
    const { phone, devCode } = await requestCode("+99996171000001", "1.1.1.1");
    expect(devCode).toMatch(/^\d{6}$/);
    const user = await checkCode(phone, devCode!);
    expect(user).toMatchObject({ phone, roles: [] });
    expect(user.verifiedAt).not.toBeNull();
    expect(await db.message.count({ where: { template: "auth_code", toPhone: phone } })).toBe(1);

    const again = await requestCode(phone, "1.1.1.1");
    const same = await checkCode(phone, again.devCode!);
    expect(same.id).toBe(user.id);
    // A used code can't be used twice.
    await expect(checkCode(phone, again.devCode!)).rejects.toMatchObject({ code: "CODE_EXPIRED" });
  });

  it("rejects wrong codes and locks after 5 tries", async () => {
    const { phone, devCode } = await requestCode("+99996171000002", null);
    const wrong = devCode === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++)
      await expect(checkCode(phone, wrong)).rejects.toMatchObject({ code: "CODE_WRONG" });
    await expect(checkCode(phone, wrong)).rejects.toMatchObject({ code: "CODE_TOO_MANY_ATTEMPTS" });
    await expect(checkCode(phone, devCode!)).rejects.toMatchObject({
      code: "CODE_TOO_MANY_ATTEMPTS",
    });
  });

  it("expires codes after 10 minutes", async () => {
    const t0 = new Date();
    const { phone, devCode } = await requestCode("+99996171000003", null, t0);
    await expect(
      checkCode(phone, devCode!, new Date(t0.getTime() + 11 * 60_000)),
    ).rejects.toMatchObject({ code: "CODE_EXPIRED" });
  });

  it("limits codes to 3 per number and 10 per IP per hour", async () => {
    for (let i = 0; i < 3; i++) await requestCode("+99996171000004", null);
    await expect(requestCode("+99996171000004", null)).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
    for (let i = 0; i < 10; i++)
      await requestCode(`+999961710001${String(i).padStart(2, "0")}`, "9.9.9.9");
    await expect(requestCode("+99996171000200", "9.9.9.9")).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("a code WhatsApp couldn't send doesn't count towards the hourly limit", async () => {
    const phone = "+99970000009";
    const spy = vi.spyOn(devProvider, "sendTemplate").mockRejectedValue(new Error("402"));
    for (let i = 0; i < 3; i++)
      await expect(requestCode(phone, null)).rejects.toMatchObject({
        code: "WHATSAPP_UNAVAILABLE",
      });
    spy.mockRestore();
    expect(await db.phoneVerification.count({ where: { phone } })).toBe(0);
    await expect(requestCode(phone, null)).resolves.toMatchObject({ phone });
  });

  it("refuses blocked users", async () => {
    await db.user.create({
      data: { phone: "+99996171000005", roles: ["MEMBER"], blockedAt: new Date() },
    });
    await expect(requestCode("+99996171000005", null)).rejects.toMatchObject({
      code: "USER_BLOCKED",
    });
  });
});
