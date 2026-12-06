// Before the run-through: forget earlier sign-in codes for test numbers (+999), so
// repeated runs on the same test database don't hit the hourly sign-in limits.
// It also moves the Christmas free window into the past, so the run-through checks
// normal paid leads (and the partner's share) whatever today's date is.
import { execFileSync } from "node:child_process";

export default function globalSetup() {
  execFileSync("npx", ["prisma", "db", "execute", "--stdin"], {
    input: `DELETE FROM "PhoneVerification" WHERE phone LIKE '+999%';
      INSERT INTO "Setting" (key, value) VALUES ('christmasWindow', '{"firstDay":"2000-01-01","lastDay":"2000-01-02"}')
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;`,
    stdio: ["pipe", "inherit", "inherit"],
  });
}
