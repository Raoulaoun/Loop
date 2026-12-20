-- AlterTable
ALTER TABLE "ApiKey" ADD COLUMN     "scope" TEXT NOT NULL DEFAULT 'links';

-- AlterTable
ALTER TABLE "Partner" ADD COLUMN     "createdBy" TEXT,
ADD COLUMN     "instagram" TEXT;

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "ownerConfirmedBy" TEXT;

-- CreateTable
CREATE TABLE "AgentIntake" (
    "storeId" TEXT NOT NULL,
    "apiKeyId" TEXT NOT NULL,
    "agent" TEXT NOT NULL,
    "dmSource" TEXT NOT NULL,
    "offerText" TEXT NOT NULL,
    "orderNote" TEXT,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentIntake_pkey" PRIMARY KEY ("storeId")
);

-- CreateTable
CREATE TABLE "AgentReview" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "apiKeyId" TEXT NOT NULL,
    "agent" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "checklist" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentCall" (
    "id" TEXT NOT NULL,
    "apiKeyId" TEXT NOT NULL,
    "agent" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "reason" TEXT,
    "target" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentReview_storeId_createdAt_idx" ON "AgentReview"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "AgentCall_createdAt_idx" ON "AgentCall"("createdAt");

-- CreateIndex
CREATE INDEX "AgentCall_apiKeyId_createdAt_idx" ON "AgentCall"("apiKeyId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Partner_instagram_key" ON "Partner"("instagram");

-- AddForeignKey
ALTER TABLE "AgentIntake" ADD CONSTRAINT "AgentIntake_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentReview" ADD CONSTRAINT "AgentReview_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

