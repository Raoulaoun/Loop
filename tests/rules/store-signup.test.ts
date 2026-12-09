import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { decideReview } from "@/lib/review";
import { addPhoto, createPerk, updateProfile } from "@/lib/stores/content";
import { setSellType, setupSteps, submitStore } from "@/lib/stores/setup";
import { listSignups, startStoreSignup, verifyStoreSignup } from "@/lib/stores/signup";
import { makeAdmin, makePartner } from "../helpers";

const PHONE = "+99996171000111";

async function category() {
  return db.category.create({ data: { name: `Cat ${Math.random()}`, leadPriceCents: 175 } });
}
const verifiedUser = (phone: string) => db.user.create({ data: { phone, verifiedAt: new Date() } });

describe("store sign-up: saved first, verified by code", () => {
  it("saves the store as unverified right away, with no owner linked", async () => {
    const cat = await category();
    const s = await startStoreSignup({
      storeName: "  Lina's   Closet ",
      categoryId: cat.id,
      phone: PHONE,
      link: "@linascloset",
    });
    const store = await db.store.findUniqueOrThrow({
      where: { id: s.id },
      include: { users: true, profile: true },
    });
    expect(store).toMatchObject({
      name: "Lina's Closet",
      status: "UNVERIFIED",
      signupPhone: PHONE,
      sellType: null,
      leadPriceCents: 175,
      verifiedAt: null,
    });
    expect(store.termsAcceptedAt).toBeInstanceOf(Date);
    expect(store.users).toHaveLength(0);
    expect(store.profile).toMatchObject({ instagram: "linascloset", whatsapp: PHONE });
  });

  it("the same number signing up again, or Change number, updates the same record", async () => {
    const cat = await category();
    const a = await startStoreSignup({ storeName: "First", categoryId: cat.id, phone: PHONE });
    const b = await startStoreSignup({ storeName: "Second", categoryId: cat.id, phone: PHONE });
    expect(b.id).toBe(a.id);
    const c = await startStoreSignup({
      storeName: "Second",
      categoryId: cat.id,
      phone: "+99996171000222",
      replaceId: a.id,
    });
    expect(c).toMatchObject({ id: a.id, signupPhone: "+99996171000222", name: "Second" });
    expect(await db.store.count()).toBe(1);
  });

  it("rejects a bad number or a missing category before saving", async () => {
    const cat = await category();
    await expect(
      startStoreSignup({ storeName: "X", categoryId: cat.id, phone: "12" }),
    ).rejects.toMatchObject({ code: "PHONE_INVALID" });
    await expect(
      startStoreSignup({ storeName: "X", categoryId: "nope", phone: PHONE }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(await db.store.count()).toBe(0);
  });

  it("the code from that number makes the user the owner; anyone else is refused", async () => {
    const cat = await category();
    const s = await startStoreSignup({ storeName: "Shop", categoryId: cat.id, phone: PHONE });
    const stranger = await verifiedUser("+99996171000999");
    await expect(verifyStoreSignup(s.id, stranger.id)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const owner = await verifiedUser(PHONE);
    await verifyStoreSignup(s.id, owner.id);
    await verifyStoreSignup(s.id, owner.id); // repeat is harmless
    const store = await db.store.findUniqueOrThrow({
      where: { id: s.id },
      include: { users: true },
    });
    expect(store.status).toBe("SETTING_UP");
    expect(store.verifiedAt).toBeInstanceOf(Date);
    expect(store.users).toEqual([
      expect.objectContaining({ userId: owner.id, role: "STORE_OWNER" }),
    ]);
    const u = await db.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(u.roles).toContain("STORE_OWNER");
    expect(u.name).toBe("Shop");
  });

  it("links an approved store introducer from the code", async () => {
    const cat = await category();
    const intro = await makePartner({ code: "AGENCY1", type: "STORE_INTRODUCER" });
    const s = await startStoreSignup({
      storeName: "Shop",
      categoryId: cat.id,
      phone: PHONE,
      introducerCode: "agency1",
    });
    expect(s).toMatchObject({ introducerId: intro.id, introducerCode: "AGENCY1" });
  });

  it("the sign-up logo waits as a draft and goes to review with the store", async () => {
    const cat = await category();
    const s = await startStoreSignup({ storeName: "Shop", categoryId: cat.id, phone: PHONE });
    await addPhoto(s.id, "LOGO", "/x/logo.webp");
    expect(await db.reviewItem.count()).toBe(0);
    const owner = await verifiedUser(PHONE);
    await verifyStoreSignup(s.id, owner.id);
    expect((await setupSteps(db, s.id)).find((x) => x.key === "photos")?.done).toBe(true);
  });
});

describe("after sign-up", () => {
  it("asks how customers buy before review, and the approval message has the page link", async () => {
    const cat = await category();
    const admin = await makeAdmin();
    const s = await startStoreSignup({ storeName: "Lina Bags", categoryId: cat.id, phone: PHONE });
    const owner = await verifiedUser(PHONE);
    await verifyStoreSignup(s.id, owner.id);
    await updateProfile(s.id, { about: "Bags", area: "Hamra" });
    await addPhoto(s.id, "LOGO", "/x/logo.webp");
    await createPerk(s.id, { type: "PERCENT_OFF", value: "10", validWhere: "BOTH" });
    expect((await setupSteps(db, s.id)).filter((x) => !x.done).map((x) => x.key)).toEqual(["sell"]);
    await expect(submitStore(s.id, owner.id)).rejects.toMatchObject({ code: "SETUP_INCOMPLETE" });
    await setSellType(s.id, "PHYSICAL");
    await submitStore(s.id, owner.id);

    const item = await db.reviewItem.findFirstOrThrow({ where: { kind: "STORE", refId: s.id } });
    await decideReview(item.id, "approve", admin.id);
    const msg = await db.message.findFirstOrThrow({
      where: { toPhone: PHONE, template: "store_review_result" },
    });
    expect((msg.payload as { vars: { note: string } }).vars.note).toContain(`/s/${s.slug}`);
  });

  it("lists sign-ups by status for admin", async () => {
    const cat = await category();
    const a = await startStoreSignup({ storeName: "Waiting", categoryId: cat.id, phone: PHONE });
    const b = await startStoreSignup({
      storeName: "Confirmed",
      categoryId: cat.id,
      phone: "+99996171000333",
    });
    await verifyStoreSignup(b.id, (await verifiedUser("+99996171000333")).id);
    const all = await listSignups();
    expect(all.map((r) => [r.name, r.status, r.phone, r.hasLogo])).toEqual([
      ["Confirmed", "verified", "+99996171000333", false],
      ["Waiting", "unverified", PHONE, false],
    ]);
    expect((await listSignups("unverified")).map((r) => r.id)).toEqual([a.id]);
    expect(await listSignups("live")).toEqual([]);
  });
});
