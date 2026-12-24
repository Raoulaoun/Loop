import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => import("../fake-headers"));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

import { publishAgentStoreAction } from "@/app/actions/admin";
import { joinAction, signInAction, storeSignupAction, verifyAction } from "@/app/actions/auth";
import * as agentRoot from "@/app/api/agent/route";
import * as promotersRoute from "@/app/api/agent/promoters/route";
import * as storeRoute from "@/app/api/agent/stores/[id]/route";
import * as reviewRoute from "@/app/api/agent/stores/[id]/review/route";
import * as criteriaRoute from "@/app/api/agent/stores/criteria/route";
import * as storesRoute from "@/app/api/agent/stores/route";
import * as statsRoute from "@/app/api/bot/stats/route";
import * as v1Campaigns from "@/app/api/v1/campaigns/route";
import { IDLE } from "@/lib/actions";
import { AGENT_RATE_LIMIT, resetAgentRateLimit } from "@/lib/agents/auth";
import { isPrivateAddress, sniffImage } from "@/lib/agents/images";
import { instagramHandle } from "@/lib/agents/promoters";
import { adoptAgentDrafts } from "@/lib/agents/stores";
import { startSession } from "@/lib/auth/session";
import { resetBotRateLimit } from "@/lib/bot/auth";
import { db } from "@/lib/db";
import { createApiKey } from "@/lib/links";
import { getPending } from "@/lib/pending";
import { getPublicStore, listVisiblePerks } from "@/lib/perks/queries";
import { resetFakeRequest, setCookie } from "../fake-headers";
import { makeAdmin, makeMember, makePartner, phone } from "../helpers";

const BASE = "http://localhost:3000";
const STATS_KEY = "test-bot-stats-key-0123456789abcdef";
let PNG = "";

beforeAll(async () => {
  process.env.STORAGE_DIR = mkdtempSync(path.join(tmpdir(), "loop-agent-"));
  const sharp = (await import("sharp")).default;
  const buf = await sharp({
    create: { width: 400, height: 400, channels: 3, background: "#0F6B5C" },
  })
    .png()
    .toBuffer();
  PNG = buf.toString("base64");
});

beforeEach(() => {
  process.env.BOT_STATS_KEY = STATS_KEY;
  resetAgentRateLimit();
  resetBotRateLimit();
  resetFakeRequest();
});

