import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import { AppError, failure } from "@/lib/errors";

/** State returned by every form's server action, shown by <ActionForm>. */
export type FormState = {
  status: "idle" | "ok" | "error";
  message?: string;
  fields?: Record<string, string>;
  data?: Record<string, unknown>;
};
export const IDLE: FormState = { status: "idle" };

/** Run an action body; AppErrors become an error state, redirects pass through. */
export async function attempt(fn: () => Promise<FormState | void>): Promise<FormState> {
  try {
    return (await fn()) ?? { status: "ok" };
  } catch (e) {
    unstable_rethrow(e);
    const f = failure(e);
    return { status: "error", message: f.message, fields: f.fields };
  }
}

/** Parse FormData with a Zod schema; field errors come back to the form. */
export function parseForm<S extends z.ZodType>(schema: S, form: FormData): z.infer<S> {
  const raw: Record<string, unknown> = {};
  for (const [k, v] of form.entries()) {
    if (k.startsWith("$ACTION")) continue;
    if (k in raw) raw[k] = ([] as unknown[]).concat(raw[k], v);
    else raw[k] = v;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fields[key] ??= issue.message;
    }
    throw new AppError("INVALID_INPUT", undefined, { fields });
  }
  return parsed.data;
}

/** The visitor's IP, for rate limits. */
export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}
