import { describe, expect, it } from "vitest";
import { claimPerk } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import { DEMO_MEMBER_PHONE, DEMO_OWNER_PHONE, ensureDemo, removeDemo } from "@/lib/demo";
import { getStoreMoney } from "@/lib/ledger";
import { getPublicStore, listVisiblePerks } from "@/lib/perks/queries";
import { credit, makeAdmin, makeMember, makePerk, makeStore } from "../helpers";

describe("demo mode", () => {
  it("builds a demo store with real activity, once", async () => {
    const ids = await ensureDemo();
    const again = await ensureDemo();
    expect(again).toEqual(ids);
    const store = await db.store.findFirstOrThrow({ where: { demo: true } });
    expect(await db.store.count({ where: { demo: true } })).toBe(1);
    const money = await getStoreMoney(db, store.id);
    // $55 credit from the top-up, minus the opted-in leads charged at the lead price.
    const leads = await db.lead.count({ where: { storeId: store.id } });
    expect(leads).toBe(6); // 5 shoppers opted in, plus the demo member once (one lead per member)
    expect(money.available).toBe(5_500 - leads * store.leadPriceCents);
    expect(await db.claim.count({ where: { storeId: store.id, status: "USED" } })).toBe(5);
    const me = await db.user.findUniqueOrThrow({
      where: { phone: DEMO_MEMBER_PHONE },
      include: { member: { include: { claims: true } } },
    });
    expect(me.demo).toBe(true);
    expect(me.member?.claims.map((c) => c.status).sort()).toEqual(["ISSUED", "USED"]);
    const owner = await db.user.findUniqueOrThrow({ where: { phone: DEMO_OWNER_PHONE } });
    expect(owner.roles).toEqual(["STORE_OWNER"]);
  });

  it("is walled off: real members never see or claim demo perks, demo members never charge real stores", async () => {
    await ensureDemo();
    const { store: real } = await makeStore();
    await credit(real.id, "TOPUP", 5_000);
    const realPerk = await makePerk(real.id);
    const demoStore = await db.store.findFirstOrThrow({ where: { demo: true } });
    const demoPerk = await db.perk.findFirstOrThrow({ where: { storeId: demoStore.id } });

    expect((await listVisiblePerks()).map((p) => p.storeId)).toEqual([real.id]);
    expect(new Set((await listVisiblePerks({ demo: true })).map((p) => p.storeId))).toEqual(
      new Set([demoStore.id]),
    );
    expect(await getPublicStore(demoStore.slug)).toBeNull();
    expect(await getPublicStore(real.slug, true)).toBeNull();

    const member = await makeMember();
    await expect(claimPerk(member.id, demoPerk.id, true)).rejects.toMatchObject({
      code: "PERK_NOT_AVAILABLE",
    });
    const demoMember = await db.member.findFirstOrThrow({
      where: { user: { phone: DEMO_MEMBER_PHONE } },
    });
    await expect(claimPerk(demoMember.id, realPerk.id, true)).rejects.toMatchObject({
      code: "PERK_NOT_AVAILABLE",
    });
    expect(await db.lead.count({ where: { storeId: real.id } })).toBe(0);
  });

  it("removes every demo row and leaves real data alone", async () => {
    await ensureDemo();
    const { store: real } = await makeStore();
    const member = await makeMember();
    const admin = await makeAdmin();
    const r = await removeDemo(admin.id);
    expect(r.stores).toBe(1);
    expect(await db.user.count({ where: { demo: true } })).toBe(0);
    expect(await db.store.count({ where: { demo: true } })).toBe(0);
    expect(await db.store.findUnique({ where: { id: real.id } })).not.toBeNull();
    expect(await db.member.findUnique({ where: { id: member.id } })).not.toBeNull();
    expect(await db.auditLog.count({ where: { action: "demo.removed" } })).toBe(1);
    // And it can be built again afterwards.
    await ensureDemo();
    expect(await db.store.count({ where: { demo: true } })).toBe(1);
  });

  it("adds a few free Christmas leads to the demo store", async () => {
    const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
    await db.setting.update({
      where: { key: "christmasWindow" },
      data: { value: { firstDay: day(-20), lastDay: day(5) } },
    });
    await ensureDemo();
    const store = await db.store.findFirstOrThrow({ where: { demo: true } });
    const free = await db.ledgerEntry.count({
      where: { storeId: store.id, type: "LEAD_CHARGE", note: "Free during Christmas" },
    });
    expect(free).toBeGreaterThanOrEqual(3);
    await ensureDemo(); // added once
    expect(
      await db.ledgerEntry.count({
        where: { storeId: store.id, type: "LEAD_CHARGE", note: "Free during Christmas" },
      }),
    ).toBe(free);
  });
});
