import type { Prisma } from "@/lib/generated/prisma/client";
import { db } from "@/lib/db";

/** A Prisma client inside a transaction. Rule functions take one so callers decide the boundary. */
export type Tx = Prisma.TransactionClient;

/** Run `fn` in a transaction (read committed; money paths lock the store row themselves). */
export function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(fn, { maxWait: 10_000, timeout: 20_000 });
}

/** Lock a store row for the rest of the transaction (SELECT … FOR UPDATE). */
export async function lockStore(tx: Tx, storeId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Store" WHERE id = ${storeId} FOR UPDATE`;
}
