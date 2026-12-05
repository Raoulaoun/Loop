import { execSync } from "node:child_process";
import { Client } from "pg";

// Recreate the test database schema from the migrations once per test run.
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://loop:loop@localhost:5432/loop_test";
  if (!/test/.test(url))
    throw new Error(`Refusing to reset a database whose URL doesn't mention "test": ${url}`);
  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
  await client.end();
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
}
