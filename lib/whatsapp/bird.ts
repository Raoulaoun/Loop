import { createHmac, timingSafeEqual } from "node:crypto";
import type { DeliveryStatus, WhatsAppProvider } from "./provider";
import { TEMPLATES, type TemplateName } from "./templates";

/**
 * Bird (bird.com) WhatsApp API. Configure:
 *   WHATSAPP_PROVIDER=bird
 *   WHATSAPP_API_KEY=bk_us1_… or bk_eu1_… (scope whatsapp:write); the prefix picks the API host
 *   WHATSAPP_FROM=+961…  your WhatsApp number connected in Bird (needed for every template
 *                        except the sign-in code)
 *   WHATSAPP_WEBHOOK_SECRET=whsec_…  the webhook endpoint's signing secret
 *   WHATSAPP_AUTH_TEMPLATE  optional: your own authentication template; default bird_otp
 *   WHATSAPP_API_URL        optional: override the host, e.g. https://eu1.platform.bird.com
 *
 * Sign-in codes use Bird's managed `bird_otp` template, sent from Bird's shared number
 * (no `from`), so sign-in works before your own number and templates are approved.
 * Every other template must exist in Bird under the same name (e.g. claim_code), in
 * English, with named variables matching templates.ts ({{store}}, {{code}}…).
 */
export function birdProvider(): WhatsAppProvider {
  const key = process.env.WHATSAPP_API_KEY;
  if (!key) throw new Error("WHATSAPP_API_KEY is required for the bird provider");
  const base = birdBaseUrl(key, process.env.WHATSAPP_API_URL);
  const from = process.env.WHATSAPP_FROM || undefined;
  const authTemplate = process.env.WHATSAPP_AUTH_TEMPLATE || "bird_otp";
  const secret = process.env.WHATSAPP_WEBHOOK_SECRET;

  return {
    name: "bird",
    async sendTemplate(to, template, vars) {
      const res = await fetch(`${base}/v1/whatsapp/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(birdMessageBody(to, template, vars, { from, authTemplate })),
        signal: AbortSignal.timeout(15_000),
      });
      // Errors: { error: { code: "E07001", name: "WalletInsufficientBalance", message } }
      const body = (await res.json().catch(() => ({}))) as {
        id?: string;
        error?: { code?: string; name?: string; message?: string };
      };
      if (!res.ok || !body.id) {
        const e = body.error;
        const why = e ? `${e.name ?? e.code ?? "error"}: ${e.message ?? ""}` : "no message id";
        throw new Error(`Bird send failed (${res.status}) ${why}`);
      }
      return { providerId: body.id };
    },
    async checkNumber() {
      // No lookup; a failed delivery is the signal (lib/whatsapp/send.ts).
      return "unknown";
    },
    async parseStatusWebhook(req) {
      const raw = await req.text();
      if (!secret) {
        if (process.env.NODE_ENV === "production")
          throw new Error("WHATSAPP_WEBHOOK_SECRET is required to accept webhooks");
      } else {
        verifyStandardWebhook(raw, req.headers, secret);
      }
      return parseBirdEvent(JSON.parse(raw));
    },
  };
}

/** API host from the key's region prefix (bk_eu1_… → eu1), unless overridden. */
export function birdBaseUrl(key: string, override?: string): string {
  if (override) return override.replace(/\/$/, "");
  const region = /^bk_([a-z]+\d+)_/.exec(key)?.[1] ?? "us1";
  return `https://${region}.platform.bird.com`;
}

/** Request body for POST /v1/whatsapp/messages. */
export function birdMessageBody(
  to: string,
  template: TemplateName,
  vars: Record<string, string>,
  opts: { from?: string; authTemplate: string },
) {
  const parameters: Record<string, string> = {};
  // WhatsApp refuses empty variables, so an empty value is sent as a dash.
  for (const v of TEMPLATES[template].vars) parameters[v] = vars[v]?.trim() || "–";
  if (template === "auth_code") {
    const slug = opts.authTemplate;
    // Managed bird_ templates send from Bird's shared number: no `from`.
    return {
      to,
      ...(slug.startsWith("bird_") || !opts.from ? {} : { from: opts.from }),
      template: { slug, language: "en", parameters: { code: parameters.code } },
    };
  }
  if (!opts.from) throw new Error(`WHATSAPP_FROM is required to send ${template}`);
  return { to, from: opts.from, template: { slug: template, language: "en", parameters } };
}

/**
 * Standard Webhooks signature: HMAC-SHA256 of `{id}.{timestamp}.{body}` keyed with the
 * base64 secret after `whsec_`; header `webhook-signature: v1,<b64> [v1,<b64>…]`.
 * Deliveries older than 5 minutes are refused.
 */
export function verifyStandardWebhook(
  raw: string,
  headers: Headers,
  secret: string,
  now = Date.now(),
) {
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const sigs = headers.get("webhook-signature");
  if (!id || !ts || !sigs) throw new Error("Missing webhook signature headers");
  const age = Math.abs(now / 1000 - Number(ts));
  if (!Number.isFinite(age) || age > 300) throw new Error("Webhook timestamp out of range");
  const keyBytes = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", keyBytes).update(`${id}.${ts}.${raw}`).digest();
  const ok = sigs.split(" ").some((part) => {
    const [version, b64] = part.split(",");
    if (version !== "v1" || !b64) return false;
    const given = Buffer.from(b64, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  if (!ok) throw new Error("Bad webhook signature");
}

const STATUS: Record<string, DeliveryStatus> = {
  "whatsapp.sent": "SENT",
  "whatsapp.delivered": "DELIVERED",
  "whatsapp.read": "READ",
  "whatsapp.failed": "FAILED",
  "whatsapp.rejected": "FAILED",
};

/** One Bird event → status updates. Other event types (and test pings) are ignored. */
export function parseBirdEvent(event: {
  type?: string;
  data?: { whatsapp_id?: string };
}): { providerId: string; status: DeliveryStatus }[] {
  const status = event.type ? STATUS[event.type] : undefined;
  const id = event.data?.whatsapp_id;
  return status && id ? [{ providerId: id, status }] : [];
}
