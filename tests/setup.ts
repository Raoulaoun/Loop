import { afterAll, beforeEach, vi } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "./helpers";

// Keep the dev WhatsApp provider quiet in test output.
vi.spyOn(console, "info").mockImplementation(() => {});

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await db.$disconnect();
});
