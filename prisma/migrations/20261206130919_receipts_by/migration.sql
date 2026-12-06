-- CreateEnum
CREATE TYPE "ReceiptChannel" AS ENUM ('WHATSAPP', 'EMAIL');

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "receiptsBy" "ReceiptChannel" NOT NULL DEFAULT 'WHATSAPP';
