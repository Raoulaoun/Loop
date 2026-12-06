// Before the run-through: forget earlier sign-in codes for test numbers (+999), so
// repeated runs on the same test database don't hit the hourly sign-in limits.
import { execFileSync } from "node:child_process";

export default function globalSetup() {
  execFileSync("npx", ["prisma", "db", "execute", "--stdin"], {
    input: `DELETE FROM "PhoneVerification" WHERE phone LIKE '+999%';`,
    stdio: ["pipe", "inherit", "inherit"],
  });
}
