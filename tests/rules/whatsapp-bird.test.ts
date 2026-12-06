import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  birdBaseUrl,
  birdMessageBody,
  birdProvider,
  parseBirdEvent,
  verifyStandardWebhook,
} from "@/lib/whatsapp/bird";
import { TEMPLATES } from "@/lib/whatsapp/templates";

const SECRET = "whsec_" + Buffer.from("loop-test-signing-key-0123456789").toString("base64");

function signed(body: string, at = Math.floor(Date.now() / 1000), id = "msg_1") {
  const key = Buffer.from(SECRET.slice(6), "base64");
  const sig = createHmac("sha256", key).update(`${id}.${at}.${body}`).digest("base64");
  return new Headers({
    "webhook-id": id,
    "webhook-timestamp": String(at),
    "webhook-signature": `v1,${sig}`,
  });
}

describe("WhatsApp via Bird", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("picks the API host from the key's region", () => {
    expect(birdBaseUrl("bk_eu1_abc")).toBe("https://eu1.platform.bird.com");
    expect(birdBaseUrl("bk_us1_abc")).toBe("https://us1.platform.bird.com");
    expect(birdBaseUrl("bk_eu1_abc", "https://x.test/")).toBe("https://x.test");
  });

  it("sends sign-in codes with bird_otp from Bird's shared number", () => {
    const body = birdMessageBody(
      "+96176157762",
      "auth_code",
      { code: "123456" },
      { from: "+9611234567", authTemplate: "bird_otp" },
    );
    expect(body).toEqual({
      to: "+96176157762",
      template: { slug: "bird_otp", language: "en", parameters: { code: "123456" } },
    });
  });

  it("sends other templates by name from Loop's number, with named variables", () => {
    const body = birdMessageBody(
      "+96176157762",
      "claim_code",
      { store: "Café", code: "LOOP-ABC", perk: "10% off", date: "1 Jan" },
      { from: "+9611234567", authTemplate: "bird_otp" },
    );
    expect(body).toEqual({
      to: "+96176157762",
      from: "+9611234567",
      template: {
        slug: "claim_code",
        language: "en",
        parameters: { store: "Café", code: "LOOP-ABC", perk: "10% off", date: "1 Jan" },
      },
    });
    expect(() =>
      birdMessageBody(
        "+96176157762",
        "partner_paid",
        { amount: "1", month: "x" },
        {
          authTemplate: "bird_otp",
        },
      ),
    ).toThrow(/WHATSAPP_FROM/);
  });

  it("sends an empty variable as a dash, since WhatsApp refuses empty values", () => {
    const body = birdMessageBody(
      "+96176157762",
      "store_review_result",
      { item: "store", result: "approved", note: "" },
      { from: "+9611234567", authTemplate: "bird_otp" },
    );
    expect(body.template.parameters).toEqual({ item: "store", result: "approved", note: "–" });
  });

  it("keeps every template's text free of a variable at the start or end (Meta's rule)", () => {
    for (const [name, t] of Object.entries(TEMPLATES)) {
      expect(t.text, name).not.toMatch(/^\{/);
      expect(t.text, name).not.toMatch(/\}[.!]?$/);
    }
  });

  it("posts to Bird with a Bearer key and returns the wam_ id", async () => {
    vi.stubEnv("WHATSAPP_API_KEY", "bk_eu1_secret");
    const fetchMock = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        new Response(JSON.stringify({ id: "wam_01", status: "accepted" }), { status: 202 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const res = await birdProvider().sendTemplate("+96176157762", "auth_code", { code: "4821" });
    expect(res).toEqual({ providerId: "wam_01" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://eu1.platform.bird.com/v1/whatsapp/messages");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer bk_eu1_secret");

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "E07001", name: "WalletInsufficientBalance", message: "Top up." },
        }),
        { status: 402 },
      ),
    );
    await expect(
      birdProvider().sendTemplate("+96176157762", "auth_code", { code: "1" }),
    ).rejects.toThrow(/402.*WalletInsufficientBalance/);
  });

  it("accepts correctly signed webhooks and refuses bad or stale ones", () => {
    const body = JSON.stringify({ type: "whatsapp.delivered", data: { whatsapp_id: "wam_1" } });
    expect(() => verifyStandardWebhook(body, signed(body), SECRET)).not.toThrow();
    expect(() => verifyStandardWebhook(body + " ", signed(body), SECRET)).toThrow(/signature/);
    const old = Math.floor(Date.now() / 1000) - 600;
    expect(() => verifyStandardWebhook(body, signed(body, old), SECRET)).toThrow(/timestamp/);
    expect(() => verifyStandardWebhook(body, new Headers(), SECRET)).toThrow(/Missing/);
  });

  it("maps Bird events to delivery statuses and ignores the rest", () => {
    const ev = (type: string) => parseBirdEvent({ type, data: { whatsapp_id: "wam_9" } });
    expect(ev("whatsapp.sent")).toEqual([{ providerId: "wam_9", status: "SENT" }]);
    expect(ev("whatsapp.delivered")[0].status).toBe("DELIVERED");
    expect(ev("whatsapp.read")[0].status).toBe("READ");
    expect(ev("whatsapp.failed")[0].status).toBe("FAILED");
    expect(ev("whatsapp.rejected")[0].status).toBe("FAILED");
    expect(ev("whatsapp.accepted")).toEqual([]);
    expect(parseBirdEvent({ type: "email.delivered" })).toEqual([]);
  });
});
