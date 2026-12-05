-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "deviceId" TEXT;

-- AlterTable
ALTER TABLE "Perk" ADD COLUMN     "pendingJson" JSONB;

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "introducerCode" TEXT;
