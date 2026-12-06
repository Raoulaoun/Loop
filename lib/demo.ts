import { addDays } from "@/lib/time";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { claimPerk } from "@/lib/claims/claim";
import { validateCode } from "@/lib/claims/validate";
import { recordManualTopup } from "@/lib/ledger/credit";
import { joinLoop } from "@/lib/members/join";
import { getChristmasWindow } from "@/lib/christmas";
import { transaction } from "@/lib/tx";

// Demo mode: two one-tap accounts, a member and a store owner, that sign in
// without WhatsApp and land on a demo store with real-looking activity. It runs
// on the live site only while DEMO_MODE=on.
//
// Demo data is walled off: demo users and stores carry `demo = true`. Demo stores
// are shown only to demo users, and demo users can only claim at demo stores, so
// a real member never sees the demo and a real store is never charged by it.
// Phones are under +999 (lib/whatsapp/test-numbers.ts), so nothing reaches a real phone.

export function demoEnabled() {
  return process.env.DEMO_MODE === "on";
}

export const DEMO_MEMBER_PHONE = "+99996170999001";
export const DEMO_OWNER_PHONE = "+99996170999002";
const DEMO_STORE_SLUG = "loop-demo-boutique";

const SHOPPERS = [
  { name: "Rami N.", optIn: true, used: 8_500 },
  { name: "Lea S.", optIn: true, used: 12_000 },
  { name: "Jana K.", optIn: true, used: null },
  { name: "Omar F.", optIn: false, used: 4_500 },
  { name: "Sara H.", optIn: true, used: 6_000 },
  { name: "Tarek B.", optIn: true, used: null },
];

const daysAgo = (n: number, now: Date) => addDays(now, -n);

async function demoUser(phone: string, name: string, createdAt: Date) {
  return db.user.upsert({
    where: { phone },
    update: {},
    create: { phone, name, demo: true, verifiedAt: createdAt, createdAt },
  });
}

/** Create the demo store, member and their history once. Safe to call on every demo sign-in. */
export async function ensureDemo(now = new Date()) {
  const existing = await db.store.findUnique({ where: { slug: DEMO_STORE_SLUG } });
  const owner = await demoUser(DEMO_OWNER_PHONE, "Demo Store Owner", daysAgo(45, now));
  const memberUser = await demoUser(DEMO_MEMBER_PHONE, "Demo Member", daysAgo(30, now));
  if (existing) {
    await ensureChristmasDemo(existing.id, owner.id);
    return { ownerId: owner.id, memberUserId: memberUser.id };
  }

  const category =
    (await db.category.findFirst({ where: { name: { contains: "Fashion" } } })) ??
    (await db.category.findFirst({ orderBy: { name: "asc" } })) ??
    (await db.category.create({ data: { name: "Fashion and Beauty", leadPriceCents: 150 } }));

  const store = await transaction(async (tx) => {
    await tx.user.update({ where: { id: owner.id }, data: { roles: ["STORE_OWNER"] } });
    return tx.store.create({
      data: {
        slug: DEMO_STORE_SLUG,
        name: "Loop Demo Boutique",
        demo: true,
        categoryId: category.id,
        sellType: "PHYSICAL",
        status: "LIVE",
        leadPriceCents: category.leadPriceCents,
        liveAt: daysAgo(44, now),
        createdAt: daysAgo(45, now),
        users: { create: { userId: owner.id, role: "STORE_OWNER" } },
        profile: {
          create: {
            about:
              "A demo store to try Loop. Everything here is sample data: claim, validate and explore freely.",
            area: "Achrafieh",
            address: "Demo Street, Achrafieh, Beirut",
            hours: "Mon to Sat, 10:00 to 20:00",
            instagram: "loopdemo",
            whatsapp: DEMO_OWNER_PHONE,
            reviewStatus: "APPROVED",
          },
        },
        photos: {
          create: [
            { kind: "COVER", url: "/images/boutique.jpg", reviewStatus: "APPROVED" },
            { kind: "LOGO", url: "/brand/logo-on-emerald.svg", reviewStatus: "APPROVED" },
            {
              kind: "GALLERY",
              url: "/images/hero-shoppers.jpg",
              position: 1,
              reviewStatus: "APPROVED",
            },
            {
              kind: "GALLERY",
              url: "/images/online-shopping.jpg",
              position: 2,
              reviewStatus: "APPROVED",
            },
          ],
        },
      },
    });
  });

  const perk = (data: {
    type: "PERCENT_OFF" | "AMOUNT_OFF" | "FREE_ITEM";
    value: string;
    title: string;
    created: number;
    minSpendCents?: number;
  }) =>
    db.perk.create({
      data: {
        storeId: store.id,
        type: data.type,
        value: data.value,
        title: data.title,
        minSpendCents: data.minSpendCents,
        validWhere: "BOTH",
        status: "LIVE",
        terms: "Demo perk. One per member.",
        createdAt: daysAgo(data.created, now),
      },
    });
  const pct = await perk({
    type: "PERCENT_OFF",
    value: "15",
    title: "On your first order",
    created: 40,
  });
  const tote = await perk({
    type: "FREE_ITEM",
    value: "Free tote bag",
    title: "With any order over $40",
    created: 20,
    minSpendCents: 4_000,
  });
  await perk({
    type: "AMOUNT_OFF",
    value: "10",
    title: "Off orders over $60",
    created: 2,
    minSpendCents: 6_000,
  });

  // A confirmed $50 top-up, before any claim.
  await transaction((tx) =>
    recordManualTopup(
      tx,
      { storeId: store.id, payCents: 5_000, creditCents: 5_500, method: "WHISH" },
      owner.id,
      daysAgo(40, now),
    ),
  );

  // Shoppers claim, most opt in (charged leads), some codes get used at the till.
  for (const [i, s] of SHOPPERS.entries()) {
    const at = daysAgo([30, 24, 17, 10, 4, 2][i], now); // some land in the current month
    const u = await demoUser(`+999961709991${String(i).padStart(2, "0")}`, s.name, at);
    const m = await joinLoop({ userId: u.id, name: s.name, alerts: true, consent: true }, at);
    const { claim } = await claimPerk(m.id, i % 2 ? tote.id : pct.id, s.optIn, at);
    if (s.used)
      await validateCode(
        { storeId: store.id, userId: owner.id, code: claim.code, orderTotalCents: s.used },
        addDays(at, 2),
      );
  }

  // The demo member: one code used, one ready to use, and the newest perk left to claim.
  const me = await joinLoop(
    { userId: memberUser.id, name: "Demo Member", alerts: true, consent: true },
    daysAgo(30, now),
  );
  const used = await claimPerk(me.id, pct.id, true, daysAgo(12, now));
  await validateCode(
    { storeId: store.id, userId: owner.id, code: used.claim.code, orderTotalCents: 9_500 },
    daysAgo(11, now),
  );
  await claimPerk(me.id, tote.id, true, daysAgo(1, now));

  await ensureChristmasDemo(store.id, owner.id);
  return { ownerId: owner.id, memberUserId: memberUser.id };
}

