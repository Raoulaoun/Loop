import { globSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => import("../fake-headers"));

import * as adminActions from "@/app/actions/admin";
import * as demoActions from "@/app/actions/demo";
import * as linkActions from "@/app/actions/links";
import { joinAction, verifyAction } from "@/app/actions/auth";
import { GET as exportGET } from "@/app/api/bot/export/latest/route";
import * as statsRoute from "@/app/api/bot/stats/route";
import { IDLE } from "@/lib/actions";
import { addViewer, removeViewer } from "@/lib/admin/viewers";
import { adminForAction, requireAdmin, requireAdminArea, VIEWER_PAGES } from "@/lib/auth/guards";
import { startSession } from "@/lib/auth/session";
import { BOT_RATE_LIMIT, resetBotRateLimit } from "@/lib/bot/auth";
import { claimPerk } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import { ERROR_MESSAGES } from "@/lib/errors";
import { runJob } from "@/lib/jobs";
import { confirmTopup, requestTopup } from "@/lib/ledger/credit";
import { joinLoop } from "@/lib/members/join";
import { startMemberSignup } from "@/lib/members/signup";
import { getPending } from "@/lib/pending";
import { transaction } from "@/lib/tx";
import { resetFakeRequest, setCookie } from "../fake-headers";
import { credit, makeAdmin, makeMember, makePerk, makeStore, phone, TABLES } from "../helpers";

const KEY = "test-bot-stats-key-0123456789abcdef";
const BASE = "http://localhost:3000";

const get = (path: string, key: string | null = KEY) =>
  new Request(`${BASE}${path}`, {
    headers: key === null ? {} : { Authorization: `Bearer ${key}` },
  });

