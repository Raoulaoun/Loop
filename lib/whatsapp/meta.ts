import { createHmac, timingSafeEqual } from "node:crypto";
import type { DeliveryStatus, WhatsAppProvider } from "./provider";
import { TEMPLATES } from "./templates";

/**
 * WhatsApp Cloud API (Meta). Configure:
 *   WHATSAPP_PROVIDER=meta
 *   WHATSAPP_API_URL=https://graph.facebook.com/v21.0/<PHONE_NUMBER_ID>
 *   WHATSAPP_API_KEY=<permanent system-user access token>
 *   WHATSAPP_WEBHOOK_SECRET=<Meta app secret> (verifies X-Hub-Signature-256 on status webhooks)
 *   WHATSAPP_VERIFY_TOKEN=<any random string> (typed into Meta's webhook setup; checked by GET)
 * Each template in templates.ts must exist in WhatsApp Manager with the same name,
 * language "en", and its variables as {{1}}, {{2}}… in the order listed there.
 * auth_code must be an Authentication template (Meta adds the copy-code button).
 */
export function metaProvider(): WhatsAppProvider {
  const url = process.env.WHATSAPP_API_URL;
  const key = process.env.WHATSAPP_API_KEY;
  const secret = process.env.WHATSAPP_WEBHOOK_SECRET;
  if (!url || !key)
    throw new Error("WHATSAPP_API_URL and WHATSAPP_API_KEY are required for the meta provider");

  return {
    name: "meta",
    async sendTemplate(to, template, vars) {
      const params = TEMPLATES[template].vars.map((v) => ({ type: "text", text: vars[v] ?? "" }));
      const components: unknown[] = [{ type: "body", parameters: params }];
      if (template === "auth_code") {
        components.push({
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [{ type: "text", text: vars.code }],
        });
      }
      const res = await fetch(`${url}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: to.replace(/^\+/, ""),
          type: "template",
          template: { name: template, language: { code: "en" }, components },
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        messages?: { id: string }[];
        error?: { message?: string };
      };
      if (!res.ok || !body.messages?.[0]?.id) {
        throw new Error(
          `WhatsApp send failed (${res.status}): ${body.error?.message ?? "no message id"}`,
        );
      }
      return { providerId: body.messages[0].id };
    },
    async checkNumber() {
      // The Cloud API has no lookup endpoint; a FAILED delivery is the signal (lib/whatsapp/send.ts).
      return "unknown";
    },
    async parseStatusWebhook(req) {
      const raw = await req.text();
      if (!secret && process.env.NODE_ENV === "production")
        throw new Error("WHATSAPP_WEBHOOK_SECRET is required to accept webhooks");
      if (secret) {
        const sig = req.headers.get("x-hub-signature-256") ?? "";
        const expected = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
        const a = Buffer.from(sig);
        const b = Buffer.from(expected);
        if (a.length !== b.length || !timingSafeEqual(a, b))
          throw new Error("Bad webhook signature");
      }
      const payload = JSON.parse(raw) as {
        entry?: { changes?: { value?: { statuses?: { id: string; status: string }[] } }[] }[];
      };
      const map: Record<string, DeliveryStatus> = {
        sent: "SENT",
        delivered: "DELIVERED",
        read: "READ",
        failed: "FAILED",
      };
      const out: { providerId: string; status: DeliveryStatus }[] = [];
      for (const entry of payload.entry ?? [])
        for (const change of entry.changes ?? [])
          for (const s of change.value?.statuses ?? [])
            if (map[s.status]) out.push({ providerId: s.id, status: map[s.status] });
      return out;
    },
  };
}
