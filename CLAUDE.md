# Loop

Loop is a free discount membership for Lebanon. Members sign up with a verified WhatsApp number, claim perks at partner stores and get one-time codes. Stores pay a fixed price per opted-in lead from a prepaid balance; partners earn a share of the revenue from the members they bring.

**Source of truth:** `docs/loop-build-spec.md`. Its business rules, schema and build order decide everything; `docs/loop-plan.md` gives the business context. If the spec is unclear or contradicts itself, ask Raoul before guessing.

## Stack

Next.js 16 (App Router) + TypeScript, Tailwind CSS 4, Prisma 7 + PostgreSQL on Railway, Zod. Next.js 16 differs from older versions (Cache Components is off here; pages render per request): read `node_modules/next/dist/docs/` before using an API you're unsure of (see `AGENTS.md`).

## Brand

Emerald `#0F6B5C`, mint `#E3F5EF`, ink `#10231F`, lime `#C6F05A`; font Rubik. Lime is for money and key actions only and never appears as text on white. The tokens are in `app/globals.css` (`bg-emerald`, `text-ink` and so on) and the logos are in `public/brand/`.

## Conventions

- **Money** is integer cents (USD).
- **Balances** are computed from ledger rows only, never stored.
- **Every money or data rule** lives in one function under `/lib`, runs in a transaction and has tests.
- **Every admin write** creates an `AuditLog` row.
- **Times** use Asia/Beirut, including monthly cut-offs.
- **Seed and test phone numbers** start with `+999` (`lib/whatsapp/test-numbers.ts`).

## How we work

Work milestone by milestone from `docs/loop-build-spec.md`. Don't start the next milestone until I confirm the current one.
