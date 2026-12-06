import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { Tx } from "@/lib/tx";
import { birdProvider } from "./bird";
import { devProvider } from "./dev";
import { metaProvider } from "./meta";
import type { WhatsAppProvider } from "./provider";
import type { TemplateName, TemplateVars } from "./templates";
import { isTestPhone } from "./test-numbers";

let cached: WhatsAppProvider | null = null;

/** The configured provider. Test numbers (+999) always go to the dev provider. */
export function providerFor(to: string): WhatsAppProvider {
  if (isTestPhone(to)) return devProvider;
  if (!cached) cached = configuredProvider();
  return cached;
}

/** The provider named by WHATSAPP_PROVIDER: "bird", "meta" or "dev" (the default). */
export function configuredProvider(): WhatsAppProvider {
  const name = process.env.WHATSAPP_PROVIDER ?? "dev";
  if (name === "bird") return birdProvider();
  if (name === "meta") return metaProvider();
  return devProvider;
}

export function isDevProvider(): boolean {
  return (process.env.WHATSAPP_PROVIDER ?? "dev") === "dev";
}

/**
 * Write a message to the outbox (status QUEUED) inside the caller's transaction.
 * Call dispatch() with the returned id after the transaction commits.
 */
export async function queueMessage<T extends TemplateName>(
  tx: Tx,
  msg: {
    to: string;
    template: T;
    vars: TemplateVars<T>;
    sender?: string;
    meta?: Record<string, string>;
  },
): Promise<string> {
  const row = await tx.message.create({
    data: {
      toPhone: msg.to,
      sender: msg.sender ?? "LOOP",
      template: msg.template,
      payload: { vars: msg.vars, ...(msg.meta ? { meta: msg.meta } : {}) } as Prisma.InputJsonValue,
    },
  });
  return row.id;
}

/** Send queued messages. Failures are recorded on the row and never thrown. */
export async function dispatch(ids: string[]): Promise<void> {
  for (const id of ids) {
    const msg = await db.message.findUnique({ where: { id } });
    if (!msg || msg.status !== "QUEUED") continue;
    const vars = (msg.payload as { vars?: Record<string, string> }).vars ?? {};
    try {
      const { providerId } = await providerFor(msg.toPhone).sendTemplate(
        msg.toPhone,
        msg.template as TemplateName,
        vars,
      );
      await db.message.update({ where: { id }, data: { status: "SENT", providerId } });
    } catch (e) {
      console.error(`[whatsapp] send failed for message ${id}`, e);
      await db.message.update({ where: { id }, data: { status: "FAILED" } });
    }
  }
}

/** Queue and send one message outside any transaction. */
export async function sendNow<T extends TemplateName>(msg: {
  to: string;
  template: T;
  vars: TemplateVars<T>;
  sender?: string;
  meta?: Record<string, string>;
}): Promise<string> {
  const id = await queueMessage(db as unknown as Tx, msg);
  await dispatch([id]);
  return id;
}

/**
 * Does this number look wrong? True when the provider says it has no WhatsApp,
 * or the latest message Loop sent to it failed to deliver. Used to auto-accept
 * "wrong number" flags (rule 7).
 */
export async function numberLooksWrong(
  client: Pick<Tx, "message">,
  phone: string,
): Promise<boolean> {
  const check = await providerFor(phone)
    .checkNumber(phone)
    .catch(() => "unknown" as const);
  if (check === "invalid") return true;
  if (check === "valid") return false;
  const last = await client.message.findFirst({
    where: { toPhone: phone },
    orderBy: { createdAt: "desc" },
  });
  return last?.status === "FAILED";
}
