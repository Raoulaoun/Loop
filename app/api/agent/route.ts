import { withAgentKey, AGENT_RATE_LIMIT } from "@/lib/agents/auth";

// GET /api/agent: what the agent API does. Needs the agent key like every other agent route.
export const GET = withAgentKey(async () => ({
  status: 200,
  body: {
    about:
      "Loop agent API. Create stores from the pack a store sent by DM, with the owner's account (never live until Loop's team approves), check pending stores against Loop's qualification list, and make promoter codes. Nothing here can publish a store or return member names or numbers.",
    auth: "Authorization: Bearer <agent key> (made in Loop admin → Links → Agent API).",
    rate_limit: `${AGENT_RATE_LIMIT} requests per hour per key. Every call is logged.`,
    endpoints: [
      {
        method: "GET",
        path: "/api/agent/stores/criteria",
        does: "The qualification checklist and the categories.",
      },
      {
        method: "GET",
        path: "/api/agent/stores?status=pending|live|all",
        does: "Stores; pending (default) are drafts and stores waiting for review.",
      },
      { method: "GET", path: "/api/agent/stores/{id}", does: "One store." },
      {
        method: "POST",
        path: "/api/agent/stores",
        does: "Create the store and its owner's account (the owner signs in at loopcard.me/signin with the store's WhatsApp number). A complete store (about + area or Instagram, sell_type, logo, perk) goes straight to Loop's review queue; otherwise it waits in setting_up and missing_before_publish says what's left. If a store already has the same name, slug, Instagram or WhatsApp number, it is returned instead (created: false).",
        body: {
          store_name: "required",
          category: "required: a category name or id from /criteria",
          whatsapp:
            "required: the store's WhatsApp number for leads; Loop makes the owner's account with it",
          instagram: "optional handle or link",
          website: "optional",
          about: "optional, up to 240 characters",
          area: "optional, e.g. Achrafieh",
          sell_type: "optional: ONLINE | SOCIAL (Instagram/WhatsApp) | PHYSICAL",
          order_note: "optional: how customers order",
          offer_text: "required: the offer as the store wrote it",
          perk: "optional: { type: PERCENT_OFF|AMOUNT_OFF|FREE_ITEM, value, title?, min_spend_usd?, valid_where: ONLINE|IN_STORE|BOTH, terms? }",
          logo: "optional: { url: 'https://…' } or { data_base64 }; JPG, PNG or WebP up to 5 MB",
          photos: "optional: up to 6, same as logo",
          consent_to_list: "required: true (stores that didn't agree are refused)",
          consent_given_at: "required: the date or time the store agreed",
          dm_source: "required: where the pack came from, e.g. instagram_dm:@pariciel",
          introducer_code: "optional partner code",
          src: "optional source tag",
        },
      },
      {
        method: "POST",
        path: "/api/agent/stores/{id}/review",
        does: "Record your check of a pending store. qualified marks it 'agent-confirmed, awaiting publish'; it stays not live until Loop's admin publishes it.",
        body: {
          result: "qualified | not_qualified",
          checklist: "[{ item, passed: true|false, note? }] — the items from /criteria you checked",
          reason: "required, short",
        },
      },
      {
        method: "GET",
        path: "/api/agent/promoters",
        does: "Promoter codes with members joined and claimed (counts only).",
      },
      {
        method: "POST",
        path: "/api/agent/promoters",
        does: "Make a promoter code, or get the one this Instagram handle already has.",
        body: {
          instagram: "required handle",
          display_name: "required",
          code: "optional requested code, 3–20 letters/digits",
        },
        returns: "code, link (/r/<code>, counts clicks) and join_link (/join?ref=<code>)",
      },
    ],
  },
  log: { outcome: "ok" },
}));
