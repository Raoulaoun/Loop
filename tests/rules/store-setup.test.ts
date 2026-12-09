import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getStoreMoney } from "@/lib/ledger";
import { isPerkVisible } from "@/lib/perks/visibility";
import { decideReview } from "@/lib/review";
import {
  addPhoto,
  createPerk,
  setPerkState,
  updatePerk,
  updateProfile,
} from "@/lib/stores/content";
import { setupSteps, submitStore, updateBusiness } from "@/lib/stores/setup";
import { credit, makeAdmin, makePerk, makeStore } from "../helpers";

const perkInput = { type: "PERCENT_OFF" as const, value: "15", validWhere: "BOTH" as const };

async function readyStore() {
  const { store, owner } = await makeStore({ status: "SETTING_UP", liveAt: undefined });
  await db.store.update({ where: { id: store.id }, data: { liveAt: null } });
  await updateProfile(store.id, { about: "Shoes and bags", area: "Hamra" });
  await addPhoto(store.id, "LOGO", "/x/logo.webp");
  await createPerk(store.id, perkInput);
  await updateBusiness(store.id, { receiptsBy: "EMAIL", invoiceEmail: "a@b.co" });
  return { store, owner };
}

describe("store setup and review (milestones 6 and 7)", () => {
  it("lists the checklist and refuses to submit until all is done", async () => {
    const { store, owner } = await makeStore({ status: "SETTING_UP" });
    await db.store.update({ where: { id: store.id }, data: { liveAt: null } });
    const steps = await setupSteps(db, store.id);
    expect(steps).toHaveLength(6);
    // Receipts default to WhatsApp; the test store already says how it sells.
    expect(steps.filter((s) => s.done).map((s) => s.key)).toEqual(["account", "sell", "business"]);
    await expect(submitStore(store.id, owner.id)).rejects.toMatchObject({
      code: "SETUP_INCOMPLETE",
    });
  });

  it("before launch, edits apply directly; submitting puts one STORE item in the queue", async () => {
    const { store, owner } = await readyStore();
    const profile = await db.storeProfile.findUniqueOrThrow({ where: { storeId: store.id } });
    expect(profile.about).toBe("Shoes and bags");
    expect(profile.pendingJson).toBeNull();
    await submitStore(store.id, owner.id);
    const s = await db.store.findUniqueOrThrow({
      where: { id: store.id },
      include: { perks: true, photos: true },
    });
    expect(s.status).toBe("IN_REVIEW");
    expect(s.perks.map((p) => p.status)).toEqual(["IN_REVIEW"]);
    expect(s.photos.map((p) => p.reviewStatus)).toEqual(["WAITING"]);
    expect(
      await db.reviewItem.count({ where: { kind: "STORE", refId: store.id, status: "WAITING" } }),
    ).toBe(1);
  });

  it("approving the store and confirming credit makes its perk visible", async () => {
    const admin = await makeAdmin();
    const { store, owner } = await readyStore();
    await submitStore(store.id, owner.id);
    const item = await db.reviewItem.findFirstOrThrow({
      where: { kind: "STORE", refId: store.id },
    });
    await decideReview(item.id, "approve", admin.id);
    const s = await db.store.findUniqueOrThrow({
      where: { id: store.id },
      include: { perks: true },
    });
    // No credit yet: approved, then paused for balance.
    expect(s.status).toBe("PAUSED");
    expect(s.pauseReason).toBe("BALANCE");
    expect(s.liveAt).not.toBeNull();
    expect(s.perks[0].status).toBe("LIVE");
    expect(await isPerkVisible(db, s.perks[0].id)).toBe(false);
    await expect(decideReview(item.id, "approve", admin.id)).rejects.toMatchObject({
      code: "REVIEW_DONE",
    });
  });

  it("approval with founding credit goes live straight away", async () => {
    const admin = await makeAdmin();
    const { store, owner } = await readyStore();
    await submitStore(store.id, owner.id);
    const item = await db.reviewItem.findFirstOrThrow({
      where: { kind: "STORE", refId: store.id },
    });
    await decideReview(item.id, "approve", admin.id, { foundingCredit: true });
    const s = await db.store.findUniqueOrThrow({
      where: { id: store.id },
      include: { perks: true },
    });
    expect(s.status).toBe("LIVE");
    expect((await getStoreMoney(db, store.id)).available).toBe(20 * store.leadPriceCents);
    expect(await isPerkVisible(db, s.perks[0].id)).toBe(true);
    expect(await db.auditLog.count({ where: { action: "review.approve" } })).toBe(1);
    expect(await db.message.count({ where: { template: "store_review_result" } })).toBe(1);
  });

  it("asking for changes needs a note and sends the store back to setup", async () => {
    const admin = await makeAdmin();
    const { store, owner } = await readyStore();
    await submitStore(store.id, owner.id);
    const item = await db.reviewItem.findFirstOrThrow({
      where: { kind: "STORE", refId: store.id },
    });
    await expect(decideReview(item.id, "changes", admin.id)).rejects.toMatchObject({
      code: "NOTE_REQUIRED",
    });
    await decideReview(item.id, "changes", admin.id, { note: "Use a clearer logo" });
    const s = await db.store.findUniqueOrThrow({
      where: { id: store.id },
      include: { perks: true },
    });
    expect(s.status).toBe("SETTING_UP");
    expect(s.perks[0].status).toBe("DRAFT");
  });

  it("after launch, a live perk edit waits in pendingJson and the perk keeps running", async () => {
    const admin = await makeAdmin();
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const before = await db.perk.findUniqueOrThrow({ where: { id: perk.id } });
    const res = await updatePerk(store.id, perk.id, { ...perkInput, value: "25" });
    expect(res.review).toBe(true);
    const mid = await db.perk.findUniqueOrThrow({ where: { id: perk.id } });
    expect(mid.value).toBe(before.value);
    expect(mid.status).toBe("LIVE");
    expect(mid.pendingJson).toMatchObject({ value: "25" });
    const item = await db.reviewItem.findFirstOrThrow({
      where: { kind: "PERK", refId: perk.id, status: "WAITING" },
    });
    await decideReview(item.id, "approve", admin.id);
    const after = await db.perk.findUniqueOrThrow({ where: { id: perk.id } });
    expect(after.value).toBe("25");
    expect(after.pendingJson).toBeNull();
  });

  it("after launch, profile edits wait for review and photos need approval", async () => {
    const admin = await makeAdmin();
    const { store } = await makeStore();
    await updateProfile(store.id, { about: "New text" });
    const p = await db.storeProfile.findUniqueOrThrow({ where: { storeId: store.id } });
    expect(p.about).toBeNull();
    expect(p.pendingJson).toMatchObject({ about: "New text" });
    const item = await db.reviewItem.findFirstOrThrow({
      where: { kind: "PROFILE", refId: store.id },
    });
    await decideReview(item.id, "approve", admin.id);
    expect((await db.storeProfile.findUniqueOrThrow({ where: { storeId: store.id } })).about).toBe(
      "New text",
    );

    const photo = await addPhoto(store.id, "COVER", "/x/c.webp");
    expect(photo.reviewStatus).toBe("WAITING");
    const pi = await db.reviewItem.findFirstOrThrow({ where: { kind: "PHOTO", refId: photo.id } });
    await decideReview(pi.id, "reject", admin.id, { note: "Blurry" });
    expect((await db.storePhoto.findUniqueOrThrow({ where: { id: photo.id } })).reviewStatus).toBe(
      "REJECTED",
    );
  });

  it("allows at most 3 active perks and only resumes a paused perk when there's room", async () => {
    const { store } = await makeStore();
    const a = await makePerk(store.id);
    await makePerk(store.id);
    await makePerk(store.id);
    await expect(createPerk(store.id, perkInput)).rejects.toMatchObject({
      code: "TOO_MANY_LIVE_PERKS",
    });
    await setPerkState(store.id, a.id, "pause");
    const fresh = await createPerk(store.id, perkInput);
    expect(fresh.status).toBe("IN_REVIEW");
    await expect(setPerkState(store.id, a.id, "resume")).resolves.toBeDefined();
  });
});

describe("receipts by WhatsApp or email", () => {
  it("WhatsApp needs no email and completes the business step; email needs an address", async () => {
    const { store } = await makeStore({ status: "SETTING_UP" });
    await updateBusiness(store.id, { receiptsBy: "WHATSAPP" });
    let s = await db.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(s.receiptsBy).toBe("WHATSAPP");
    expect(s.invoiceEmail).toBeNull();
    const steps = await setupSteps(db, store.id);
    expect(steps.find((x) => x.key === "business")?.done).toBe(true);

    await expect(updateBusiness(store.id, { receiptsBy: "EMAIL" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await updateBusiness(store.id, { receiptsBy: "EMAIL", invoiceEmail: " a@b.co " });
    s = await db.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([s.receiptsBy, s.invoiceEmail]).toEqual(["EMAIL", "a@b.co"]);
  });
});
