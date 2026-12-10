import { describe, expect, it } from "vitest";
import { claimPerk } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import { getStoreMoney } from "@/lib/ledger";
import { joinLoop } from "@/lib/members/join";
import { linkSignups } from "@/lib/stores/link";
import { credit, makePartner, makePerk, makeStore, phone } from "../helpers";

async function newUser() {
  return db.user.create({ data: { phone: phone(), verifiedAt: new Date() } });
}

describe("shop share links (/join?shop=<slug>)", () => {
  it("records the store on the member and the pre-ticked consent", async () => {
    const { store } = await makeStore({ name: "Lina's Closet" });
    const u = await newUser();
    const m = await joinLoop({
      userId: u.id,
      name: "Rana K",
      alerts: false,
      consent: true,
      shopSlug: store.slug,
      shopContact: true,
    });
    expect(m).toMatchObject({ storeId: store.id, sourceType: "STORE_INVITE" });
    const c = await db.consent.findFirstOrThrow({
      where: { memberId: m.id, scope: "STORE_CONTACT", storeId: store.id },
    });
    expect(c.wording).toContain(
      "Joining from Lina's Closet's link also lets Lina's Closet contact you",
    );
    const s = await linkSignups(store.id);
    expect(s.total).toBe(1);
    expect(s.clients.map((x) => x.id)).toEqual([m.id]);
  });

  it("unticked: the store gets the count but not the contact; other sign-ups are unticked", async () => {
    const { store } = await makeStore();
    const m = await joinLoop({
      userId: (await newUser()).id,
      name: "Sam",
      alerts: false,
      consent: true,
      shopSlug: store.slug,
      shopContact: false,
    });
    const plain = await joinLoop({
      userId: (await newUser()).id,
      name: "Ali",
      alerts: false,
      consent: true,
    });
    expect(plain.storeId).toBeNull();
    expect(await db.consent.count({ where: { scope: "STORE_CONTACT" } })).toBe(0);
    const s = await linkSignups(store.id);
    expect([s.total, s.clients.length]).toEqual([1, 0]);
    expect(m.storeId).toBe(store.id);
  });

  it("a partner's code keeps the source; the store is still recorded", async () => {
    const { store } = await makeStore();
    const partner = await makePartner();
    const m = await joinLoop({
      userId: (await newUser()).id,
      name: "Joe",
      alerts: false,
      consent: true,
      linkCode: partner.code,
      shopSlug: store.slug,
      shopContact: true,
    });
    expect(m).toMatchObject({ sourceType: "PARTNER", partnerId: partner.id, storeId: store.id });
  });

  it("their leads at that store are free, even with no credit; at another store they are paid", async () => {
    const { store: own } = await makeStore({ price: 150 });
    const { store: other } = await makeStore({ price: 200 });
    await credit(other.id, "TOPUP", 1_000);
    const ownPerk = await makePerk(own.id);
    const otherPerk = await makePerk(other.id);
    await credit(own.id, "TOPUP", 150); // perks show only while a store can pay (outside Christmas)
    const m = await joinLoop({
      userId: (await newUser()).id,
      name: "Nour",
      alerts: false,
      consent: true,
      shopSlug: own.slug,
      shopContact: true,
    });
    const a = await claimPerk(m.id, ownPerk.id, true);
    if (!a.charge?.charged) throw new Error("expected a lead");
    const line = await db.ledgerEntry.findUniqueOrThrow({
      where: { leadId_type: { leadId: a.charge.leadId, type: "LEAD_CHARGE" } },
    });
    expect(line).toMatchObject({ amountCents: 0, status: "FINAL" });
    expect(line.note).toContain("Your client");
    expect((await getStoreMoney(db, own.id)).available).toBe(150);

    const b = await claimPerk(m.id, otherPerk.id, true);
    if (!b.charge?.charged) throw new Error("expected a lead");
    expect(b.charge.cashCents).toBe(200);
    expect((await getStoreMoney(db, other.id)).available).toBe(800);
    // No commission of any kind for the store that brought them.
    expect(await db.ledgerEntry.count({ where: { storeId: own.id } })).toBe(2);
  });

  it("ignores a link to a store that isn't live", async () => {
    const { store } = await makeStore({ status: "SETTING_UP" });
    const m = await joinLoop({
      userId: (await newUser()).id,
      name: "Lea",
      alerts: false,
      consent: true,
      shopSlug: store.slug,
      shopContact: true,
    });
    expect(m).toMatchObject({ storeId: null, sourceType: "NONE" });
    expect(await db.consent.count({ where: { scope: "STORE_CONTACT" } })).toBe(0);
  });
});
