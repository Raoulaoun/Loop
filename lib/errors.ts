// Every rule function throws AppError with a stable code. Screens and API
// routes turn the code into a plain message; the codes never change meaning.

export const ERROR_MESSAGES = {
  // sign-in
  PHONE_INVALID: "Check the number. Lebanese numbers look like 71 234 567.",
  RATE_LIMITED: "Too many codes requested. Wait a little and try again.",
  CODE_WRONG: "That code isn't right. Check your WhatsApp and try again.",
  CODE_EXPIRED: "That code has expired. Ask for a new one.",
  CODE_TOO_MANY_ATTEMPTS: "Too many wrong tries. Ask for a new code.",
  USER_BLOCKED: "This number can't sign in. Contact Loop on WhatsApp.",
  WHATSAPP_UNAVAILABLE: "We couldn't send the WhatsApp message. Try again in a minute.",
  NOT_SIGNED_IN: "Sign in to continue.",
  FORBIDDEN: "You don't have access to this page.",
  LOGIN_WRONG: "That username and password don't match.",
  LOGIN_LOCKED: "Too many wrong tries. Wait an hour and try again.",
  LOGIN_TAKEN: "That username is taken. Pick another.",
  // members and claims
  NOT_A_MEMBER: "Join Loop to claim perks.",
  CONSENT_REQUIRED: "Tick the box to agree before joining.",
  NAME_REQUIRED: "Add your name.",
  PERK_NOT_AVAILABLE: "This perk isn't available right now.",
  // stores
  STORE_NOT_FOUND: "Store not found.",
  SLUG_TAKEN: "That store name is already on Loop. Try a slightly different one.",
  SETUP_INCOMPLETE: "Finish the setup steps first.",
  TOO_MANY_LIVE_PERKS: "You can have up to 3 live perks. Pause one first.",
  PERK_NOT_FOUND: "Perk not found.",
  INVALID_INPUT: "Check the highlighted fields.",
  PHOTO_TOO_LARGE: "Photos can be up to 5 MB.",
  PHOTO_TYPE: "Use a JPG, PNG or WebP photo.",
  TOO_MANY_PHOTOS: "You can have up to 6 gallery photos.",
  // validation
  CODE_NOT_FOUND: "We don't recognise that code. Check it with the member.",
  CODE_OTHER_STORE: "This code is for another store.",
  CODE_ALREADY_USED: "This code has already been used.",
  CODE_EXPIRED_CLAIM: "This code has expired.",
  CODE_CANCELLED: "This code was cancelled.",
  // leads and disputes
  LEAD_NOT_FOUND: "Lead not found.",
  FLAG_WINDOW_OVER: "Leads can only be flagged within 7 days.",
  ALREADY_FLAGGED: "This lead has already been flagged.",
  DISPUTE_NOT_OPEN: "This flag has already been decided.",
  // money
  PACK_INVALID: "Pick one of the packs.",
  TOPUP_NOT_PENDING: "This payment has already been handled.",
  AMOUNT_INVALID: "Enter an amount in dollars, like 25 or 12.50.",
  NOTE_REQUIRED: "Add a note explaining this line.",
  NOTHING_TO_PAY: "Nothing is payable for this partner yet.",
  // partners
  PARTNER_NOT_FOUND: "Partner not found.",
  PARTNER_CODE_TAKEN: "That code is taken. Pick another.",
  PARTNER_CODE_INVALID: "Codes use 3–20 letters and numbers.",
  ALREADY_APPLIED: "You've already applied. We'll reply on WhatsApp.",
  // admin
  REVIEW_NOT_FOUND: "Review item not found.",
  REVIEW_DONE: "This item has already been decided.",
  MEMBER_NOT_FOUND: "Member not found.",
  NOT_FOUND: "Not found.",
  STORE_NOT_LIVE: "This store isn't live.",
  // agents (/api/agent)
  CONSENT_MISSING: "Loop only lists stores that agreed to be listed.",
  STORE_NOT_PENDING: "This store isn't waiting for review.",
  PROMOTER_APPLIED: "This promoter applied on /earn. Raoul approves it in Admin → Partners.",
  IMAGE_INVALID: "Use a JPG, PNG or WebP image up to 5 MB, by https link or base64.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message ?? ERROR_MESSAGES[code]);
    this.name = "AppError";
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}

/** Result shape for server actions: screens show `message` and highlight `fields`. */
export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; code: ErrorCode | "UNEXPECTED"; message: string; fields?: Record<string, string> };

export function failure(e: unknown): Extract<ActionResult, { ok: false }> {
  if (isAppError(e)) {
    return {
      ok: false,
      code: e.code,
      message: e.message,
      fields: e.details?.fields as Record<string, string> | undefined,
    };
  }
  console.error("[unexpected]", e);
  return { ok: false, code: "UNEXPECTED", message: "Something went wrong on our side. Try again." };
}
