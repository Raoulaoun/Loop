# Loop

Loop is a free discount membership for Lebanon. Stores pay per opted-in lead. This repository holds one Next.js app with four areas: the member site, the store panel, the partner area and admin.

- Build spec (source of truth): [`docs/loop-build-spec.md`](docs/loop-build-spec.md)
- Business plan: [`docs/loop-plan.md`](docs/loop-plan.md)
- Seed data and how it departs from the canvas: [`docs/seed-data.md`](docs/seed-data.md)
- Designs: the [Loop website canvas](https://claude.ai/artifact/NZxMh2m1mdhaANyXz1jFUp) and the [Loop logo](https://claude.ai/artifact/SDkd92UHSDBjVKdKtTdmSJ)

**Status:** milestone 1 (Foundation) is done.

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

## Scripts

| Command                                   | Does                                                                                           |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `npm run dev`                             | Development server                                                                             |
| `npm run build` / `npm start`             | Production build and server                                                                    |
| `npm run lint`                            | ESLint                                                                                         |
| `npm run format` / `npm run format:check` | Prettier, including Tailwind class order                                                       |
| `npm run typecheck`                       | Generates Next route types, then runs `tsc`                                                    |
| `npm test`                                | Vitest (tests arrive with the business rules, from milestone 4)                                |
| `npm run db:migrate`                      | Create and apply a migration after changing `prisma/schema.prisma` (development only)          |
| `npm run db:deploy`                       | Apply existing migrations (production; Railway runs it before each deploy)                     |
| `npm run db:seed`                         | Wipe the database and load the sample data. Refuses to run if any user has a real phone number |
| `npm run db:studio`                       | Browse the database in Prisma Studio                                                           |

## Changing the database

1. Edit `prisma/schema.prisma`.
2. Run `npm run db:migrate -- --name what_changed`. This writes `prisma/migrations/<timestamp>_what_changed/migration.sql` and applies it.
3. Commit the migration folder with the schema change.
4. On deploy, Railway applies it with `prisma migrate deploy`.

The generated client lives in `lib/generated/prisma/` and is not committed. `npm install` regenerates it, and so does `npx prisma generate`.

## Deploy on Railway

### One-time setup

1. **Create a project.** In Railway: New Project → Deploy from GitHub repo → `raoulaoun/loop`. This creates the web service. Railway reads `railway.json` from the repo, which sets the build command, runs migrations before each deploy, sets the start command and the health check on `/api/health`.
2. **Add the database.** In the same project: New → Database → PostgreSQL. Keep the service name `Postgres`. Under Settings → Backups, turn on backups (this needs a paid plan).
3. **Set variables on the web service.** Under Variables:

   | Name                                                                    | Value now                               | Notes                                                |
   | ----------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------- |
   | `DATABASE_URL`                                                          | `${{Postgres.DATABASE_URL}}`            | Reference variable; Railway fills in the private URL |
   | `SESSION_SECRET`                                                        | 48+ random characters                   | `openssl rand -base64 48`. Used from milestone 2     |
   | `JOBS_SECRET`                                                           | 48+ random characters                   | `openssl rand -base64 48`. Used from milestone 5     |
   | `WHATSAPP_PROVIDER`                                                     | `dev`                                   | Switch to the real provider in milestone 10          |
   | `APP_URL`                                                               | `https://<your-service>.up.railway.app` | Your custom domain later                             |
   | `TZ`                                                                    | `Asia/Beirut`                           |                                                      |
   | `WHATSAPP_API_URL`, `WHATSAPP_API_KEY`, `WHATSAPP_WEBHOOK_SECRET`       | leave empty                             | Needed in milestone 2 or 10                          |
   | `STORAGE_BUCKET`, `STORAGE_KEY`, `STORAGE_SECRET`, `STORAGE_PUBLIC_URL` | leave empty                             | Needed in milestone 6                                |

   Don't set `PORT`: Railway provides it, and `next start` uses it.

4. **Get a URL.** Under the web service's Settings → Networking, click Generate Domain.
5. **Check the config.** Under Settings → Deploy, confirm that the Pre-deploy Command shows `npm run db:deploy`. If it's empty, type it in: the config file couldn't be checked against Railway's current docs from the build environment.

### Each deploy

Railway redeploys on every push to the connected branch. Each deploy builds with `npm run build`, runs `npm run db:deploy` (migrations) and starts with `npm start`. The deploy goes live only after `/api/health` returns 200, which means the app can reach the database.

### Seeding the Railway database

Do this only on a database meant for testing. The seed wipes everything, and it refuses to run once any real user exists. Use the Postgres service's public URL (Postgres → Variables → `DATABASE_PUBLIC_URL`) from your own machine:

```bash
DATABASE_URL="<DATABASE_PUBLIC_URL>" npm run db:seed
```

### Making yourself admin

The seed's admin user is on a test number, so nothing is ever sent to it. Once sign-in exists (milestone 2), sign in with your real number, then grant the admin role in Railway's database query tab:

```sql
UPDATE "User" SET roles = array_append(roles, 'ADMIN') WHERE phone = '+961XXXXXXXX' AND NOT ('ADMIN' = ANY(roles));
```

### Scheduled jobs (later)

The jobs in the spec's "Scheduled jobs" table run as Railway cron services that call `/api/jobs/*` with `JOBS_SECRET`. They are added in milestones 5, 9 and 10.

## Project layout

```text
app/                 Next.js routes; route groups (public), (member), (store), (partner), (admin) arrive per milestone
  api/health/        GET /api/health: database check for Railway
lib/
  db.ts              Prisma client
  settings.ts        Setting keys, shapes and defaults
  auth/              sessions, roles, guards (milestone 2)
  whatsapp/          provider interface and templates (milestone 2); test-number guard
  ledger/            charge, refund, balance, finalise (milestone 5)
  attribution/       codes, sources, partner earnings (milestones 3 and 9)
  codes/             claim code generator (milestone 4)
  generated/prisma/  generated Prisma client (not committed)
prisma/
  schema.prisma      database schema
  migrations/        SQL migrations
  seed.ts            sample data
jobs/                cron entry points (later milestones)
public/brand/        Loop logos and icon
docs/                spec, plan, seed notes
```
