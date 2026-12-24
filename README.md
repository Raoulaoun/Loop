# Loop

Loop is a free discount membership for Lebanon. Stores pay per opted-in lead. This repository holds one Next.js app with four areas: the member site, the store panel, the partner area and admin.

- Build spec (source of truth): [`docs/loop-build-spec.md`](docs/loop-build-spec.md)
- Business plan: [`docs/loop-plan.md`](docs/loop-plan.md)
- Seed data and how it departs from the canvas: [`docs/seed-data.md`](docs/seed-data.md)
- WhatsApp templates to create in Bird: [`docs/whatsapp-templates.md`](docs/whatsapp-templates.md)
- Designs: the [Loop website canvas](https://claude.ai/artifact/NZxMh2m1mdhaANyXz1jFUp) and the [Loop logo](https://claude.ai/artifact/SDkd92UHSDBjVKdKtTdmSJ)

**Status:** milestones 1–9 are built and tested (member site, store panel, admin, partners, scheduled jobs). Milestone 10 (launch hardening) is partly done: what's left needs the real WhatsApp account, Railway and real phones. See [Before launch](#before-launch).

## Run locally

You need Node 22 or later and PostgreSQL 14 or later.

```bash
npm install                 # also generates the Prisma client
cp .env.example .env        # then set DATABASE_URL
npm run db:migrate          # apply migrations to your local database
npm run db:seed             # load the canvas sample data
npm run dev                 # http://localhost:3000
```

Check that the app can reach the database: <http://localhost:3000/api/health> should return `{"status":"ok","database":"ok",...}`.

If you don't have Postgres locally, one way to start it with Docker:

```bash
docker run -d --name loop-db -e POSTGRES_USER=loop -e POSTGRES_PASSWORD=loop -e POSTGRES_DB=loop -p 5432:5432 postgres:16
```

Tests need a second database whose name contains `test` (default `loop_test` on the same server, or set `TEST_DATABASE_URL`). They wipe and rebuild it on each run.

### Signing in locally

With `WHATSAPP_PROVIDER=dev`, nothing is sent: messages go to the server log and the sign-in page shows the code on screen. That only happens outside production; a deployed app never shows codes. Seed users have `+999` numbers (see `docs/seed-data.md`), for example the seed admin.

## Scripts

| Command                                   | Does                                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run dev`                             | Development server                                                                                |
| `npm run build` / `npm start`             | Production build and server                                                                       |
| `npm run lint`                            | ESLint                                                                                            |
| `npm run format` / `npm run format:check` | Prettier, including Tailwind class order                                                          |
| `npm run typecheck`                       | Generates Next route types, then runs `tsc`                                                       |
| `npm test`                                | Vitest: the business rules in `tests/rules/`, against `TEST_DATABASE_URL`                         |
| `npm run db:migrate`                      | Create and apply a migration after changing `prisma/schema.prisma` (development only)             |
| `npm run db:deploy`                       | Apply existing migrations (production; Railway runs it before each deploy)                        |
| `npm run db:seed`                         | Wipe the database and load the sample data. Refuses to run if any user has a real phone number    |
| `npm run db:studio`                       | Browse the database in Prisma Studio                                                              |
| `npm run admin:grant -- 76157762`         | Give a phone number the admin role (creates the user if needed)                                   |
| `npm run job -- <name>` or `-- due`       | Call one scheduled job, or every job due this hour (needs `APP_URL` and `JOBS_SECRET`)            |
| `npm run e2e`                             | The launch run-through in a browser (Playwright). Needs `npm run db:seed` and `npm run dev` first |

GitHub Actions (`.github/workflows/ci.yml`) runs format check, lint, typecheck, tests and a build on each push, and in a second job the launch run-through (`tests/e2e/launch.spec.ts`) on a freshly seeded database.

## Changing the database

1. Edit `prisma/schema.prisma`.
2. Run `npm run db:migrate -- --name what_changed`. This writes `prisma/migrations/<timestamp>_what_changed/migration.sql` and applies it.
3. Commit the migration folder with the schema change.
4. On deploy, Railway applies it with `prisma migrate deploy`.

The generated client lives in `lib/generated/prisma/` and is not committed. `npm install` regenerates it, and so does `npx prisma generate`.

## Deploy on Railway

### Current deployment

Railway project `accurate-comfort` (region Amsterdam), environment `production`, deploying branch `claude/sweet-hypatia-wn4l0c`:

- `Loop`: the web app at <https://www.loopcard.me> (also <https://loop-production-bc51c502.up.railway.app>). The domain's DNS is at GoDaddy: `www` is a CNAME to Railway and `loopcard.me` forwards to `https://www.loopcard.me`. `APP_URL` is `https://www.loopcard.me`. The service has a volume at `/data` for store photos (`STORAGE_DIR=/data/uploads`). Build, start, pre-deploy (`npm run db:deploy`) and health check are set on the service itself.
- `Postgres`: the database.
- `cron`: runs `node scripts/call-job.mjs due` at minute 5 of every hour.

The steps below are how it was set up, for a fresh project.

### One-time setup

1. **Create a project.** In Railway: New Project → Deploy from GitHub repo → `raoulaoun/loop`. This creates the web service. Railway reads `railway.json` from the repo, which sets the build command, runs migrations before each deploy, sets the start command and the health check on `/api/health`.
2. **Add the database.** In the same project: New → Database → PostgreSQL. Keep the service name `Postgres`. Under Settings → Backups, turn on backups (this needs a paid plan).
3. **Set variables on the web service.** Under Variables:

   | Name                         | Value                                   | Notes                                                      |
   | ---------------------------- | --------------------------------------- | ---------------------------------------------------------- |
   | `DATABASE_URL`               | `${{Postgres.DATABASE_URL}}`            | Reference variable; Railway fills in the private URL       |
   | `SESSION_SECRET`             | 48+ random characters                   | `openssl rand -base64 48`                                  |
   | `JOBS_SECRET`                | 48+ random characters                   | `openssl rand -base64 48`; the cron service uses it too    |
   | `APP_URL`                    | `https://<your-service>.up.railway.app` | Your custom domain later. Used in links, QR codes and CSVs |
   | `TZ`                         | `Asia/Beirut`                           |                                                            |
   | `WHATSAPP_PROVIDER`          | `dev` until WhatsApp is set up          | Then `bird`; see [WhatsApp](#whatsapp)                     |
   | `WHATSAPP_*`                 | see [WhatsApp](#whatsapp)               |                                                            |
   | `STORAGE_DIR` or `STORAGE_*` | see [Store photos](#store-photos)       |                                                            |

   Don't set `PORT`: Railway provides it, and `next start` uses it.

4. **Get a URL.** Under the web service's Settings → Networking, click Generate Domain.
5. **Check the config.** Under Settings → Deploy, confirm that the Pre-deploy Command shows `npm run db:deploy`. If it's empty, type it in.
6. **Add the cron service.** See [Scheduled jobs](#scheduled-jobs).

While `WHATSAPP_PROVIDER=dev` on a deployed app, nobody can sign in: no code is sent and none is shown. That's deliberate. Set up WhatsApp before inviting anyone.

### Each deploy

Railway redeploys on every push to the connected branch. Each deploy builds with `npm run build`, runs `npm run db:deploy` (migrations) and starts with `npm start`. The deploy goes live only after `/api/health` returns 200, which means the app can reach the database.

### Making yourself admin

Point `DATABASE_URL` at the Railway database's public URL (Postgres → Variables → `DATABASE_PUBLIC_URL`) and run, from your own machine:

```bash
DATABASE_URL="<DATABASE_PUBLIC_URL>" npm run admin:grant -- 76157762
```

This gives +96176157762 the admin role (creating the user if needed). Then sign in at `/signin` with a WhatsApp code; `/admin` opens. Every admin write is logged in the `AuditLog` table.

### Seeding the Railway database

Do this only on a database meant for testing. The seed wipes everything, and it refuses to run once any real user exists:

```bash
DATABASE_URL="<DATABASE_PUBLIC_URL>" npm run db:seed
```

### Scheduled jobs

The jobs in the spec's "Scheduled jobs" table are protected routes under `/api/jobs/<name>` that take `Authorization: Bearer $JOBS_SECRET`. Every job is safe to run twice.

Railway cron runs in UTC and Beirut moves between UTC+2 and UTC+3, so instead of one cron service per job there is **one** service that runs hourly and reads the Beirut clock to pick what's due (`scripts/call-job.mjs`):

1. In the project: New → GitHub Repo → `raoulaoun/loop` again, and name the service `cron`.
2. Settings → Config-as-code → set the path to `/railway.cron.json`. That sets the start command `node scripts/call-job.mjs due`, the schedule `5 * * * *` (minute 5 of every hour) and no restarts.
3. Variables: `APP_URL` (the web service's public URL, or `http://${{web.RAILWAY_PRIVATE_DOMAIN}}:${{web.PORT}}`) and `JOBS_SECRET=${{web.JOBS_SECRET}}`. Replace `web` with the web service's name.

| Job                | Runs (Beirut)          | Does                                                                                    |
| ------------------ | ---------------------- | --------------------------------------------------------------------------------------- |
| finalise-charges   | Hourly                 | PENDING charges older than 7 days with no open dispute become FINAL                     |
| low-balance-alerts | Hourly                 | WhatsApp at 20% of the last top-up left and at zero, once each per top-up               |
| budget-reset       | Every hour on the 1st  | Lift BUDGET pauses where the store can pay again                                        |
| christmas          | Hourly                 | Christmas offer edges: re-check store states; after it, grant postponed founding credit |
| expire-claims      | Daily 02:05            | ISSUED claims past their expiry become EXPIRED                                          |
| end-perks          | Daily 02:05            | Perks past their end date become ENDED                                                  |
| bot-export         | Daily 02:05            | The bots' CSVs (stats, members by source, stores) for the last 30 days                  |
| cleanup            | Daily 03:05            | Delete old phone verifications and expired sessions                                     |
| partner-earnings   | 2nd of the month 03:05 | Work out last month's partner earnings (rule 12)                                        |
| credit-expiry      | 1st of the month 04:05 | Expire credit older than 12 months (rule 10)                                            |

Each run is logged in `AuditLog` (`job.<name>`). To run one by hand, for example after a missed hour:

```bash
APP_URL=https://<your-app> JOBS_SECRET=<secret> npm run job -- partner-earnings
```

### WhatsApp

Loop sends WhatsApp through **Bird** (bird.com), in `lib/whatsapp/bird.ts`. (`lib/whatsapp/meta.ts` talks to Meta's Cloud API directly, if you ever switch: set `WHATSAPP_PROVIDER=meta`, see the comments in that file.)

There are two kinds of message:

- **Sign-in codes** (`auth_code`) use Bird's ready-made `bird_otp` template from Bird's shared WhatsApp number. Nothing to approve, no number to connect. This is enough to open sign-up.
- **Everything else** (claim codes, store alerts, top-ups, partner messages) uses Loop's own templates from Loop's own number. Until that number is connected, these sends are recorded as failed in the `Message` table; the app still shows claim codes on screen.

**Step 1: sign-in (do this first)**

1. In Bird: top up the organization's wallet (each message is paid from it).
2. Platform tools → **API keys** → create a key with the `whatsapp:write` scope. Copy it: it's shown once. It starts `bk_us1_` or `bk_eu1_`; the app picks the matching host.
3. On Railway's web service set `WHATSAPP_PROVIDER=bird` and `WHATSAPP_API_KEY=<the key>`.
4. Platform tools → **Webhooks** → add endpoint `https://<your-app>/api/whatsapp/webhook`, subscribed to `whatsapp.sent`, `whatsapp.delivered`, `whatsapp.read`, `whatsapp.failed` and `whatsapp.rejected`. Copy the signing secret (`whsec_…`, shown once) into `WHATSAPP_WEBHOOK_SECRET`. Use the endpoint's **Test** button: it should answer 200. Statuses feed the auto-accept of "wrong number" flags (rule 7).
5. Sign in at `/signin` with your own number.

**Step 2: Loop's own number and templates**

1. WhatsApp → Numbers → **Connect** a number that isn't on the WhatsApp app (or use coexistence for a WhatsApp Business app number) and follow Meta's signup. Set `WHATSAPP_FROM=+961…` to it.
2. WhatsApp → **Templates** → create the ten templates in [`docs/whatsapp-templates.md`](docs/whatsapp-templates.md), with exactly those names, texts and named variables. Submit each for Meta's review.
3. Optional: author your own **Authentication** template branded "Loop" and set `WHATSAPP_AUTH_TEMPLATE` to its name; until then `bird_otp` is used.

Numbers starting `+999` are never sent to, whatever the provider (`lib/whatsapp/test-numbers.ts`).

### Store photos

Photos are re-encoded to WebP (max 5 MB upload). Two options:

- **Railway volume (simplest).** On the web service: New → Volume, mount path `/data`; set `STORAGE_DIR=/data/uploads`. The app serves them at `/api/media/...`. Back the volume up along with the database.
- **Cloudflare R2 (scales better).** Create a bucket with a public `r2.dev` URL or a custom domain, and an API token with read/write on it. Set `STORAGE_BUCKET`, `STORAGE_KEY`, `STORAGE_SECRET`, `STORAGE_PUBLIC_URL` and `STORAGE_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.

Without either, photos go to `.uploads/` in the container and are lost on each deploy.

## Store sign-up

Every "Become a partner" button opens `/store/signup`: store name, category, WhatsApp number, an optional logo and an optional Instagram or website. "Create my store" saves the store straight away as `UNVERIFIED` (with the number, the time and the partner terms accepted), then sends the WhatsApp code; no owner is linked until the code is confirmed (`lib/stores/signup.ts`). The code screen has "Resend code" after 30 seconds and "Change number". A confirmed code makes the store `SETTING_UP` and opens the panel, which shows the four stages and the "not live yet" checklist until the store is approved; approval sends the page link on WhatsApp. Admin → **Store sign-ups** lists every sign-up as unverified, verified or live, with a CSV export. An introducer's code comes from their link (`/for-stores?ref=CODE`) or the "Have a partner code?" field.

## Links and campaigns

Admin → **Links** shows every shareable link: partner links (`/r/CODE`), member invite links (`/r/CODE`), shop links (`/join?shop=<slug>`) and Loop's own campaign links (`/go/<slug>`), with clicks, unique visitors, sign-ups, conversion, active members, paid leads and revenue for 7, 30, 90 days or all time. Click a link for its numbers per day. The rules live in `lib/links` (tests in `tests/rules/links.test.ts`).

- A click is one device (the `loop_device` cookie, no IP) visiting through a link. Link previews (WhatsApp, Instagram, ...) and repeat visits by the same device within 30 minutes don't count. Clicks started on Dec 9, 2026.
- Sign-ups are members who joined in the period through the link or its typed code. Conversion is visitors who clicked and then joined on the same device ÷ unique visitors. Revenue is the cash stores paid for those members' leads, to date, after refunds.
- A campaign link opens a Loop page (home, `/perks`, `/join`, `/for-stores`, `/earn` or a store page) marked `utm_source=loop`. The last campaign clicked in 30 days is saved on the member (`Member.campaignId`); it doesn't change rule 11 attribution.
- **API for bots (Grok):** Admin → Links → API access → **Make key** (shown once; only its hash is stored; revoke there). **Copy instructions for Grok** gives a brief to paste into the bot. The API is at `/api/v1` (GET it for the description) and takes `Authorization: Bearer <key>`: `GET/POST /api/v1/campaigns`, `GET /api/v1/campaigns/{slug}`, `POST /api/v1/campaigns/{slug}/archive`, `GET /api/v1/summary`. It sees campaign links in full and only totals for partner, member and shop links, never names or phone numbers. Campaigns it makes and stops are in the audit log as `api:<key name>`.

## Stats for the AI bots

Read-only business numbers, no personal data (`lib/bot/`). Set `BOT_STATS_KEY` on Railway
(`openssl rand -hex 32`); the bots send it as `Authorization: Bearer <key>`. Only `/api/bot/*`
accepts it, those routes only read, and each key gets 60 requests an hour.

- `GET /api/bot/stats?from=2026-12-01&to=2026-12-07&group_by=day|week` (default: the last 7 days,
  by day, Beirut time): sign-ups by source and verified/unverified, claims, stores, top-ups, funnel.
- `GET /api/bot/export/latest?file=stats.csv|members_by_source.csv|stores.csv`: the nightly CSVs
  (job `bot-export`, 02:00 Beirut, last 30 full days), kept 14 days in the database.

Sources: a link like `/join?src=ig_bio` (or any page with `?src=`, kept 30 days in a cookie) saves
`ig_bio` on the sign-up row and the member; no tag is `unknown`. "Unverified" counts numbers that
tapped the button on `/join` (MemberSignup) and never became members.

**Viewers** are a read-only admin role: overview, stores and store sign-ups, with no forms, no
owner numbers and no exports. Two kinds, both added in Admin → Settings → Viewers:

- a person: their WhatsApp number; they sign in at `/signin` with a code;
- a bot: a username; it signs in at `/signin/viewer` with a password, shown once when made or
  reset (New password). Only the scrypt hash is kept. A password only ever works for an account
  whose sole role is VIEWER; 10 wrong tries in an hour lock the username.

To make the first bot viewer without opening the admin, run `npm run viewer:hash` on your machine,
keep the password it prints, and set `BOT_VIEWER_LOGIN` and `BOT_VIEWER_PASSWORD_HASH` on Railway.
The next deploy creates that account if it doesn't exist (it never changes an existing one); then
remove both variables.

## Agent API (stores from DMs, promoter codes)

Loop's agents can create stores from the pack a store sent by DM, check pending stores against
Loop's qualification list, and make promoter codes (`lib/agents/`, tests in
`tests/rules/agents.test.ts`). Make a key in Admin → Links → API access with **Opens: Agent API**
(shown once, only its hash is kept, one per agent, revoke there). It opens only `/api/agent/*`;
a links key, the stats key or no key gets 401. 60 requests an hour per key; every call is in the
**Agent API log** on the Links page. `GET /api/agent` (with the key) describes the endpoints.

- `POST /api/agent/stores` creates the store and its owner's account for the store's WhatsApp
  number (Loop sets it up on the owner's behalf; they sign in at `/signin` with that number any
  time). A complete store goes straight into the Review queue; one missing a step waits in
  Setting up. It shows in Admin → Stores either way, tagged "Created by agent". Same name, slug,
  Instagram or WhatsApp number as an existing store returns that store instead. A field like
  `status` or `live` is refused: agents never publish. `/store/signup` with that number is told
  to sign in instead.
- Approving it in the Review queue (or **Publish** on its admin page) takes it live like any
  store, and the store hears it on WhatsApp.
- `GET /api/agent/stores?status=pending`, `GET /api/agent/stores/{id}`,
  `GET /api/agent/stores/criteria` (the checklist from Admin → Settings → Store qualifications),
  `POST /api/agent/stores/{id}/review` with `qualified` / `not_qualified`, the checklist and a
  reason. Qualified shows as "Agent-confirmed, awaiting publish"; it never publishes.
- `POST /api/agent/promoters` (`instagram`, `display_name`, optional `code`) makes an approved
  creator partner with the default share, or returns the code that handle already has. Links:
  `/r/<code>` (counts clicks, keeps the code 30 days) and `/join?ref=<code>`. Pausing the partner
  in Admin → Partners stops new sign-ups being credited to it.

## Monitoring

**Admin → Activity** (`/admin/activity`) shows:

- server errors from the last 30 days, caught by `instrumentation.ts` (also printed as JSON lines in Railway's logs);
- WhatsApp sends that failed (Bird's reason is in the web service's logs: search for "send failed");
- each scheduled job's last run, marked **Late** when an hourly job hasn't run for 2 hours or a daily one for 26, and **Failing** when its last run threw;
- the audit log: every admin write, store action and job run, filterable by area and target.

## Before launch

Done: Railway project, database, web app and hourly cron; Bird sign-in codes; error monitoring and audit log review (Admin → Activity); the launch run-through test.

Still needing your accounts or real phones (milestone 10):

- Replace the Bird API key that was shared in chat, then connect Loop's own WhatsApp number (`WHATSAPP_FROM`) and get the ten templates in `docs/whatsapp-templates.md` approved.
- Postgres backups: Railway → Postgres → Backups (needs the Pro plan), and a backup of the `loop-volume` volume that holds store photos.
- Privacy policy and terms (`/privacy`, `/terms`) reviewed by a lawyer: the current text is a draft.
- The launch run-through on production with real phones: a store signs up, gets approved, tops up; a member joins through a partner link, claims, opts in; the store validates; the partner sees the earning after month end.

## Project layout

```text
app/
  page.tsx perks/ s/ public pages: home, perks, store pages, for-stores, earn, privacy, terms
  signin/ join/      WhatsApp-code sign-in and member sign-up
  me/                member card, codes, consents
  store/             store sign-up and the store panel (setup, page, perks, validate, leads, balance)
  partner/           partner dashboard
  admin/             review, payments, flags, stores, members, partners, settings
  actions/           server actions per area (thin: they call lib/)
  api/               health, jobs, media, store lead CSV, member export, WhatsApp webhook
  r/[code]           partner and invite links
components/          shared UI (forms, shells, cards)
lib/                 every business rule, one function each, in a transaction
  auth/ whatsapp/    sessions, codes, providers and templates
  ledger/            charges, refunds, balances, top-ups, store pauses
  claims/ codes/     claiming and validating perks
  attribution/       sign-up sources and referral codes
  partners/          applications, terms, earnings, payouts
  stores/ perks/     store setup, content, review edits, leads
  review/ admin/     admin review queue and admin actions
  members/           consents, privacy export and deletion
  disputes/ jobs/    lead flags; scheduled jobs
prisma/              schema, migrations, seed
scripts/             admin:grant, call-job (cron)
tests/rules/         one file per group of spec rules
public/brand/        Loop logos and icon
docs/                spec, plan, seed notes
```
