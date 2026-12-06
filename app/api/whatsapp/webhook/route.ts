import { safeEqual } from "@/lib/auth/secret";
import { configuredProvider } from "@/lib/whatsapp/send";
import { applyStatuses } from "@/lib/whatsapp/statuses";

// Delivery-status webhook for the configured provider.
// Bird: add the endpoint under Platform tools → Webhooks (signed with WHATSAPP_WEBHOOK_SECRET).
// Meta: calls GET once to verify the URL (WHATSAPP_VERIFY_TOKEN), then POSTs statuses.

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  const given = url.searchParams.get("hub.verify_token") ?? "";
  if (url.searchParams.get("hub.mode") === "subscribe" && token && safeEqual(given, token))
    return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
  return new Response("Forbidden", { status: 403 });
}

export async function POST(req: Request) {
  const name = process.env.WHATSAPP_PROVIDER;
  if (name !== "bird" && name !== "meta") return new Response("Not found", { status: 404 });
  try {
    const updates = await configuredProvider().parseStatusWebhook(req);
    const changed = await applyStatuses(updates);
    return Response.json({ ok: true, changed });
  } catch (e) {
    console.error("[whatsapp] webhook rejected", e instanceof Error ? e.message : e);
    return new Response("Bad request", { status: 400 });
  }
}