function req(method: string, p: string, key: string | null, body?: unknown) {
  return new Request(`${BASE}${p}`, {
    method,
    headers: {
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}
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

async function setup() {
  const admin = await makeAdmin();
  const category = await db.category.create({ data: { name: "Fashion", leadPriceCents: 150 } });
  const agent = await createApiKey("Store onboarding bot", admin.id, "agent");
  const links = await createApiKey("Grok", admin.id, "links");
  return { admin, category, agentKey: agent.key, linksKey: links.key };
}

const pack = (over: Record<string, unknown> = {}) => ({
  store_name: "QA Candles",
  category: "fashion",
  whatsapp: phone(),
  instagram: "@qa.candles",
  about: "Hand-poured candles from Beirut.",
  area: "Achrafieh",
  sell_type: "SOCIAL",
  order_note: "Order by Instagram DM or WhatsApp.",
  offer_text: "15% off your first order for Loop members",
  perk: { type: "PERCENT_OFF", value: "15", valid_where: "ONLINE", title: "15% off first order" },
  logo: { data_base64: PNG },
  photos: [{ data_base64: PNG }],
  consent_to_list: true,
  consent_given_at: "2026-12-17",
  dm_source: "instagram_dm:@qa.candles",
  src: "ig_dm",
  ...over,
});

describe("agent store onboarding (brief 04)", () => {
  it("1–2, 5: creates one store with its owner account, in the review queue, not live or public; the same pack returns it; every call is logged", async () => {
    const { agentKey } = await setup();
    const body = pack();
    const res = await storesRoute.POST(req("POST", "/api/agent/stores", agentKey, body), {});
    expect(res.status).toBe(201);
    const out = await res.json();
    expect(out.created).toBe(true);
    expect(out.store).toMatchObject({
      name: "QA Candles",
      slug: "qa-candles",
      source: "agent",
      status: "in_review",
      review_stage: "in_review_queue",
      owner_confirmed: true,
      live: false,
      instagram: "qa.candles",
      offer_text: "15% off your first order for Loop members",
      missing_before_publish: [],
      src: "ig_dm",
    });
    expect(out.store.page_url).toMatch(/\/s\/qa-candles$/);
    expect(out.store.logo_url).toBeTruthy();
    expect(out.store.photo_urls).toHaveLength(1);
    expect(JSON.stringify(out)).not.toContain(body.whatsapp as string);

    const store = await db.store.findUniqueOrThrow({
      where: { id: out.store.id },
      include: { perks: true, photos: true, intake: true, users: { include: { user: true } } },
    });
    expect([store.status, store.ownerConfirmedBy]).toEqual(["IN_REVIEW", "team"]);
    // The owner's account is made for the store's number; they sign in with it any time.
    expect(store.users.map((u) => [u.role, u.user.phone, u.user.roles])).toEqual([
      ["STORE_OWNER", body.whatsapp.replace(/\s/g, ""), ["STORE_OWNER"]],
    ]);
    expect(store.perks.map((p) => p.status)).toEqual(["IN_REVIEW"]);
    expect(store.photos.every((p) => p.reviewStatus === "WAITING")).toBe(true);
    expect(
      await db.reviewItem.count({ where: { kind: "STORE", refId: store.id, status: "WAITING" } }),
    ).toBe(1);
    expect(store.intake).toMatchObject({ agent: "Store onboarding bot", dmSource: body.dm_source });
    expect(await getPublicStore("qa-candles")).toBeNull();
    expect(await listVisiblePerks()).toHaveLength(0);

    // Same request again, and the same store under another name / number: no second store.
    const again = await storesRoute.POST(req("POST", "/api/agent/stores", agentKey, body), {});
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({
      created: false,
      duplicate: { matched_on: "name" },
      store: { id: out.store.id },
    });
    for (const [over, on] of [
      [{ store_name: "Other name", whatsapp: phone() }, "instagram"],
      [{ store_name: "Other name", instagram: "other", whatsapp: body.whatsapp }, "whatsapp"],
      [{ store_name: "QA  candles!", instagram: "x2", whatsapp: phone() }, "slug"],
    ] as const) {
      const r = await storesRoute.POST(
        req("POST", "/api/agent/stores", agentKey, pack({ ...over, logo: undefined, photos: [] })),
        {},
      );
      expect((await r.json()).duplicate.matched_on).toBe(on);
    }
    expect(await db.store.count()).toBe(1);

    const calls = await db.agentCall.findMany({ orderBy: { createdAt: "asc" } });
    expect(calls.map((c) => c.outcome)).toEqual([
      "created",
      "existing",
      "existing",
      "existing",
      "existing",
    ]);
    expect(calls[0]).toMatchObject({
      agent: "Store onboarding bot",
      method: "POST",
      target: `store:${store.id}`,
    });
    expect(await db.auditLog.count({ where: { action: "agent.store.create" } })).toBe(1);
  });

  it("3, 9: no key, the stats key or a links key get 401 on every agent route; a links key can't be used the other way", async () => {
    const { agentKey, linksKey } = await setup();
    for (const key of [null, STATS_KEY, linksKey, "loop_madeUpKey0123456789abcdefgh"]) {
      const make = (m: string, p: string, b?: unknown) => req(m, p, key, b);
      const results = await Promise.all([
        agentRoot.GET(make("GET", "/api/agent"), {}),
        storesRoute.GET(make("GET", "/api/agent/stores?status=pending"), {}),
        storesRoute.POST(make("POST", "/api/agent/stores", pack()), {}),
        storeRoute.GET(make("GET", "/api/agent/stores/x"), ctx("x")),
        reviewRoute.POST(make("POST", "/api/agent/stores/x/review", {}), ctx("x")),
        criteriaRoute.GET(make("GET", "/api/agent/stores/criteria"), {}),
        promotersRoute.GET(make("GET", "/api/agent/promoters"), {}),
        promotersRoute.POST(
          make("POST", "/api/agent/promoters", { instagram: "a", display_name: "A" }),
          {},
        ),
      ]);
      expect(results.map((r) => r.status)).toEqual(Array(8).fill(401));
    }
    expect(await db.store.count()).toBe(0);
    expect(await db.partner.count()).toBe(0);
    // The agent key doesn't open the links API, and doesn't open the stats API.
    expect((await v1Campaigns.GET(req("GET", "/api/v1/campaigns", agentKey), {})).status).toBe(401);
    expect((await statsRoute.GET(req("GET", "/api/bot/stats", agentKey))).status).toBe(401);
    // The links key still opens the links API.
    expect((await v1Campaigns.GET(req("GET", "/api/v1/campaigns", linksKey), {})).status).toBe(200);
  });

  it("4: a pack that tries to set the store live is refused; nothing is created", async () => {
    const { agentKey } = await setup();
    for (const extra of [{ status: "LIVE" }, { live: true }, { publish: true }]) {
      const r = await storesRoute.POST(req("POST", "/api/agent/stores", agentKey, pack(extra)), {});
      expect(r.status).toBe(400);
      expect((await r.json()).message).toMatch(/can't set a store live/);
    }
    expect(await db.store.count()).toBe(0);
    expect((await db.agentCall.findMany()).every((c) => c.outcome === "rejected")).toBe(true);
  });

  it("validates fields, consent and images (type, size, private links)", async () => {
    const { agentKey } = await setup();
    const post = async (b: unknown) => {
      const r = await storesRoute.POST(req("POST", "/api/agent/stores", agentKey, b), {});
      return { status: r.status, body: await r.json() };
    };
    expect(await post(pack({ consent_to_list: false }))).toMatchObject({
      status: 422,
      body: { error: "CONSENT_MISSING" },
    });
    expect((await post(pack({ category: "Spaceships" }))).body.fields.category).toMatch(/Unknown/);
    expect((await post(pack({ whatsapp: "12" }))).body.fields.whatsapp).toBeTruthy();
    expect(
      (await post(pack({ perk: { type: "PERCENT_OFF", value: "99", valid_where: "ONLINE" } }))).body
        .fields["perk.value"],
    ).toBeTruthy();
    expect(
      (await post(pack({ logo: { data_base64: Buffer.from("not an image").toString("base64") } })))
        .body.error,
    ).toBe("PHOTO_TYPE");
    const big = Buffer.alloc(5 * 1024 * 1024 + 10, 0xff);
    big.set([0xff, 0xd8, 0xff]);
    expect((await post(pack({ logo: { data_base64: big.toString("base64") } }))).body.error).toBe(
      "PHOTO_TOO_LARGE",
    );
    expect((await post(pack({ logo: { url: "http://example.com/a.png" } }))).body.error).toBe(
      "IMAGE_INVALID",
    );
    expect((await post(pack({ logo: { url: "https://127.0.0.1/a.png" } }))).body.error).toBe(
      "IMAGE_INVALID",
    );
    expect((await post(pack({ photos: Array(7).fill({ data_base64: PNG }) }))).status).toBe(400);
    expect((await post({ ...pack(), unknown_field: 1 })).status).toBe(400);
    expect(await db.store.count()).toBe(0);

    expect(isPrivateAddress("10.0.0.1")).toBe(true);
    expect(isPrivateAddress("169.254.169.254")).toBe(true);
    expect(isPrivateAddress("::1")).toBe(true);
    expect(isPrivateAddress("::ffff:192.168.1.1")).toBe(true);
    expect(isPrivateAddress("157.240.1.35")).toBe(false);
    expect(sniffImage(Buffer.from(PNG, "base64"))).toBe("image/png");
  });

  it("9–11: pending list shows agent drafts and confirmed sign-ups; reviews are recorded, never publish", async () => {
    const { agentKey } = await setup();
    const created = await (
      await storesRoute.POST(req("POST", "/api/agent/stores", agentKey, pack()), {})
    ).json();
    const id = created.store.id;

    const list = await (
      await storesRoute.GET(req("GET", "/api/agent/stores", agentKey), {})
    ).json();
    expect(list.stores.map((s: { id: string }) => s.id)).toEqual([id]);
    expect(JSON.stringify(list)).not.toMatch(/\+999/);

    const criteria = await (
      await criteriaRoute.GET(req("GET", "/api/agent/stores/criteria", agentKey), {})
    ).json();
    expect(criteria.checklist.length).toBeGreaterThan(3);
    expect(criteria.categories).toEqual([{ id: expect.any(String), name: "Fashion" }]);

    const checklist = criteria.checklist.map((item: string) => ({ item, passed: true }));
    const q = await reviewRoute.POST(
      req("POST", `/api/agent/stores/${id}/review`, agentKey, {
        result: "qualified",
        checklist,
        reason: "Real candle shop, clear 15% offer.",
      }),
      ctx(id),
    );
    expect(q.status).toBe(201);
    const qb = await q.json();
    expect(qb.store).toMatchObject({
      review_stage: "agent_confirmed_awaiting_publish",
      live: false,
    });
    expect((await db.store.findUniqueOrThrow({ where: { id } })).status).toBe("IN_REVIEW");

    const n = await reviewRoute.POST(
      req("POST", `/api/agent/stores/${id}/review`, agentKey, {
        result: "not_qualified",
        checklist: [{ item: "No replica wording", passed: false, note: "Bio says 'first copy'" }],
        reason: "Replica wording in the Instagram bio.",
      }),
      ctx(id),
    );
    expect((await n.json()).store.latest_agent_review).toMatchObject({
      result: "not_qualified",
      reason: "Replica wording in the Instagram bio.",
      agent: "Store onboarding bot",
    });
    const reviews = await db.agentReview.findMany({ where: { storeId: id } });
    expect(reviews).toHaveLength(2);
    expect(
      await db.auditLog.count({ where: { action: { startsWith: "agent.store.review" } } }),
    ).toBe(2);

    // Bad review bodies and unknown stores are refused.
    expect(
      (
        await reviewRoute.POST(
          req("POST", `/api/agent/stores/${id}/review`, agentKey, {
            result: "maybe",
            checklist,
            reason: "x",
          }),
          ctx(id),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await reviewRoute.POST(
          req("POST", "/api/agent/stores/nope/review", agentKey, {
            result: "qualified",
            checklist,
            reason: "x",
          }),
          ctx("nope"),
        )
      ).status,
    ).toBe(404);
  });

  it("6–7: approving it in the review queue takes it live like a sign-up store; the owner signs in with the number and gets the panel", async () => {
    const { admin, agentKey } = await setup();
    const body = pack();
    const id = (
      await (await storesRoute.POST(req("POST", "/api/agent/stores", agentKey, body), {})).json()
    ).store.id;
    // It shows in Admin → Stores (which lists every store but unconfirmed sign-ups).
    expect(await db.store.count({ where: { id, status: { not: "UNVERIFIED" } } })).toBe(1);

    await startSession(admin.id);
    const ok = await publishAgentStoreAction(IDLE, form({ storeId: id, foundingCredit: "on" }));
    expect(ok).toMatchObject({ status: "ok" });
    const live = await db.store.findUniqueOrThrow({
      where: { id },
      include: { perks: true, photos: true, profile: true },
    });
    expect(live.status).toBe("LIVE");
    expect(live.perks.map((p) => p.status)).toEqual(["LIVE"]);
    expect(live.photos.every((p) => p.reviewStatus === "APPROVED")).toBe(true);
    expect(live.profile?.reviewStatus).toBe("APPROVED");
    expect(await getPublicStore("qa-candles")).not.toBeNull();
    expect(await db.reviewItem.findFirstOrThrow({ where: { refId: id } })).toMatchObject({
      status: "APPROVED",
      decidedById: admin.id,
    });
    // The store hears it's live on its WhatsApp number.
    expect(
      await db.message.count({
        where: { toPhone: body.whatsapp.replace(/\s/g, ""), template: "store_review_result" },
      }),
    ).toBe(1);

    // The owner signs in at /signin with the registered number and lands in the store panel.
    resetFakeRequest();
    await redirected(signInAction(IDLE, form({ phone: body.whatsapp as string })));
    const to = await redirected(verifyAction(IDLE, form({ code: (await getPending())!.devCode! })));
    expect(to).toBe("/store");
    const owner = await db.storeUser.findFirstOrThrow({
      where: { storeId: id },
      include: { user: true },
    });
    expect(owner.user.verifiedAt).not.toBeNull();
    expect(await db.storeUser.count()).toBe(1);
  });

  it("a pack missing a step waits in setting up with its owner account; publishing says what's missing", async () => {
    const { admin, agentKey } = await setup();
    const id = (
      await (
        await storesRoute.POST(
          req("POST", "/api/agent/stores", agentKey, pack({ logo: undefined, perk: undefined })),
          {},
        )
      ).json()
    ).store;
    expect(id).toMatchObject({ status: "setting_up", owner_confirmed: true });
    expect(id.missing_before_publish).toEqual(["Add your logo", "Create your first perk"]);
    await startSession(admin.id);
    const r = await publishAgentStoreAction(IDLE, form({ storeId: id.id }));
    expect(r.message).toMatch(/Still missing: add your logo, create your first perk/);
    expect((await db.store.findUniqueOrThrow({ where: { id: id.id } })).status).toBe("SETTING_UP");
  });

  it("a member's number becomes the owner without losing the membership", async () => {
    const { agentKey } = await setup();
    const m = await makeMember();
    const u = await db.user.findUniqueOrThrow({ where: { id: m.userId } });
    await storesRoute.POST(
      req("POST", "/api/agent/stores", agentKey, pack({ whatsapp: u.phone })),
      {},
    );
    const after = await db.user.findUniqueOrThrow({
      where: { id: u.id },
      include: { stores: true },
    });
    expect(after.roles).toEqual(expect.arrayContaining(["MEMBER", "STORE_OWNER"]));
    expect(after.stores).toHaveLength(1);
  });

  it("drafts saved before accounts were made get their account and move on (deploy step)", async () => {
    const { category } = await setup();
    const number = phone();
    const store = await db.store.create({
      data: {
        name: "Old Draft",
        slug: "old-draft",
        categoryId: category.id,
        leadPriceCents: 150,
        status: "UNVERIFIED",
        signupPhone: number,
        profile: { create: { whatsapp: number } },
        intake: {
          create: {
            apiKeyId: "k",
            agent: "bot",
            dmSource: "dm",
            offerText: "10%",
            consentAt: new Date(),
          },
        },
      },
    });
    expect(await adoptAgentDrafts()).toBe(1);
    const s = await db.store.findUniqueOrThrow({
      where: { id: store.id },
      include: { users: { include: { user: true } } },
    });
    expect([s.status, s.users[0]?.user.phone]).toEqual(["SETTING_UP", number]);
    expect(await adoptAgentDrafts()).toBe(0);
  });

  it("8: /store/signup with a number Loop already set up says to sign in; a new number signs up as before", async () => {
    const { agentKey, category } = await setup();
    const body = pack();
    await storesRoute.POST(req("POST", "/api/agent/stores", agentKey, body), {});
    const r = await storeSignupAction(
      IDLE,
      form({ storeName: "Typed Name", categoryId: category.id, phone: body.whatsapp as string }),
    );
    expect(r.fields?.phone).toMatch(/Sign in with it/);
    expect(await db.store.count()).toBe(1);

    resetFakeRequest();
    const to = await redirected(
      storeSignupAction(
        IDLE,
        form({ storeName: "Fresh Shop", categoryId: category.id, phone: phone() }),
      ),
    );
    expect(to).toBe("/store/signup/verify");
    expect(await db.store.count({ where: { name: "Fresh Shop", status: "UNVERIFIED" } })).toBe(1);
  });

  it(`rate limits each agent key at ${AGENT_RATE_LIMIT} an hour, and logs the refusal`, async () => {
    const { agentKey } = await setup();
    for (let i = 0; i < AGENT_RATE_LIMIT; i++)
      expect(
        (await criteriaRoute.GET(req("GET", "/api/agent/stores/criteria", agentKey), {})).status,
      ).toBe(200);
    const r = await criteriaRoute.GET(req("GET", "/api/agent/stores/criteria", agentKey), {});
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBeTruthy();
    expect(await db.agentCall.count({ where: { outcome: "rate_limited" } })).toBe(1);
  });

  it("a revoked agent key stops working", async () => {
    const { admin } = await setup();
    const k = await createApiKey("Temp", admin.id, "agent");
    expect((await criteriaRoute.GET(req("GET", "/x", k.key), {})).status).toBe(200);
    await db.apiKey.update({ where: { id: k.id }, data: { revokedAt: new Date() } });
    expect((await criteriaRoute.GET(req("GET", "/x", k.key), {})).status).toBe(401);
  });
});

describe("agent promoter codes (brief 05)", () => {
  it("1–2, 4: makes a code and links; the same promoter gets the same code; it shows with creator and time", async () => {
    const { agentKey } = await setup();
    const r = await promotersRoute.POST(
      req("POST", "/api/agent/promoters", agentKey, {
        instagram: "https://instagram.com/Rawan.ABK/",
        display_name: "Rawan",
      }),
      {},
    );
    expect(r.status).toBe(201);
    const { promoter } = await r.json();
    expect(promoter.code).toMatch(/^RAWANA[2-9A-HJKMNP-Z]{3}$/);
    expect(promoter).toMatchObject({
      instagram: "rawan.abk",
      status: "active",
      created_by: "agent:Store onboarding bot",
      members_joined: 0,
    });
    expect(promoter.link).toMatch(new RegExp(`/r/${promoter.code}$`));
    expect(promoter.join_link).toMatch(new RegExp(`/join\\?ref=${promoter.code}$`));

    const again = await promotersRoute.POST(
      req("POST", "/api/agent/promoters", agentKey, { instagram: "@rawan.abk", display_name: "R" }),
      {},
    );
    expect(again.status).toBe(200);
    expect((await again.json()).promoter.code).toBe(promoter.code);
    const p = await db.partner.findFirstOrThrow();
    expect(p).toMatchObject({ type: "CREATOR", status: "APPROVED", shareBps: 2500, months: 12 });
    expect(await db.partner.count()).toBe(1);
    expect(await db.auditLog.count({ where: { action: "agent.promoter.create" } })).toBe(1);

    const list = await (
      await promotersRoute.GET(req("GET", "/api/agent/promoters", agentKey), {})
    ).json();
    expect(list.promoters.map((x: { code: string }) => x.code)).toEqual([promoter.code]);
  });

  it("requested codes are case-insensitive and unique; clashes with member codes are refused", async () => {
    const { agentKey } = await setup();
    const m = await makeMember();
    const post = (b: unknown) =>
      promotersRoute.POST(req("POST", "/api/agent/promoters", agentKey, b), {});
    const a = await post({ instagram: "maya", display_name: "Maya", code: "maya-dec" });
    expect((await a.json()).promoter.code).toBe("MAYADEC");
    expect((await post({ instagram: "other", display_name: "O", code: "MayaDec" })).status).toBe(
      409,
    );
    expect(
      (await post({ instagram: "other2", display_name: "O", code: m.inviteCode })).status,
    ).toBe(409);
    expect((await post({ instagram: "x", display_name: "O", code: "ab" })).status).toBe(400);
    expect((await post({ instagram: "not a handle!", display_name: "O" })).status).toBe(400);
    expect(instagramHandle("instagram.com/x?igsh=1")).toBe("x");
    // Someone who applied on /earn with that Instagram isn't approved by an agent.
    await db.partner.create({
      data: { type: "CREATOR", displayName: "Lea", link: "instagram.com/lea.b", status: "APPLIED" },
    });
    expect((await post({ instagram: "lea.b", display_name: "Lea" })).status).toBe(409);
  });

  it("5–6: the join link carries the code; the member is credited; pausing stops new credits", async () => {
    const { agentKey, admin } = await setup();
    const { promoter } = await (
      await promotersRoute.POST(
        req("POST", "/api/agent/promoters", agentKey, {
          instagram: "rawan",
          display_name: "Rawan",
        }),
        {},
      )
    ).json();
    const code = promoter.code as string;

    // /join?ref=<code>: the code rides in the hidden field; the member keeps it.
    const { default: JoinPage } = await import("@/app/join/page");
    const page = await JoinPage({
      searchParams: Promise.resolve({ ref: code }),
      params: Promise.resolve({}),
    } as never);
    const hidden: unknown[] = [];
    const walk = (n: unknown) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(walk);
      const props = (n as { props?: Record<string, unknown> }).props;
      if (props?.hidden) hidden.push(props.hidden);
      walk(props?.children);
    };
    walk(page);
    expect(hidden).toContainEqual(expect.objectContaining({ invite: code }));

    const join = async (via: "hidden" | "cookie") => {
      resetFakeRequest();
      if (via === "cookie") setCookie("loop_ref", code);
      const number = phone();
      await redirected(
        joinAction(
          IDLE,
          form({ name: "Lina", phone: number, ...(via === "hidden" ? { invite: code } : {}) }),
        ),
      );
      await redirected(verifyAction(IDLE, form({ code: (await getPending())!.devCode! })));
      return db.member.findFirstOrThrow({ where: { user: { phone: number } } });
    };
    const m1 = await join("hidden");
    expect([m1.sourceType, m1.sourceCode, m1.partnerId]).toEqual(["PARTNER", code, promoter.id]);
    const m2 = await join("cookie");
    expect(m2.partnerId).toBe(promoter.id);
    const list = await (
      await promotersRoute.GET(req("GET", "/api/agent/promoters", agentKey), {})
    ).json();
    expect(list.promoters[0]).toMatchObject({ members_joined: 2, members_claimed: 0 });
    expect(JSON.stringify(list)).not.toContain("Lina");

    // Admin pauses the code: new sign-ups keep the code but aren't credited.
    const { partnerStatusAction } = await import("@/app/actions/admin");
    resetFakeRequest();
    await startSession(admin.id);
    await redirected(partnerStatusAction(IDLE, form({ partnerId: promoter.id, status: "PAUSED" })));
    const m3 = await join("hidden");
    expect([m3.sourceType, m3.sourceCode, m3.partnerId]).toEqual(["NONE", code, null]);
    const again = await (
      await promotersRoute.POST(
        req("POST", "/api/agent/promoters", agentKey, {
          instagram: "rawan",
          display_name: "Rawan",
        }),
        {},
      )
    ).json();
    expect(again.promoter.status).toBe("paused");
  });

  it("existing partners keep working; an /earn partner with the same Instagram is returned, not duplicated", async () => {
    const { agentKey } = await setup();
    const p = await makePartner({ code: "BEIRUTDEALS" });
    await db.partner.update({
      where: { id: p.id },
      data: { link: "https://www.instagram.com/beirutdeals" },
    });
    const r = await promotersRoute.POST(
      req("POST", "/api/agent/promoters", agentKey, {
        instagram: "beirutdeals",
        display_name: "BD",
      }),
      {},
    );
    expect(r.status).toBe(200);
    expect((await r.json()).promoter).toMatchObject({
      code: "BEIRUTDEALS",
      created_by: "applied on /earn",
    });
  });
});

describe("agent API stays separate", () => {
  it("the stats key reads only; agent routes only use agent keys (source check)", () => {
    const stats = readFileSync("app/api/bot/stats/route.ts", "utf8");
    expect(stats).not.toMatch(/export (async )?(function|const) (POST|PUT|DELETE|PATCH)/);
    for (const f of [
      "app/api/agent/route.ts",
      "app/api/agent/stores/route.ts",
      "app/api/agent/promoters/route.ts",
    ])
      expect(readFileSync(f, "utf8")).not.toMatch(/BOT_STATS_KEY|checkBotKey/);
  });
});
