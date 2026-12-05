import { audit } from "@/lib/audit";
import { AppError } from "@/lib/errors";
import { refreshStoreState } from "@/lib/ledger/store-state";
import { lockStore, transaction } from "@/lib/tx";
import { dispatch } from "@/lib/whatsapp";

/**
 * Balance page: monthly budget and lead alerts. Changing the budget re-checks
 * rule 6, so raising it lifts a BUDGET pause and lowering it can pause the store.
 */
export async function updateStoreSettings(
  storeId: string,
  input: { monthlyCapCents: number | null; alertsOn: boolean },
  userId: string,
  now = new Date(),
) {
  if (
    input.monthlyCapCents !== null &&
    (!Number.isInteger(input.monthlyCapCents) || input.monthlyCapCents <= 0)
  )
    throw new AppError("AMOUNT_INVALID");
  const ids = await transaction(async (tx) => {
    await lockStore(tx, storeId);
    const before = await tx.store.findUniqueOrThrow({ where: { id: storeId } });
    await tx.store.update({ where: { id: storeId }, data: input });
    if (before.monthlyCapCents !== input.monthlyCapCents)
      await audit(tx, userId, "store.budget", `store:${storeId}`, {
        from: before.monthlyCapCents,
        to: input.monthlyCapCents,
      });
    return refreshStoreState(tx, storeId, {
      now,
      resumeText: "your monthly budget has room again",
    });
  });
  await dispatch(ids);
}
