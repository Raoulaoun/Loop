-- AlterEnum
ALTER TYPE "StoreStatus" ADD VALUE 'UNVERIFIED';

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "signupPhone" TEXT,
ADD COLUMN     "termsAcceptedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ALTER COLUMN "sellType" DROP NOT NULL;

-- Stores made before this change signed up with a confirmed number and ticked the partner terms.
UPDATE "Store" s SET "verifiedAt" = s."createdAt", "termsAcceptedAt" = s."createdAt",
  "signupPhone" = (SELECT u.phone FROM "StoreUser" su JOIN "User" u ON u.id = su."userId"
                   WHERE su."storeId" = s.id AND su.role = 'STORE_OWNER' LIMIT 1);

CREATE INDEX "Store_signupPhone_idx" ON "Store"("signupPhone");
