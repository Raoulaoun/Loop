# Loop — build spec for Claude Code

Dec 6, 2026 · @raoul

## Scope

Phase 1 is one web app with four areas (member site, store panel, partner area, admin) that can take real members, real stores and real money by manual top-up. The designs it follows are in [Loop website](https://claude.ai/artifact/NZxMh2m1mdhaANyXz1jFUp); the business rules come from [Loop — business and build plan](https://claude.ai/artifact/TkP4HW4fkXgeeUHKyjGYgC).

**In Phase 1**

- Member sign-up on one screen (name and WhatsApp number), saved as unverified on tap and marked verified when the WhatsApp code is confirmed; `?src=` saved with it; invite code only through `?invite=` or `?ref=` links; consent logging (continuing is the agreement; WhatsApp alerts asked as a yes/no right after joining); Meta pixel Lead on tap and CompleteRegistration on verification.
- Public perks list and store pages; claiming perks; one-time codes; My Loop card and codes; member invite code.
- Store sign-up, setup checklist, review, store page editor, perks, code validation, leads with flagging, balance with top-up requests, budget cap.
- Lead charging from a prepaid ledger, 7-day pending window, disputes, automatic perk pausing.
- Partner application, partner codes, attribution, partner dashboard, monthly earnings with 30-day hold.
- Admin: overview, review queue, payment confirmation, flagged leads, partners and payouts, stores, store details, members with export and deletion, settings and prices.

**Not in Phase 1 (keep the schema ready for it)**

- Store QR invites and store-own customers, automatic expiry and next-perk messages (Phase 2).
- Store campaigns, automations, Loop Pro, Loop Plus (Phase 3).
- Online payments, Shopify integration, Apple and Google Wallet passes, receipt uploads (the receipt giveaway runs manually on WhatsApp).

## Stack and project structure

One Next.js app in TypeScript, deployed on Railway with a Railway PostgreSQL database; the stack below is a recommendation, and any part can be swapped before milestone 1.

| Part | Choice | Why |
| --- | --- | --- |
| App | Next.js (App Router) + TypeScript | One codebase for public pages, panels and API routes |
| Styling | Tailwind CSS with Loop tokens (emerald #0F6B5C, mint #E3F5EF, ink #10231F, lime #C6F05A), Rubik font | Matches the canvas |
| Database | Railway PostgreSQL + Prisma ORM | Typed schema and migrations |
| Sessions | Signed HTTP-only cookie, session table in the database | No passwords; WhatsApp code sign-in |
| Images | S3-compatible bucket (for example Cloudflare R2) or a Railway volume | Store logos, covers, gallery |
| Jobs | Railway cron service calling protected job routes | Charge finalising, payouts, expiry |
| WhatsApp | Loop's own verification and messaging service behind one interface (section on WhatsApp) | Swappable provider |
| Comment-to-DM | ManyChat or an alternative, linking to loop URLs with UTM and partner code | Outside the app |

**Folder layout**

```text
/app
  (public)/            landing, for-stores, earn, perks, s/[storeSlug]
  (member)/join, verify, me
  (store)/store/...    signup, setup, overview, validate, leads, perks, page, balance
  (partner)/partner    dashboard
  (admin)/admin/...    overview, review, payments, flags, partners, stores, members, settings
  api/...              route handlers
/lib
  db.ts                Prisma client
  auth/                sessions, roles, guards
  whatsapp/            provider interface + templates
  ledger/              charge, refund, balance, finalise
  attribution/         codes, sources, partner earnings
  codes/               claim code generator
/prisma/schema.prisma
/jobs                  cron entry points
```

## Users, roles and sign-in

Everyone signs in with a WhatsApp code; one phone number is one user, and that user can hold several roles.

| Role | Gets | Created when |
| --- | --- | --- |
| member | Member site, My Loop | Verified sign-up on /join |
| store\_owner | Store panel for the stores they own | Store sign-up on /store/signup |
| store\_staff | Validate a code only (later: more) | Invited by the owner (Phase 2, keep the role) |
| partner | Partner dashboard | Admin approves an application |
| admin | Admin panel | Set by hand in the database |

**Sign-in flow**

1. User enters a phone number (default +961). Normalise to E.164.
2. Rate limit: at most 3 codes per number per hour and 10 per IP per hour.
3. Create a verification record: 6-digit code, hashed, expires in 10 minutes, 5 attempts.
4. Send the code through the WhatsApp service (template `auth_code`).
5. On a correct code: mark the number verified, create or load the user, start a session (cookie valid 30 days, rotated on sign-in).
6. After sign-in, route by role: admin to /admin, store owner to /store, partner to /partner, else /me. A user with several roles gets a small switcher.

**Guards:** every store route checks the user owns that store; every admin route checks the admin role; members can read only their own claims and consents.

## Database schema

All money is stored in integer cents (USD); every balance and earning is computed from ledger rows, never stored as a single editable number. This Prisma schema is the starting point for milestone 1.

```prisma
enum Role { MEMBER STORE_OWNER STORE_STAFF PARTNER ADMIN }
enum MemberSourceType { PARTNER MEMBER_REFERRAL STORE_INVITE CONTENT NONE }
enum StoreStatus { SETTING_UP IN_REVIEW LIVE PAUSED SUSPENDED }
enum SellType { ONLINE SOCIAL PHYSICAL }
enum ReviewStatus { DRAFT WAITING APPROVED CHANGES_ASKED REJECTED }
enum PerkType { PERCENT_OFF AMOUNT_OFF FREE_ITEM }
enum PerkStatus { DRAFT IN_REVIEW LIVE PAUSED ENDED }
enum ClaimStatus { ISSUED USED EXPIRED CANCELLED }
enum LedgerType { TOPUP BONUS FOUNDING LEAD_CHARGE REFUND ADJUSTMENT }
enum LedgerStatus { PENDING FINAL VOID }
enum DisputeStatus { OPEN ACCEPTED REJECTED }
enum PartnerType { CREATOR STORE_INTRODUCER }
enum PartnerStatus { APPLIED APPROVED DECLINED PAUSED }
enum TopupStatus { REPORTED CONFIRMED NOT_RECEIVED }
enum ConsentScope { LOOP_GENERAL WHATSAPP_ALERTS STORE_CONTACT }

model User {
  id          String   @id @default(cuid())
  phone       String   @unique            // E.164
  name        String?
  email       String?
  roles       Role[]
  verifiedAt  DateTime?
  blockedAt   DateTime?
  deletedAt   DateTime?                   // soft delete, then anonymise
  createdAt   DateTime @default(now())
  member      Member?
  stores      StoreUser[]
  partner     Partner?
  sessions    Session[]
}

model Session { id String @id @default(cuid()) userId String  user User @relation(fields:[userId], references:[id]) expiresAt DateTime createdAt DateTime @default(now()) }
model PhoneVerification { id String @id @default(cuid()) phone String codeHash String attempts Int @default(0) expiresAt DateTime usedAt DateTime? createdAt DateTime @default(now()) @@index([phone]) }

model Member {
  id            String   @id @default(cuid())
  userId        String   @unique
  user          User     @relation(fields:[userId], references:[id])
  memberNo      String   @unique         // shown on the card, e.g. "1042 8813"
  inviteCode    String   @unique         // their own code, e.g. MAYA24
  area          String?
  ageBand       String?
  interests     String[]
  sourceType    MemberSourceType @default(NONE)
  sourceCode    String?                  // code typed or from the link, frozen at sign-up
  partnerId     String?                  // set when sourceType = PARTNER
  referrerId    String?                  // member who invited them
  storeId       String?                  // Phase 2: store that invited them
  activatedAt   DateTime?                // first claim; counts for partners from here
  joinedAt      DateTime @default(now())
  claims        Claim[]
  consents      Consent[]
}

model Consent {
  id          String   @id @default(cuid())
  memberId    String
  member      Member   @relation(fields:[memberId], references:[id])
  scope       ConsentScope
  storeId     String?                     // set when scope = STORE_CONTACT
  wording     String                      // exact text shown
  wordingVer  String
  givenAt     DateTime @default(now())
  withdrawnAt DateTime?
  @@index([memberId, scope, storeId])
}

model Category { id String @id @default(cuid()) name String @unique leadPriceCents Int  stores Store[] }

model Store {
  id              String   @id @default(cuid())
  slug            String   @unique
  name            String
  categoryId      String
  category        Category @relation(fields:[categoryId], references:[id])
  sellType        SellType
  status          StoreStatus @default(SETTING_UP)
  leadPriceCents  Int                      // copied from category, editable by admin
  monthlyCapCents Int?
  alertsOn        Boolean  @default(true)
  registrationNo  String?
  invoiceEmail    String?
  introducerId    String?                  // Partner of type STORE_INTRODUCER
  internalNotes   String?
  liveAt          DateTime?
  createdAt       DateTime @default(now())
  users           StoreUser[]
  profile         StoreProfile?
  photos          StorePhoto[]
  perks           Perk[]
  ledger          LedgerEntry[]
  topups          TopupRequest[]
}

model StoreUser { storeId String userId String role Role  store Store @relation(fields:[storeId], references:[id]) user User @relation(fields:[userId], references:[id]) @@id([storeId, userId]) }

model StoreProfile {
  storeId     String  @id
  store       Store   @relation(fields:[storeId], references:[id])
  about       String?                     // max 240 chars
  area        String?
  website     String?
  instagram   String?
  tiktok      String?
  whatsapp    String?
  address     String?
  hours       String?
  pendingJson Json?                       // submitted changes waiting for review
  reviewStatus ReviewStatus @default(DRAFT)
}

model StorePhoto { id String @id @default(cuid()) storeId String store Store @relation(fields:[storeId], references:[id]) kind String /* LOGO | COVER | GALLERY */ url String position Int @default(0) reviewStatus ReviewStatus @default(WAITING) }

model Perk {
  id             String   @id @default(cuid())
  storeId        String
  store          Store    @relation(fields:[storeId], references:[id])
  type           PerkType
  value          String                   // "15", "10", "Free coffee"
  minSpendCents  Int?
  validWhere     String                   // ONLINE | IN_STORE | BOTH
  codeValidDays  Int      @default(30)
  endsAt         DateTime?
  monthlyClaimCap Int?
  terms          String?
  status         PerkStatus @default(DRAFT)
  createdAt      DateTime @default(now())
  claims         Claim[]
}

model Claim {
  id             String   @id @default(cuid())
  code           String   @unique         // LOOP-7K2M
  memberId       String
  member         Member   @relation(fields:[memberId], references:[id])
  perkId         String
  perk           Perk     @relation(fields:[perkId], references:[id])
  storeId        String
  optedIn        Boolean  @default(false)
  status         ClaimStatus @default(ISSUED)
  expiresAt      DateTime
  usedAt         DateTime?
  orderTotalCents Int?
  validatedById  String?
  createdAt      DateTime @default(now())
  lead           Lead?
  @@unique([memberId, perkId])            // one claim per member per perk
}

model Lead {
  id          String   @id @default(cuid())
  claimId     String   @unique
  claim       Claim    @relation(fields:[claimId], references:[id])
  storeId     String
  memberId    String
  priceCents  Int
  createdAt   DateTime @default(now())
  dispute     Dispute?
  @@unique([storeId, memberId])           // a store pays once per member
}

model LedgerEntry {
  id          String   @id @default(cuid())
  storeId     String
  store       Store    @relation(fields:[storeId], references:[id])
  type        LedgerType
  amountCents Int                         // + adds credit, - spends it
  cashCents   Int      @default(0)        // real money in this line (0 for bonus/founding)
  bonusCents  Int      @default(0)        // part of a charge paid from bonus credit
  status      LedgerStatus @default(FINAL)
  leadId      String?
  topupId     String?
  note        String?
  finalAt     DateTime?
  createdById String?
  createdAt   DateTime @default(now())
  @@index([storeId, createdAt])
}

model TopupRequest { id String @id @default(cuid()) storeId String store Store @relation(fields:[storeId], references:[id]) reference String @unique packPayCents Int packCreditCents Int method String status TopupStatus @default(REPORTED) confirmedById String? createdAt DateTime @default(now()) confirmedAt DateTime? }

model Dispute { id String @id @default(cuid()) leadId String @unique lead Lead @relation(fields:[leadId], references:[id]) reason String status DisputeStatus @default(OPEN) decidedById String? decidedAt DateTime? createdAt DateTime @default(now()) }

model Partner {
  id          String   @id @default(cuid())
  userId      String?  @unique
  user        User?    @relation(fields:[userId], references:[id])
  type        PartnerType
  displayName String
  code        String   @unique            // BEIRUTDEALS
  link        String?
  audience    String?
  shareBps    Int      @default(2500)     // 25.00%
  months      Int      @default(12)
  status      PartnerStatus @default(APPLIED)
  payoutInfo  String?
  createdAt   DateTime @default(now())
  earnings    PartnerEarning[]
}

model PartnerEarning { id String @id @default(cuid()) partnerId String partner Partner @relation(fields:[partnerId], references:[id]) month String /* 2026-12 */ revenueCents Int shareCents Int holdUntil DateTime paidAt DateTime? paidById String? @@unique([partnerId, month]) }

model Message { id String @id @default(cuid()) toPhone String sender String /* LOOP | STORE:<id> */ template String payload Json status String /* QUEUED SENT DELIVERED READ FAILED */ providerId String? createdAt DateTime @default(now()) }

model ReviewItem { id String @id @default(cuid()) kind String /* STORE | PERK | PROFILE | PHOTO */ refId String status ReviewStatus @default(WAITING) note String? decidedById String? decidedAt DateTime? createdAt DateTime @default(now()) }

model AuditLog { id String @id @default(cuid()) actorId String? action String target String data Json? createdAt DateTime @default(now()) }

model Setting { key String @id value Json }   // packs, founding credit, payout minimum, caps
```

Compact single-line models are for reading here; Claude Code should expand them to the usual one-field-per-line format.

## Business rules

These rules decide money and data, so each lives in one function under `/lib`, runs inside a database transaction, and has its own tests.

**1. Perk visibility.** A perk is shown and claimable only when all are true: perk LIVE; store LIVE; `endsAt` not passed; the perk's monthly claim cap not reached; the store can pay for one more lead (available balance and monthly cap both at least `leadPriceCents`).

**2. Claiming** (`claimPerk(memberId, perkId, optIn)`)

1. Member verified, not blocked or deleted; perk visible (rule 1).
2. No existing claim for this member and perk (unique index), else return the existing code.
3. Generate the code: `LOOP-` + 4 characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ`, retry on collision.
4. Create the claim with `expiresAt = now + codeValidDays`.
5. If `optIn`: write a STORE\_CONTACT consent with the exact wording, then run rule 3.
6. First claim ever sets `member.activatedAt`.
7. Send the code on WhatsApp (template `claim_code`).

**3. Charging a lead** (`chargeLead(claim)`), with the store row locked (`SELECT … FOR UPDATE`)

1. If a Lead already exists for this store and member: no charge, stop.
2. If available balance < price or this month's charges + price > monthly cap: no charge; pause the store (rule 6) and stop. The claim and consent still stand.
3. Split the price: cash part = min(price, available cash credit); bonus part = the rest (bonus and founding credit are spent last).
4. Create the Lead and a LEAD\_CHARGE ledger entry: `amountCents = -price`, `cashCents = -cashPart`, `bonusCents = -bonusPart`, status PENDING.
5. Re-check rule 1: if the store can no longer pay for one more lead, pause it.

**4. Balances** are computed from the ledger: available = sum of `amountCents` over PENDING and FINAL entries; available cash = sum of `cashCents`; the rest is bonus. Monthly spend = sum of LEAD\_CHARGE amounts in the current calendar month, Asia/Beirut time, minus refunds of those charges.

**5. Validating a code** (store panel): the code must belong to this store, be ISSUED and not expired. Save `status = USED`, `usedAt`, `orderTotalCents` (before discount) and who validated. Wrong store, used or expired codes return a clear message and are logged.

**6. Pausing and resuming.** Add `pauseReason` (BALANCE, BUDGET, ADMIN) to Store. BALANCE pauses lift when a top-up is confirmed; BUDGET pauses lift on the 1st of the month or when the cap is raised; ADMIN pauses lift only by an admin. Every pause and resume sends `store_paused` or `store_resumed` and writes an AuditLog row.

**7. Disputes.** A store can flag a lead within 7 days of its creation, once, with a reason (WRONG\_NUMBER, NO\_REPLY, DUPLICATE, OTHER). If the WhatsApp check for that number failed, accept automatically. Admin accepts or rejects. Accepting writes a REFUND entry for the same amount and the same cash and bonus split as the charge, status FINAL.

**8. Finalising charges.** A PENDING charge becomes FINAL 7 days after creation, unless its dispute is open; then it waits for the decision.

**9. Top-ups.** Store picks a pack and method; the app creates a TopupRequest with a unique reference (`ST-` + store initials + 4 digits). Admin confirms: write TOPUP (cash = pack price) and, if any, BONUS (cash 0) entries, then resume a BALANCE pause. Admin can also add FOUNDING credit (cash 0) and ADJUSTMENT lines with a note.

**10. Credit expiry.** Credit expires 12 months after the entry that added it, oldest first. A monthly job writes a negative ADJUSTMENT for any unspent credit older than 12 months, using first-in, first-out across TOPUP, BONUS and FOUNDING entries.

**11. Attribution** (at sign-up only, never changed afterwards)

1. Take the code from the link (`?ref=CODE`) or the typed invite code; the link wins if both exist.
2. If it matches an APPROVED partner: `sourceType = PARTNER`, set `partnerId`.
3. Else if it matches a member's `inviteCode`: `MEMBER_REFERRAL`, set `referrerId`; never the member's own number or device.
4. Else if the visit came from a Loop campaign link (`utm_source=loop`): CONTENT. Else NONE.

**12. Partner earnings** (monthly job for the previous month)

- Creator partners: take members with this `partnerId`, `activatedAt` set, and `joinedAt` within the last `months`. Revenue = cash value of their leads' charges that became FINAL in the month, minus cash refunds in the month.
- Store introducers: revenue = cash TOPUP amounts confirmed in the month for stores they introduced, within 12 months of the store's `liveAt`, at the introducer rate in Settings.
- Share = revenue × `shareBps` / 10,000, rounded down to the cent; `holdUntil` = 30 days after month end.
- Payable when the hold is over and unpaid shares reach the minimum ($25 in Settings); smaller amounts roll over.

**13. Member referrals.** Record the referral and count it in My Loop. The bonus-perk reward is decided before launch (open decisions); until then nothing is granted automatically.

## Scheduled jobs

A Railway cron service calls protected routes under `/api/jobs/*` with a shared secret; every job is safe to run twice.

| Job | When (Asia/Beirut) | Does |
| --- | --- | --- |
| finalise-charges | Hourly | PENDING charges older than 7 days with no open dispute become FINAL |
| expire-claims | Daily 02:00 | ISSUED claims past `expiresAt` become EXPIRED |
| end-perks | Daily 02:10 | Perks past `endsAt` become ENDED |
| budget-reset | 1st of month 00:05 | Lift BUDGET pauses where the store can pay again |
| low-balance-alerts | Hourly | WhatsApp at 20% of last top-up left, and at zero, once each per top-up |
| partner-earnings | 2nd of month 03:00 | Compute last month's PartnerEarning rows (rule 12) |
| credit-expiry | 1st of month 04:00 | Expire credit older than 12 months (rule 10) |
| cleanup | Daily 03:30 | Delete used or expired phone verifications older than 7 days and expired sessions |

## WhatsApp service

All WhatsApp traffic goes through one module, `/lib/whatsapp`, so Loop's own verification system can be plugged in without touching the rest of the app.

```ts
interface WhatsAppProvider {
  sendTemplate(to: string, template: TemplateName, vars: Record<string, string>): Promise<{ providerId: string }>;
  checkNumber(to: string): Promise<'valid' | 'invalid' | 'unknown'>;   // used for disputes
  parseStatusWebhook(req: Request): Promise<{ providerId: string; status: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' }[]>;
}
```

Every send writes a Message row first (QUEUED), then updates it from the provider's status webhook. A development provider logs messages to the console and shows codes on screen.

| Template | To | Content (variables in braces) |
| --- | --- | --- |
| auth\_code | Anyone signing in | Your Loop code is {code}. It expires in 10 minutes. |
| claim\_code | Member | Your code for {store}: {code}. {perk}. Valid until {date}. |
| store\_new\_lead | Store owner | New Loop lead: {member} claimed {perk}. Reply within your contact rules. |
| store\_review\_result | Store owner | Your {item} was {approved / needs changes}. {note} |
| store\_low\_balance | Store owner | {store} has ${amount} left on Loop. Top up to stay live. |
| store\_paused / store\_resumed | Store owner | Your perks are {paused / live again}: {reason}. |
| topup\_confirmed | Store owner | We received ${paid}. ${credit} credit added to {store}. |
| dispute\_result | Store owner | Your flag on {member} was {accepted, credit refunded / not accepted}. |
| partner\_approved | Partner | You're a Loop partner. Your code: {code}. Link: {link} |
| partner\_paid | Partner | We paid you ${amount} for {month}. |

Marketing messages (weekly perks drop) are Phase 2 and need opt-in to WHATSAPP\_ALERTS plus pre-approved templates.

## Routes and screens

Each route builds one board from the [Loop website](https://claude.ai/artifact/NZxMh2m1mdhaANyXz1jFUp) canvas; all pages are responsive, and member and validate screens are designed phone first.

| Route | Canvas board | Who |
| --- | --- | --- |
| `/` | Landing page (new) | Public |
| `/for-stores` | For stores page | Public |
| `/earn` | Earn with Loop | Public |
| `/perks` | 4 · Perks | Public |
| `/s/[storeSlug]` | 5 · Store profile (Claim sends signed-out visitors to /join, then back) | Public |
| `/join`, `/join/verify` | 2 · Join, 3 · Verify number | Public |
| `/me` | 7 · My Loop | Member |
| `/me/claimed/[code]` | 6 · Code claimed | Member |
| `/store/signup` | A · Create store account | Public |
| `/store/setup` | B · Get your store live | Store owner |
| `/store` | C · Overview | Store owner |
| `/store/validate` | 8 · Store: validate code | Store owner, staff |
| `/store/leads` | D · Leads | Store owner |
| `/store/perks` | E · Perks | Store owner |
| `/store/page` | 9 · Store: my profile | Store owner |
| `/store/balance` | F · Balance | Store owner |
| `/partner` | Partner dashboard | Partner |
| `/admin` | G · Admin overview | Admin |
| `/admin/review` | H · Review queue | Admin |
| `/admin/payments` | I · Payments | Admin |
| `/admin/flags` | J · Flagged leads | Admin |
| `/admin/partners` | K · Partners and payouts | Admin |
| `/admin/stores`, `/admin/stores/[id]` | L · Stores, M · Store details | Admin |
| `/admin/members` | N · Members | Admin |
| `/admin/settings` | Not drawn: prices per category, packs, founding credit, payout minimum, introducer rate | Admin |
| `/r/[code]` | Redirect to `/?ref=CODE`, storing the code in a 30-day cookie | Public |

## Key API endpoints

Route handlers (or server actions) return JSON errors with a stable `code` the screens turn into plain messages.

| Method and path | Does | Rules |
| --- | --- | --- |
| POST `/api/auth/send-code` | Send a sign-in code | Section on sign-in |
| POST `/api/auth/verify` | Check the code, start a session, create the member with attribution | Rules 11, 13 |
| POST `/api/perks/:id/claim` | Claim a perk, optional opt-in | Rules 1–3 |
| POST `/api/store/validate` | Mark a code used with the order total | Rule 5 |
| POST `/api/store/leads/:id/flag` | Open a dispute | Rule 7 |
| POST `/api/store/perks` / PATCH `/:id` | Create or edit a perk, send to review | Review queue |
| PATCH `/api/store/profile` | Save changes to `pendingJson`, send to review | Review queue |
| POST `/api/store/photos` | Upload an image, send to review | Max 5 MB, JPG or PNG or WebP |
| POST `/api/store/topups` | Report a payment for a pack | Rule 9 |
| PATCH `/api/store/settings` | Monthly cap, alerts | Rule 6 |
| POST `/api/store/submit` | Submit the setup for review | All setup steps done |
| POST `/api/admin/review/:id` | Approve, ask for changes, reject | Sends `store_review_result` |
| POST `/api/admin/topups/:id/confirm` | Confirm or mark not received | Rule 9 |
| POST `/api/admin/ledger` | Founding credit or adjustment with a note | AuditLog |
| POST `/api/admin/disputes/:id` | Accept or reject | Rule 7 |
| POST `/api/admin/partners/:id` | Approve with a code, decline, pause | Sends `partner_approved` |
| POST `/api/admin/earnings/:id/paid` | Mark a payout paid | Sends `partner_paid` |
| PATCH `/api/admin/stores/:id` | Pause, resume, suspend, change price or notes | Rule 6, AuditLog |
| GET `/api/admin/members/:id/export` | Download a member's data as JSON | Privacy |
| DELETE `/api/admin/members/:id` | Delete on request | Privacy |
| POST `/api/whatsapp/webhook` | Delivery statuses | WhatsApp service |

## Security, privacy and audit

Member data is Loop's most valuable and most sensitive asset, so access is narrow by default and every admin action is logged.

- **What each role can see:** stores see name and WhatsApp number only for their own opted-in leads; partners see totals only; members see only their own data.
- **Consent:** store each consent with its exact wording and version; withdrawing a store consent removes that member from the store's lead list going forward (past charges stand).
- **Export:** one click produces a member's profile, consents, claims and messages as JSON.
- **Deletion on request:** mark `deletedAt`, end sessions, withdraw consents, then anonymise name and phone (keep a hash to block re-use of referrals). Ledger and lead rows stay for accounting with the member reference anonymised.
- **Audit:** every admin write (approvals, confirmations, refunds, pauses, price changes, exports, deletions) writes an AuditLog row with actor, action, target and data.
- **Basics:** HTTPS only; secure, HTTP-only, SameSite cookies; CSRF protection on forms; rate limits on sign-in, claiming and validation; input validation with Zod; image uploads re-encoded and size-limited; database backups enabled on Railway.
- **Store rules in the product:** the lead list shows the contact rules; Loop never sends bulk messages on a store's behalf in Phase 1.

## Build order

Build in ten milestones, one or two Claude Code sessions each; each milestone ends deployed on Railway and checked against its "done when" list before the next starts.

1. **Foundation:** repo, Next.js, Tailwind tokens and Rubik, Prisma schema, Railway app and database, seed script, deploy pipeline.
   - Done when: the app deploys, migrations run, the seed loads the sample stores and members from the canvas.
2. **Sign-in:** phone verification, sessions, roles, guards, the WhatsApp interface with the development provider.
   - Done when: a code signs in a new and a returning user; wrong codes, expiry and rate limits work; a member cannot open /store or /admin.
3. **Public site and member sign-up:** landing, for stores, earn, perks list, store profile, join and verify with invite code and consent, `/r/[code]`.
   - Done when: signing up through a partner link stores the partner as source; consents are saved with wording.
4. **Claiming and My Loop:** claim with opt-in, codes, code page, My Loop card, codes list, member invite code.
   - Done when: a second claim on the same perk returns the same code; opt-in writes a store consent.
5. **Ledger and charging:** ledger functions, lead charge with the cash and bonus split, balances, monthly cap, pausing, finalise job, disputes model.
   - Done when: tests cover charging twice for one member, running out of credit, hitting the cap, a refund, and two claims arriving at the same moment.
6. **Store panel, part 1:** store sign-up, setup checklist, store page editor with photos, perks, submit for review.
   - Done when: a new store can complete setup and land in the admin queue.
7. **Admin, part 1:** overview, review queue, payments and top-up confirmation, founding credit, stores list and details, settings and prices.
   - Done when: approving a store and confirming its top-up makes its perk appear on /perks.
8. **Store panel, part 2:** overview, validate, leads with flagging, balance with top-up requests and history, alerts.
   - Done when: a claim with opt-in appears in leads, validating a code updates codes used and sales, a flag reaches admin.
9. **Admin part 2 and partners:** flagged leads, members with export and deletion, partner applications, codes, partner dashboard, earnings job, payouts.
   - Done when: a test month's earnings match a hand calculation, including a refund and a member past 12 months.
10. **Launch hardening:** all WhatsApp templates on the real provider, scheduled jobs on Railway cron, audit log review, error monitoring, backups, privacy policy and terms pages.
    - Done when: a full run-through (store signs up, gets approved, tops up; member joins through a partner link, claims, opts in; store validates; partner sees the earning) works on production with real phones.

Give Claude Code this spec, the plan, and the canvas link at the start of each session, and ask it to write tests for rules 2, 3, 7, 11 and 12 before the screens that use them.

## Seed data, testing and environment

The seed script recreates the canvas sample data so every screen can be checked against its design on day one.

**Seed:** categories with prices (Cafés $0.50, Fashion and Beauty $1.50, Fitness $3, Electronics and home $5); stores Lina's Closet, Atelier Nour, Bean Corner Café, Pulse Fitness Jounieh, Rosa Beauty Studio, Sole Stories, Glow Corner and Kitchen Lab Delivery in their canvas statuses; members Maya K., Jad H., Nour S., Karim A., Rita M. and Elie F.; partners BEIRUTDEALS (creator) and Cedar Growth Agency (introducer); the Lina's Closet ledger from the canvas; one admin user. All seed phone numbers use a test prefix and never receive messages.

**Tests:** unit tests for every numbered business rule; one end-to-end test for the launch run-through in milestone 10; a concurrency test that fires 20 claims at a store with credit for 5 leads and expects exactly 5 charges.

**Environment variables**

| Name | Purpose |
| --- | --- |
| DATABASE\_URL | Railway PostgreSQL |
| SESSION\_SECRET | Signs session cookies |
| JOBS\_SECRET | Protects `/api/jobs/*` |
| WHATSAPP\_PROVIDER | `dev` or the real provider |
| WHATSAPP\_API\_URL, WHATSAPP\_API\_KEY | Loop's WhatsApp service |
| WHATSAPP\_WEBHOOK\_SECRET | Verifies status webhooks |
| STORAGE\_BUCKET, STORAGE\_KEY, STORAGE\_SECRET, STORAGE\_PUBLIC\_URL | Image storage |
| APP\_URL | Public base URL for links and codes |
| TZ | Asia/Beirut for jobs and monthly cut-offs |

## Open decisions

| Decision | Needed by | Default if not decided |
| --- | --- | --- |
| Confirm the stack (Next.js, Prisma, PostgreSQL, R2) | Milestone 1 | As written |
| WhatsApp provider details: API shape, number check, webhook format | Milestone 2 (dev provider until then) | Development provider |
| Image storage: R2 bucket or Railway volume | Milestone 6 | R2 |
| Store introducer rate | Milestone 9 | 10% of cash top-ups for 12 months |
| Member referral reward (which bonus perk, who funds it) | Milestone 4 | Count referrals only |
| Payout minimum and method (Whish, OMT, bank) | Milestone 9 | $25, Whish |
| Admin users besides Raoul | Milestone 7 | Raoul only |
| Final prices per category after store talks | Before launch | Seeded prices |
| Domain and email sender for invoices | Milestone 10 | — |
