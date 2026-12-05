import type { TemplateName } from "./templates";

export type DeliveryStatus = "SENT" | "DELIVERED" | "READ" | "FAILED";

/** Every WhatsApp provider implements this, so the provider can change without touching the app. */
export interface WhatsAppProvider {
  readonly name: string;
  sendTemplate(
    to: string,
    template: TemplateName,
    vars: Record<string, string>,
  ): Promise<{ providerId: string }>;
  /** Used for disputes: does this number have WhatsApp? */
  checkNumber(to: string): Promise<"valid" | "invalid" | "unknown">;
  parseStatusWebhook(req: Request): Promise<{ providerId: string; status: DeliveryStatus }[]>;
}
