// Give a phone number the ADMIN role: `npm run admin:grant -- 76157762`
// (Lebanese numbers without +961 are fine). Creates the user if they haven't
// signed in yet; they become verified the first time they sign in with a code.
// Point DATABASE_URL at the database you mean (Railway: the public URL).
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { normalizePhone } from "../lib/phone";

async function main() {
  const raw = process.argv[2];
  const phone = raw ? normalizePhone(raw) : null;
  if (!phone) {
    console.error("Usage: npm run admin:grant -- <phone>   e.g. 76157762 or +96176157762");
    process.exit(2);
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const user = await db.user.findUnique({ where: { phone } });
    if (user?.roles.includes("ADMIN")) {
      console.log(`${phone} is already an admin.`);
      return;
    }
    const saved = user
      ? await db.user.update({
          where: { id: user.id },
          data: { roles: { push: "ADMIN" }, blockedAt: null },
        })
      : await db.user.create({ data: { phone, roles: ["ADMIN"] } });
    await db.auditLog.create({
      data: {
        actorId: null,
        action: "user.grant_admin",
        target: `user:${saved.id}`,
        data: { via: "script" },
      },
    });
    console.log(`${phone} is now an admin. Sign in at /signin with this number.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