async function tableCounts() {
  const out: Record<string, number> = {};
  for (const t of TABLES) {
    const [{ n }] = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT COUNT(*) AS n FROM "${t}"`);
    out[t] = Number(n);
  }
  return out;
}

/** Run a server action that ends in redirect(); return where it went. */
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

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

async function signInAs(userId: string) {
  resetFakeRequest();
  await startSession(userId);
}

/** A little of everything: members with names, phones and emails, claims, a confirmed top-up. */
async function someActivity() {
  const admin = await makeAdmin();
  const { store, owner } = await makeStore({ name: "Kahwet Beirut" });
  await db.user.update({ where: { id: owner.id }, data: { email: "owner@example.com" } });
  const perk = await makePerk(store.id);
  await credit(store.id, "FOUNDING", 1000);
  const members = [];
  for (const [i, src] of ["ig_bio", "ig_bio", "unknown"].entries()) {
    const m = await makeMember({ name: `Maya Khoury ${i}`, deviceId: `device-${i}` });
    await db.member.update({ where: { id: m.id }, data: { src } });
    await db.user.update({ where: { id: m.userId }, data: { email: `maya${i}@example.com` } });
    members.push(m);
  }
  await claimPerk(members[0].id, perk.id, true);
  await claimPerk(members[1].id, perk.id, false);
  await transaction(async (tx) => {
    const t = await requestTopup(tx, store.id, 5000, "WHISH");
    await confirmTopup(tx, t.id, admin.id);
  });
  // Tapped "Get in" on /join but never entered the code: name and number are on the row.
  await startMemberSignup({ name: "Nour Haddad", phone: "+99996171111111", src: "ig_ad_r7b_cold" });
  const users = [
    ...(await db.user.findMany()),
    ...(await db.memberSignup.findMany()).map((x) => ({ ...x, email: null })),
  ];
  const allMembers = await db.member.findMany();
  const claims = await db.claim.findMany();
  return { store, perk, members, users, allMembers, claims };
}

/** Everything that would identify a person must be absent from `text`. */
function expectNoPersonalData(text: string, a: Awaited<ReturnType<typeof someActivity>>) {
  for (const u of a.users) {
    expect(text).not.toContain(u.id);
    expect(text).not.toContain(u.phone);
    expect(text).not.toContain(u.phone.replace("+", ""));
    if (u.name) expect(text).not.toContain(u.name);
    if (u.email) expect(text).not.toContain(u.email);
  }
  for (const m of a.allMembers) {
    expect(text).not.toContain(m.id);
    expect(text).not.toContain(m.memberNo);
    expect(text).not.toContain(m.inviteCode);
    if (m.deviceId) expect(text).not.toContain(m.deviceId);
  }
  for (const c of a.claims) expect(text).not.toContain(c.code);
  expect(text).not.toMatch(/\+?9999617\d{4,}/);
  expect(text).not.toMatch(/@example\.com/);
}

beforeEach(() => {
  process.env.BOT_STATS_KEY = KEY;
  resetBotRateLimit();
  resetFakeRequest();
});

describe("GET /api/bot/stats: the key", () => {
  it("401 without a key, with a wrong key, or a non-Bearer header", async () => {
    expect((await statsRoute.GET(get("/api/bot/stats", null))).status).toBe(401);
    expect((await statsRoute.GET(get("/api/bot/stats", "wrong-key"))).status).toBe(401);
    expect((await statsRoute.GET(get("/api/bot/stats", `${KEY}x`))).status).toBe(401);
    const basic = new Request(`${BASE}/api/bot/stats`, { headers: { Authorization: KEY } });
    expect((await statsRoute.GET(basic)).status).toBe(401);
    expect((await exportGET(get("/api/bot/export/latest?file=stats.csv", null))).status).toBe(401);
    expect((await exportGET(get("/api/bot/export/latest?file=stats.csv", "nope"))).status).toBe(
      401,
    );
  });

  it("401 for everyone while BOT_STATS_KEY is unset or too short", async () => {
    delete process.env.BOT_STATS_KEY;
    expect((await statsRoute.GET(get("/api/bot/stats", ""))).status).toBe(401);
    process.env.BOT_STATS_KEY = "short";
    expect((await statsRoute.GET(get("/api/bot/stats", "short"))).status).toBe(401);
  });

  it("200 with the key; 60 requests an hour, then 429", async () => {
    const ok = await statsRoute.GET(get("/api/bot/stats"));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(ok.headers.get("x-ratelimit-remaining")).toBe(String(BOT_RATE_LIMIT - 1));
    for (let i = 1; i < BOT_RATE_LIMIT; i++)
      expect((await exportGET(get("/api/bot/export/latest?file=stats.csv"))).status).toBe(404);
    const limited = await statsRoute.GET(get("/api/bot/stats"));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    // Wrong keys don't use up the real key's allowance, and are still 401.
    expect((await statsRoute.GET(get("/api/bot/stats", "wrong"))).status).toBe(401);
  });

  it("400 for bad parameters", async () => {
    for (const q of [
      "group_by=month",
      "from=yesterday",
      "from=2026-12-10&to=2026-12-01",
      "from=2020-01-01&to=2026-01-01",
    ])
      expect((await statsRoute.GET(get(`/api/bot/stats?${q}`))).status).toBe(400);
  });
});

describe("the key is read-only", () => {
  it("the stats and export routes write nothing", async () => {
    await someActivity();
    await runJob("bot-export");
    const before = await tableCounts();
    await statsRoute.GET(get("/api/bot/stats?group_by=week"));
    await statsRoute.GET(get("/api/bot/stats", "wrong"));
    for (const f of ["stats.csv", "members_by_source.csv", "stores.csv"])
      await exportGET(get(`/api/bot/export/latest?file=${f}`));
    expect(await tableCounts()).toEqual(before);
  });

  it("only GET is exported, so POST, PUT and DELETE get 405", () => {
    expect(Object.keys(statsRoute)).toEqual(["GET"]);
  });

  it("no other route or file reads BOT_STATS_KEY", () => {
    const files = globSync("{app,lib,components}/**/*.{ts,tsx}").filter(
      (f) => !f.includes("generated") && readFileSync(f, "utf8").includes("env.BOT_STATS_KEY"),
    );
    expect(files.sort()).toEqual(["lib/bot/auth.ts"]);
  });

  it("every other API and admin route refuses the key", async () => {
    await someActivity();
    // Public by design: health check, media files, short links, the links API's help text
    // (GET /api/v1, static). Everything else must refuse.
    const routes = globSync("app/**/route.ts").filter(
      (f) => !/app\/(api\/bot|api\/health|api\/media|go|r)\//.test(f),
    );
    const isPublic = (file: string, method: string) =>
      file === "app/api/v1/route.ts" && method === "GET";
    expect(routes.length).toBeGreaterThan(8);
    const before = await tableCounts();
    const params = Promise.resolve({ job: "cleanup", id: "x", slug: "x", key: ["x"] });
    for (const file of routes) {
      const mod = (await import(`@/${file.replace(/\.ts$/, "")}`)) as Record<
        string,
        (req: Request, ctx: unknown) => Promise<Response>
      >;
      for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
        if (typeof mod[method] !== "function" || isPublic(file, method)) continue;
        const req = new Request(`${BASE}/${file}`, {
          method,
          headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
          body: method === "GET" ? undefined : "{}",
        });
        const res = await mod[method](req, { params });
        expect([400, 401, 403, 404], `${method} ${file} → ${res.status}`).toContain(res.status);
      }
    }
    expect(await tableCounts()).toEqual(before);
  });
});

describe("GET /api/bot/stats: the numbers", () => {
  it("counts only, no personal data", async () => {
    const a = await someActivity();
    const res = await statsRoute.GET(get("/api/bot/stats"));
    const text = await res.text();
    expectNoPersonalData(text, a);
    const s = JSON.parse(text);
    // No field anywhere is called name/phone/email except the stores' own name.
    const keys = new Set<string>();
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object")
        for (const [k, x] of Object.entries(v)) {
          keys.add(k);
          walk(x);
        }
    };
    walk(s);
    for (const k of ["phone", "email", "member_id", "memberId", "user_id", "userId", "device_id"])
      expect(keys.has(k)).toBe(false);

    expect(s.members.verified).toBe(3);
    expect(s.members.unverified).toBe(1);
    expect(s.members.by_source).toEqual([
      { src: "ig_bio", signups: 2, verified: 2, unverified: 0 },
      { src: "unknown", signups: 1, verified: 1, unverified: 0 },
      { src: "ig_ad_r7b_cold", signups: 1, verified: 0, unverified: 1 },
    ]);
    expect(s.claims.total).toBe(2);
    expect(s.claims.unique_members).toBe(2);
    expect(s.claims.by_store).toEqual([
      { store_id: a.store.id, store_name: "Kahwet Beirut", claims: 2 },
    ]);
    expect(s.stores.live_total).toBe(1);
    expect(s.stores.list[0]).toMatchObject({
      id: a.store.id,
      name: "Kahwet Beirut",
      status: "live",
      claims_in_range: 2,
      profile_complete: false,
    });
    expect(s.topups).toMatchObject({ count: 1, paid_cents: 5000 });
    expect(s.funnel).toMatchObject({ signups_started: 1, verified: 3, first_claim: 2 });
    expect(s.range.periods).toHaveLength(7);
  });

  it("groups by Beirut day or Monday-based week", async () => {
    await makeMember({ joinedAt: new Date("2026-12-07T22:30:00Z") }); // Tue 8 Dec 00:30 Beirut
    await makeMember({ joinedAt: new Date("2026-12-13T12:00:00Z") }); // Sun 13 Dec
    const day = await (
      await statsRoute.GET(get("/api/bot/stats?from=2026-12-07&to=2026-12-14"))
    ).json();
    expect(
      day.members.by_period.find((p: { period: string }) => p.period === "2026-12-08").verified,
    ).toBe(1);
    const week = await (
      await statsRoute.GET(get("/api/bot/stats?from=2026-12-07&to=2026-12-14&group_by=week"))
    ).json();
    expect(week.range.periods).toEqual(["2026-12-07", "2026-12-14"]);
    expect(week.members.by_period.map((p: { verified: number }) => p.verified)).toEqual([2, 0]);
  });

  it("an unconfirmed sign-up stops counting as unverified once that number joins", async () => {
    const m = await makeMember();
    // An old, never-confirmed row for someone who is a member now doesn't count.
    await db.memberSignup.create({
      data: { name: "x", phone: m.user.phone, src: "ig_bio", createdAt: new Date() },
    });
    await startMemberSignup({ name: "Rami", phone: "+99996172222222", src: "ig_bio" });
    await db.memberSignup.create({
      data: { name: "Rami", phone: "+99996172222222", src: "ig_bio" }, // asked again: one number
    });
    let s = await (await statsRoute.GET(get("/api/bot/stats"))).json();
    expect(s.members.unverified).toBe(1);
    expect(s.funnel.signups_started).toBe(2);
    const u = await db.user.create({
      data: { phone: "+99996172222222", roles: [], verifiedAt: new Date() },
    });
    await joinLoop({ userId: u.id, name: "Rami", alerts: false, consent: true, src: "ig_bio" });
    s = await (await statsRoute.GET(get("/api/bot/stats"))).json();
    expect(s.members.unverified).toBe(0);
  });
});

describe("nightly CSV export", () => {
  it("bot-export writes three files; the latest is served with the key, no personal data", async () => {
    const a = await someActivity();
    expect((await exportGET(get("/api/bot/export/latest?file=stores.csv"))).status).toBe(404);
    // Tonight's run covers the 30 days up to yesterday, so run it "tomorrow" to include today.
    await runJob("bot-export", new Date(Date.now() + 864e5));
    expect(await db.botExport.count()).toBe(3);
    const res = await exportGET(get("/api/bot/export/latest?file=stores.csv"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const stores = await res.text();
    expect(stores.split("\r\n")[0]).toMatch(/^id,slug,name,category,src,status,joined_at/);
    expect(stores).toContain("Kahwet Beirut");
    for (const f of ["stats.csv", "members_by_source.csv", "stores.csv"]) {
      const text = await (await exportGET(get(`/api/bot/export/latest?file=${f}`))).text();
      expectNoPersonalData(text, a);
    }
    const bySource = await (
      await exportGET(get("/api/bot/export/latest?file=members_by_source.csv"))
    ).text();
    expect(bySource).toContain("ig_bio");
    expect((await exportGET(get("/api/bot/export/latest?file=../etc/passwd"))).status).toBe(400);
  });

  it("runs at 02:00 Beirut", () => {
    expect(readFileSync("scripts/call-job.mjs", "utf8")).toContain(
      '{ job: "bot-export", when: (t) => t.hour === 2 }',
    );
  });
});

describe("sign-up source (src)", () => {
  it("/join?src=… rides in the hidden field, is saved on the member; no src → unknown", async () => {
    const page = readFileSync("app/join/page.tsx", "utf8");
    expect(page).toContain("src: src ?? undefined }}");
    expect(readFileSync("components/join.tsx", "utf8")).toContain(
      '<input key={k} type="hidden" name={k} value={v} />',
    );

    const number = phone();
    resetFakeRequest();
    const to = await redirected(
      joinAction(IDLE, form({ name: "Lina", phone: number, src: "IG_Bio" })),
    );
    expect(to).toBe("/join/verify");
    const start = await db.memberSignup.findFirstOrThrow();
    expect([start.phone, start.src, start.verifiedAt]).toEqual([number, "ig_bio", null]);
    const pending = await getPending();
    await redirected(verifyAction(IDLE, form({ code: pending!.devCode! })));
    const member = await db.member.findFirstOrThrow({ include: { user: true } });
    expect([member.user.phone, member.src]).toEqual([number, "ig_bio"]);
    expect((await db.memberSignup.findFirstOrThrow()).verifiedAt).not.toBeNull();
  });

  it("falls back to the landing page's src cookie, then to unknown; junk is ignored", async () => {
    const u1 = await db.user.create({ data: { phone: phone(), verifiedAt: new Date() } });
    await signInAs(u1.id);
    setCookie("loop_src", "tiktok_dec");
    await redirected(joinAction(IDLE, form({ name: "A" })));
    expect((await db.member.findUniqueOrThrow({ where: { userId: u1.id } })).src).toBe(
      "tiktok_dec",
    );

    const u2 = await db.user.create({ data: { phone: phone(), verifiedAt: new Date() } });
    await signInAs(u2.id);
    await redirected(joinAction(IDLE, form({ name: "B", src: "<script>alert(1)</script>" })));
    expect((await db.member.findUniqueOrThrow({ where: { userId: u2.id } })).src).toBe("unknown");
  });

  it("members from before tracking read unknown", async () => {
    const m = await makeMember();
    expect(m.src).toBe("unknown");
  });
});

describe("viewer role (read-only admin)", () => {
  async function viewer() {
    const admin = await makeAdmin();
    const v = await addViewer("+99996170999999", "Stats bot", admin.id);
    return { admin, v };
  }

  it("adding and removing a viewer is audited; a viewer is not an admin", async () => {
    const { admin, v } = await viewer();
    expect(v.roles).toEqual(["VIEWER"]);
    await signInAs(v.id);
    expect(await adminForAction()).toBeNull();
    expect((await requireAdminArea()).id).toBe(v.id);
    expect(await redirected(requireAdmin())).toBe("/admin");
    await removeViewer(v.id, admin.id);
    expect(
      await db.auditLog.count({
        where: { actorId: admin.id, action: { in: ["user.grant_viewer", "user.revoke_viewer"] } },
      }),
    ).toBe(2);
  });

  it("every admin write action refuses a viewer and changes nothing", async () => {
    const { v } = await viewer();
    const { store } = await someActivity();
    await signInAs(v.id);
    const before = await tableCounts();
    const actions = {
      ...adminActions,
      ...linkActions,
      removeDemoAction: demoActions.removeDemoAction,
    } as Record<
      string,
      (s: typeof IDLE, f: FormData) => Promise<{ status: string; message?: string }>
    >;
    const names = Object.keys(actions).filter((n) => n.endsWith("Action"));
    expect(names.length).toBeGreaterThanOrEqual(20);
    // Plausible input for every field the actions read, so only the role check can stop them.
    const input = form({
      storeId: store.id,
      id: store.id,
      userId: v.id,
      memberId: v.id,
      partnerId: "x",
      topupId: "x",
      disputeId: "x",
      itemId: "x",
      action: "suspend",
      decision: "approve",
      op: "add",
      phone: "+99996170888888",
      name: "x",
      price: "1",
      amount: "10",
      kind: "FOUNDING",
      slug: "x",
      target: "/",
    });
    for (const n of names) {
      const r = await actions[n](IDLE, input);
      expect([n, r.status, r.message]).toEqual([n, "error", ERROR_MESSAGES.FORBIDDEN]);
    }
    expect(await tableCounts()).toEqual(before);
  });

  it("admin-only routes refuse a viewer (member export, sign-up export)", async () => {
    const { v } = await viewer();
    const m = await makeMember();
    await signInAs(v.id);
    const { GET: memberExport } = await import("@/app/api/admin/members/[id]/export/route");
    const { GET: signupExport } = await import("@/app/admin/signups/export/route");
    const params = Promise.resolve({ id: m.id });
    expect(
      (await memberExport(get(`/api/admin/members/${m.id}/export`, null), { params })).status,
    ).toBe(403);
    expect((await signupExport(get("/admin/signups/export", null))).status).toBe(403);
  });

  it("every admin page outside VIEWER_PAGES calls requireAdmin()", () => {
    const pages = globSync("app/admin/**/page.tsx");
    expect(pages.length).toBeGreaterThan(10);
    for (const p of pages) {
      const route = "/" + p.replace(/\/page\.tsx$/, "").replace(/^app\//, "");
      const src = readFileSync(p, "utf8");
      if (VIEWER_PAGES.includes(route)) expect(src, p).toContain("requireAdminArea(");
      else expect(src, p).toMatch(/await requireAdmin\(\)/);
    }
    expect(readFileSync("app/admin/layout.tsx", "utf8")).toContain("requireAdminArea(");
  });
});