const XMAS_SHOPPERS = [
  { name: "Nadia R.", hours: 3, used: 7_000 },
  { name: "Karim T.", hours: 27, used: null },
  { name: "Maya L.", hours: 52, used: 5_500 },
];

/**
 * A few free Christmas leads on the demo store, early in the window (lib/christmas.ts).
 * Made through the normal claim rules at those dates, so they come out free. Added once.
 */
async function ensureChristmasDemo(storeId: string, ownerId: string) {
  const w = await getChristmasWindow(db);
  const store = await db.store.findUniqueOrThrow({ where: { id: storeId } });
  if (w.end <= store.createdAt) return; // a window from before the demo existed
  const perks = await db.perk.findMany({ where: { storeId }, orderBy: { createdAt: "asc" } });
  if (!perks.length) return;
  for (const [i, s] of XMAS_SHOPPERS.entries()) {
    const phone = `+999961709992${String(i).padStart(2, "0")}`;
    if (await db.user.findUnique({ where: { phone } })) continue;
    const at = new Date(w.start.getTime() + s.hours * 3_600_000);
    if (at >= w.end) continue;
    const u = await demoUser(phone, s.name, at);
    const m = await joinLoop({ userId: u.id, name: s.name, alerts: true, consent: true }, at);
    const { claim } = await claimPerk(m.id, perks[i % perks.length].id, true, at);
    if (s.used)
      await validateCode(
        { storeId, userId: ownerId, code: claim.code, orderTotalCents: s.used },
        new Date(at.getTime() + 2 * 3_600_000),
      );
  }
}

/** Which demo account a one-tap sign-in opens. */
export async function demoAccount(kind: "member" | "store") {
  if (!demoEnabled()) throw new AppError("NOT_SIGNED_IN", "Demo mode is off.");
  const ids = await ensureDemo();
  return kind === "member" ? ids.memberUserId : ids.ownerId;
}

/** Delete every demo user and store with all their activity (admin, once demo mode is over). */
export async function removeDemo(adminId: string) {
  return transaction(async (tx) => {
    const stores = (await tx.store.findMany({ where: { demo: true }, select: { id: true } })).map(
      (s) => s.id,
    );
    const users = await tx.user.findMany({
      where: { demo: true },
      select: { id: true, phone: true, member: { select: { id: true } } },
    });
    const members = users.flatMap((u) => (u.member ? [u.member.id] : []));
    const byStore = { storeId: { in: stores } };
    const leads = await tx.lead.findMany({
      where: { OR: [byStore, { memberId: { in: members } }] },
      select: { id: true },
    });
    const leadIds = leads.map((l) => l.id);

    await tx.dispute.deleteMany({ where: { leadId: { in: leadIds } } });
    await tx.ledgerEntry.deleteMany({ where: { OR: [byStore, { leadId: { in: leadIds } }] } });
    await tx.lead.deleteMany({ where: { id: { in: leadIds } } });
    await tx.topupRequest.deleteMany({ where: byStore });
    await tx.claim.deleteMany({ where: { OR: [byStore, { memberId: { in: members } }] } });
    await tx.consent.deleteMany({ where: { OR: [byStore, { memberId: { in: members } }] } });
    await tx.member.deleteMany({ where: { id: { in: members } } });
    const perks = await tx.perk.findMany({ where: byStore, select: { id: true } });
    const photos = await tx.storePhoto.findMany({ where: byStore, select: { id: true } });
    await tx.reviewItem.deleteMany({
      where: { refId: { in: [...stores, ...perks.map((p) => p.id), ...photos.map((p) => p.id)] } },
    });
    await tx.perk.deleteMany({ where: byStore });
    await tx.storePhoto.deleteMany({ where: byStore });
    await tx.storeProfile.deleteMany({ where: byStore });
    await tx.storeUser.deleteMany({
      where: { OR: [byStore, { userId: { in: users.map((u) => u.id) } }] },
    });
    await tx.store.deleteMany({ where: { id: { in: stores } } });
    await tx.message.deleteMany({ where: { toPhone: { in: users.map((u) => u.phone) } } });
    await tx.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    await tx.auditLog.create({
      data: {
        actorId: adminId,
        action: "demo.removed",
        target: "demo",
        data: { stores: stores.length, users: users.length },
      },
    });
    return { stores: stores.length, users: users.length };
  });
}
