import { describe, expect, it } from "vitest";
import { deletedPhoneMarker } from "@/lib/attribution";
import { db } from "@/lib/db";
import { joinLoop } from "@/lib/members/join";
import { makeMember, makePartner, phone } from "../helpers";

async function verifiedUser() {
  return db.user.create({ data: { phone: phone(), roles: [], verifiedAt: new Date() } });
}
const join = async (extra: Partial<Parameters<typeof joinLoop>[0]> = {}) => {
  const user = await verifiedUser();
  return joinLoop({ userId: user.id, name: "Nour Saad", alerts: false, consent: true, ...extra });
};

describe("rule 11 · attribution at sign-up", () => {
  it("credits an approved partner, with the link code winning over a typed code", async () => {
    const partner = await makePartner({ code: "BEIRUTDEALS" });
    const friend = await makeMember({ inviteCode: "MAYA24" });
    const m = await join({ linkCode: "beirutdeals", typedCode: "MAYA24" });
    expect(m).toMatchObject({
      sourceType: "PARTNER",
      sourceCode: "BEIRUTDEALS",
      partnerId: partner.id,
      referrerId: null,
    });
    expect(friend).toBeTruthy();
  });

  it("ignores partners that aren't approved", async () => {
    await makePartner({ code: "HADIEATS", status: "APPLIED" });
    const m = await join({ typedCode: "HADIEATS" });
    expect(m).toMatchObject({ sourceType: "NONE", sourceCode: "HADIEATS", partnerId: null });
  });

  it("credits a member referral, but never from the referrer's own device", async () => {
    const friend = await makeMember({ inviteCode: "MAYA24", deviceId: "device-1" });
    const m = await join({ typedCode: "maya24", deviceId: "device-2" });
    expect(m).toMatchObject({ sourceType: "MEMBER_REFERRAL", referrerId: friend.id });
    const self = await join({ typedCode: "MAYA24", deviceId: "device-1" });
    expect(self).toMatchObject({ sourceType: "NONE", referrerId: null });
  });

  it("doesn't credit a referral for someone who deleted their account and came back", async () => {
    await makeMember({ inviteCode: "MAYA24" });
    const user = await verifiedUser();
    await db.user.create({
      data: { phone: deletedPhoneMarker(user.phone), roles: [], deletedAt: new Date() },
    });
    const m = await joinLoop({
      userId: user.id,
      name: "Back Again",
      alerts: false,
      consent: true,
      typedCode: "MAYA24",
    });
    expect(m.sourceType).toBe("NONE");
  });

  it("marks visits from Loop campaign links as CONTENT, otherwise NONE", async () => {
    expect((await join({ utmSource: "loop" })).sourceType).toBe("CONTENT");
    expect((await join({})).sourceType).toBe("NONE");
  });

  it("never changes attribution after sign-up", async () => {
    const user = await verifiedUser();
    const first = await joinLoop({ userId: user.id, name: "Rita", alerts: false, consent: true });
    await makePartner({ code: "LATECODE" });
    const again = await joinLoop({
      userId: user.id,
      name: "Rita",
      alerts: false,
      consent: true,
      typedCode: "LATECODE",
    });
    expect(again.id).toBe(first.id);
    expect(again.sourceType).toBe("NONE");
  });

  it("stores consents with their exact wording and gives the member a card and invite code", async () => {
    const m = await join({ alerts: true });
    expect(m.memberNo).toMatch(/^\d{4} \d{4}$/);
    expect(m.inviteCode).toMatch(/^NOUR\d{2}$/);
    const consents = await db.consent.findMany({
      where: { memberId: m.id },
      orderBy: { scope: "asc" },
    });
    expect(consents.map((c) => [c.scope, c.wording])).toEqual([
      [
        "LOOP_GENERAL",
        "We'll send a code to your WhatsApp. By continuing you agree to our Privacy policy and Terms.",
      ],
      ["WHATSAPP_ALERTS", "Send me new perks on WhatsApp."],
    ]);
    await expect(join({ consent: false })).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });
  });
});
