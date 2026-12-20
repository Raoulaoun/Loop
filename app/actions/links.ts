"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt, parseForm, type FormState } from "@/lib/actions";
import { adminForAction } from "@/lib/auth/guards";
import { AppError } from "@/lib/errors";
import {
  archiveCampaign,
  campaignUrl,
  createApiKey,
  createCampaign,
  revokeApiKey,
} from "@/lib/links";

async function admin() {
  const a = await adminForAction();
  if (!a) throw new AppError("FORBIDDEN");
  return { adminId: a.id, label: `admin:${a.id}` };
}

export async function createCampaignAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const actor = await admin();
    const d = parseForm(
      z.object({
        name: z.string().trim().min(1, "Give the link a name."),
        slug: z.string().optional(),
        channel: z.string().optional(),
        target: z.string().optional(),
      }),
      form,
    );
    const c = await createCampaign(d, actor);
    revalidatePath("/admin/links");
    return {
      status: "ok",
      message: `Made ${campaignUrl(c.slug)}`,
      data: { url: campaignUrl(c.slug) },
    };
  });
}

export async function archiveCampaignAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const actor = await admin();
    await archiveCampaign(String(form.get("slug")), actor);
    revalidatePath("/admin/links", "layout");
    return { status: "ok", message: "Stopped. The link now opens the home page." };
  });
}

export async function createApiKeyAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { adminId } = await admin();
    const scope = form.get("scope") === "agent" ? "agent" : "links";
    const k = await createApiKey(String(form.get("name") ?? ""), adminId, scope);
    revalidatePath("/admin/links");
    return {
      status: "ok",
      message: `Key for ${k.name} made. Copy it now: it won't be shown again.`,
      data: { key: k.key },
    };
  });
}

export async function revokeApiKeyAction(_: FormState, form: FormData): Promise<FormState> {
  return attempt(async () => {
    const { adminId } = await admin();
    await revokeApiKey(String(form.get("id")), adminId);
    revalidatePath("/admin/links");
    return { status: "ok", message: "Key revoked. It stops working right away." };
  });
}
