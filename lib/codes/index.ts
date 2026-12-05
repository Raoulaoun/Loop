import { randomInt } from "node:crypto";

// Rule 2: claim codes are "LOOP-" + 4 characters from this alphabet
// (no 0/O, 1/I/L, so codes read cleanly over the phone and at the till).
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

function randomFrom(alphabet: string, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[randomInt(0, alphabet.length)];
  return out;
}

export function newClaimCode(): string {
  return `LOOP-${randomFrom(CODE_ALPHABET, 4)}`;
}

/** Normalise what a store types: "loop 7k2m", "7K2M", "LOOP-7K2M" → "LOOP-7K2M". */
export function normalizeClaimCode(input: string): string {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = s.startsWith("LOOP") ? s.slice(4) : s;
  return `LOOP-${body}`;
}

/** A member's invite code: first name + 2 digits, e.g. MAYA24. */
export function newInviteCode(name: string): string {
  const base =
    name
      .normalize("NFKD")
      .replace(/[^A-Za-z]/g, " ")
      .trim()
      .split(/\s+/)[0]
      ?.toUpperCase()
      .slice(0, 8) || "LOOP";
  return `${base.length >= 2 ? base : "LOOP"}${randomInt(10, 100)}`;
}

/** Member number shown on the card: "1042 8813". */
export function newMemberNo(): string {
  return `${randomInt(1000, 10000)} ${String(randomInt(0, 10000)).padStart(4, "0")}`;
}

/** Top-up reference: "ST-" + store initials + 4 digits, e.g. ST-LC4821 for Lina's Closet. */
export function newTopupReference(storeName: string): string {
  const words = storeName
    .normalize("NFKD")
    .replace(/[^A-Za-z\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials = (
    words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? "ST").slice(0, 2)
  ).toUpperCase();
  return `ST-${initials.padEnd(2, "X")}${String(randomInt(0, 10000)).padStart(4, "0")}`;
}

/** Partner and invite codes: 3–20 letters/digits, uppercase. */
export function normalizePartnerCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidPartnerCode(code: string): boolean {
  return /^[A-Z0-9]{3,20}$/.test(code);
}

/** URL slug from a store name: "Lina's Closet" → "linas-closet". */
export function slugify(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "store"
  );
}

/**
 * Retry `create` with fresh codes until it doesn't hit a unique-constraint
 * collision (Prisma P2002). Used for claim codes, invite codes, references.
 */
export async function withUniqueRetry<T>(create: () => Promise<T>, attempts = 8): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await create();
    } catch (e) {
      if (i < attempts - 1 && (e as { code?: string })?.code === "P2002") continue;
      throw e;
    }
  }
}

/**
 * Inside a transaction a failed INSERT aborts the whole transaction, so codes
 * created there are checked first instead (`taken` looks the code up).
 */
export async function freshCode(
  generate: () => string,
  taken: (code: string) => Promise<boolean>,
  attempts = 20,
): Promise<string> {
  for (let i = 0; i < attempts; i++) {
    const code = generate();
    if (!(await taken(code))) return code;
  }
  throw new Error("Could not find a free code");
}
