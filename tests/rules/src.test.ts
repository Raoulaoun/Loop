import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => import("../fake-headers"));

import { storeSignupAction } from "@/app/actions/auth";
import { IDLE } from "@/lib/actions";
import { db } from "@/lib/db";
import { cleanSrc, pickSrc } from "@/lib/members/source";
import { startStoreSignup } from "@/lib/stores/signup";
import { proxy } from "@/proxy";
import { resetFakeRequest, setCookie } from "../fake-headers";

// Sign-up source tags (?src=), lib/members/source.ts. Member sign-ups through /join are covered
// in tests/rules/bot.test.ts ("sign-up source (src)").

const land = (path: string, cookie?: string) =>
  proxy(
    new NextRequest(`http://localhost:3000${path}`, {
      headers: cookie ? { cookie } : {},
    }),
  ).cookies.get("loop_src")?.value;

beforeEach(() => resetFakeRequest());

describe("src tags", () => {
  it("are trimmed and lower-cased, up to 100 letters, digits, _ . -; anything else is dropped", () => {
    expect(cleanSrc("  IG_Bio ")).toBe("ig_bio");
    expect(cleanSrc("ig_ad_r7b.cold-2")).toBe("ig_ad_r7b.cold-2");
    expect(cleanSrc("a".repeat(100))).toBe("a".repeat(100));
    expect(cleanSrc("a".repeat(101))).toBeNull();
    for (const junk of ["<script>alert(1)</script>", "ig bio", "ig/bio", "café", "", 'a"b'])
      expect(cleanSrc(junk)).toBeNull();
    expect(pickSrc(null, "<x>", "tiktok")).toBe("tiktok");
    expect(pickSrc(undefined)).toBe("unknown");
  });

  it("the first landing page's tag is kept in loop_src, first touch only", () => {
    const res = proxy(new NextRequest("http://localhost:3000/?src=QA_Test"));
    const c = res.cookies.get("loop_src");
    expect(c?.value).toBe("qa_test");
    expect(c).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    // A later visit with another tag leaves it alone.
    expect(land("/?src=other", "loop_src=qa_test")).toBeUndefined();
    // Any public page counts; junk sets nothing.
    expect(land("/for-stores?src=fs_promo")).toBe("fs_promo");
    expect(land("/join?src=%3Cscript%3E")).toBeUndefined();
  });

  it("the store sign-up page carries src in a hidden field, from the URL or the cookie", () => {
    const page = readFileSync("app/store/signup/page.tsx", "utf8");
    expect(page).toContain('{src && <input type="hidden" name="src" value={src} />}');
    expect(page).toContain(
      "cleanSrc(one(sp.src)) ?? (waiting ? null : cleanSrc(await srcCookie()))",
    );
  });

  it("a store sign-up keeps its src: the form's, else the cookie's, else unknown", async () => {
    const cat = await db.category.create({ data: { name: "Food", leadPriceCents: 150 } });
    const go = (fields: Record<string, string>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({ categoryId: cat.id, ...fields })) f.set(k, v);
      return storeSignupAction(IDLE, f).catch(() => null); // ends in a redirect to the code step
    };

    await go({ storeName: "From the form", phone: "+99996171300001", src: "IG_Bio" });
    setCookie("loop_src", "qa_test");
    await go({ storeName: "From the cookie", phone: "+99996171300002" });
    resetFakeRequest();
    await go({ storeName: "No tag", phone: "+99996171300003", src: "<script>" });

    const src = Object.fromEntries(
      (await db.store.findMany({ select: { name: true, src: true } })).map((s) => [s.name, s.src]),
    );
    expect(src).toEqual({
      "From the form": "ig_bio",
      "From the cookie": "qa_test",
      "No tag": "unknown",
    });
  });

  it("trying again keeps the first tag unless the new try brings one", async () => {
    const cat = await db.category.create({ data: { name: "Gifts", leadPriceCents: 150 } });
    const base = { categoryId: cat.id, phone: "+99996171300009" };
    const a = await startStoreSignup({ ...base, storeName: "Shop", src: "fs_promo" });
    await startStoreSignup({ ...base, storeName: "Shop", replaceId: a.id });
    expect((await db.store.findUniqueOrThrow({ where: { id: a.id } })).src).toBe("fs_promo");
    await startStoreSignup({ ...base, storeName: "Shop", replaceId: a.id, src: "ig_dm" });
    expect((await db.store.findUniqueOrThrow({ where: { id: a.id } })).src).toBe("ig_dm");
  });
});
