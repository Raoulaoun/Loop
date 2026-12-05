import { randomUUID } from "node:crypto";
import type { WhatsAppProvider } from "./provider";
import { renderTemplate } from "./templates";

/**
 * Development provider: nothing leaves the server. Messages are printed to the
 * server log (Railway → service → Logs). Sign-in codes are also shown on screen,
 * but only when NODE_ENV is not "production" (see lib/auth/verification.ts).
 */
export const devProvider: WhatsAppProvider = {
  name: "dev",
  async sendTemplate(to, template, vars) {
    console.info(`[whatsapp:dev] → ${to} (${template}) ${renderTemplate(template, vars)}`);
    return { providerId: `dev-${randomUUID()}` };
  },
  async checkNumber() {
    return "unknown";
  },
  async parseStatusWebhook() {
    return [];
  },
};
