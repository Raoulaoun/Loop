// WhatsApp templates (docs/loop-build-spec.md, "WhatsApp service").
// The variable order here is the order of {{1}}, {{2}}… in the approved Meta templates.

export const TEMPLATES = {
  auth_code: { vars: ["code"], text: "Your Loop code is {code}. It expires in 10 minutes." },
  claim_code: {
    vars: ["store", "code", "perk", "date"],
    text: "Your code for {store}: {code}. {perk}. Valid until {date}.",
  },
  store_new_lead: {
    vars: ["member", "perk"],
    text: "New Loop lead: {member} claimed {perk}. Reply within your contact rules.",
  },
  store_review_result: {
    vars: ["item", "result", "note"],
    text: "Your {item} was {result}. {note}",
  },
  store_low_balance: {
    vars: ["store", "amount"],
    text: "{store} has ${amount} left on Loop. Top up to stay live.",
  },
  store_paused: { vars: ["reason"], text: "Your perks are paused: {reason}." },
  store_resumed: { vars: ["reason"], text: "Your perks are live again: {reason}." },
  topup_confirmed: {
    vars: ["paid", "credit", "store"],
    text: "We received ${paid}. ${credit} credit added to {store}.",
  },
  dispute_result: { vars: ["member", "result"], text: "Your flag on {member} was {result}." },
  partner_approved: {
    vars: ["code", "link"],
    text: "You're a Loop partner. Your code: {code}. Link: {link}",
  },
  partner_paid: { vars: ["amount", "month"], text: "We paid you ${amount} for {month}." },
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
