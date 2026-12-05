import { audit } from "@/lib/audit";
import { AppError } from "@/lib/errors";
import type { Prisma } from "@/lib/generated/prisma/client";
import { getAllSettings, settingSchemas, type SettingKey } from "@/lib/settings";
import { transaction } from "@/lib/tx";

/** Save changed settings after validating each against its schema. One audit row per change. */
export async function saveSettings(values: Partial<Record<SettingKey, unknown>>, adminId: string) {
  return transaction(async (tx) => {
    const current = await getAllSettings(tx);
    let changed = 0;
    for (const [key, value] of Object.entries(values) as [SettingKey, unknown][]) {
      if (!(key in settingSchemas)) continue;
      const parsed = settingSchemas[key].safeParse(value);
      if (!parsed.success)
        throw new AppError("INVALID_INPUT", `Check the value for ${key}.`, {
          fields: { [key]: "Check this value." },
        });
      if (JSON.stringify(current[key]) === JSON.stringify(parsed.data)) continue;
      await tx.setting.upsert({
        where: { key },
        create: { key, value: parsed.data as Prisma.InputJsonValue },
        update: { value: parsed.data as Prisma.InputJsonValue },
      });
      await audit(tx, adminId, "setting.update", `setting:${key}`, {
        from: current[key] as Prisma.InputJsonValue,
        to: parsed.data as Prisma.InputJsonValue,
      });
      changed++;
    }
    return changed;
  });
}

/**
 * Add a category or change its name and default price per lead. Stores copy the
 * price when they sign up, so a new price applies to new stores; existing
 * stores keep theirs unless `applyToStores` is set.
 */
export async function saveCategory(
  input: { id?: string; name: string; leadPriceCents: number; applyToStores?: boolean },
  adminId: string,
) {
  const name = input.name.trim();
  if (!name) throw new AppError("INVALID_INPUT", "Add a name.");
  if (!Number.isInteger(input.leadPriceCents) || input.leadPriceCents <= 0)
    throw new AppError("AMOUNT_INVALID");
  return transaction(async (tx) => {
    const clash = await tx.category.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
        ...(input.id ? { NOT: { id: input.id } } : {}),
      },
    });
    if (clash) throw new AppError("INVALID_INPUT", "There's already a category with that name.");
    const before = input.id ? await tx.category.findUnique({ where: { id: input.id } }) : null;
    const cat = input.id
      ? await tx.category.update({
          where: { id: input.id },
          data: { name, leadPriceCents: input.leadPriceCents },
        })
      : await tx.category.create({ data: { name, leadPriceCents: input.leadPriceCents } });
    let stores = 0;
    if (input.applyToStores && input.id) {
      stores = (
        await tx.store.updateMany({
          where: { categoryId: input.id },
          data: { leadPriceCents: input.leadPriceCents },
        })
      ).count;
    }
    await audit(
      tx,
      adminId,
      input.id ? "category.update" : "category.create",
      `category:${cat.id}`,
      {
        from: before ? { name: before.name, leadPriceCents: before.leadPriceCents } : null,
        to: { name, leadPriceCents: input.leadPriceCents },
        storesRepriced: stores,
      },
    );
    return cat;
  });
}
