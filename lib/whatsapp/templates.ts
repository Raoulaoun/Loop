// WhatsApp templates (docs/loop-build-spec.md, "WhatsApp service").
// Each template exists in Bird under the same name with named variables ({{store}}…);
// see docs/whatsapp-templates.md. Meta refuses a template that starts or ends with a
// variable, so each text has words on both ends.

export const TEMPLATES = {
  auth_code: { vars: ["code"], text: "Your Loop code is {code}. It expires in 10 minutes." },
  claim_code: {
    vars: ["store", "code", "perk", "date"],
    text: "Here is your Loop code for {store}: {code}. Perk: {perk}. Valid until {date}. Show this code when you pay.",
  },
  store_new_lead: {
    vars: ["member", "perk"],
    text: "New Loop lead: {member} claimed {perk}. Please follow your contact rules when you reach out.",
  },
  store_review_result: {
    vars: ["item", "result", "note"],
    text: "Loop update: your {item} was {result}. Note from Loop: {note}. Open your store panel for details.",
  },
  store_low_balance: {
    vars: ["store", "amount"],
    text: "Heads up: {store} has ${amount} left on Loop. Top up to keep your perks live.",
  },
  store_paused: {
    vars: ["reason"],
    text: "Your Loop perks are paused: {reason}. Open your store panel to see what to do.",
  },
  store_resumed: {
    vars: ["reason"],
    text: "Good news: your Loop perks are live again, {reason}. Members can claim them now.",
  },
  topup_confirmed: {
    vars: ["paid", "credit", "store"],
    text: "We received your payment of ${paid}. ${credit} of credit was added to {store}. Thank you.",
  },
  dispute_result: {
    vars: ["member", "result"],
    text: "Your flag on the lead from {member} was {result}. See your leads page for details.",
  },
  partner_approved: {
    vars: ["code", "link"],
    text: "Welcome to Loop partners. Your code is {code} and your link is {link}. Share it to start earning.",
  },
  partner_paid: {
    vars: ["amount", "month"],
    text: "We paid you ${amount} for {month}. Thank you for growing Loop.",
  },
} as const satisfies Record<string, { vars: readonly string[]; text: string }>;

export type TemplateName = keyof typeof TEMPLATES;
export type TemplateVars<T extends TemplateName> = Record<
  (typeof TEMPLATES)[T]["vars"][number],
  string
>;

/** Plain-text rendering, used by the development provider and in admin message logs. */
export function renderTemplate(template: TemplateName, vars: Record<string, string>): string {
  return TEMPLATES[template].text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}
