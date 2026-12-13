-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'VIEWER';

-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "src" TEXT NOT NULL DEFAULT 'unknown';

-- CreateTable
CREATE TABLE "JoinVisit" (
    "id" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "src" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JoinVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BotExport" (
    "id" TEXT NOT NULL,
    "file" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BotExport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JoinVisit_createdAt_idx" ON "JoinVisit"("createdAt");

-- CreateIndex
CREATE INDEX "JoinVisit_visitorId_createdAt_idx" ON "JoinVisit"("visitorId", "createdAt");

-- CreateIndex
CREATE INDEX "BotExport_file_createdAt_idx" ON "BotExport"("file", "createdAt");

-- Backfill: members who joined through /join since sign-ups were saved get that sign-up's src.
-- Everyone else keeps the default, "unknown".
UPDATE "Member" m
SET "src" = s."src"
FROM (
  SELECT DISTINCT ON ("userId") "userId", "src"
  FROM "MemberSignup"
  WHERE "verifiedAt" IS NOT NULL AND "userId" IS NOT NULL AND "src" IS NOT NULL
  ORDER BY "userId", "verifiedAt" DESC
) s
WHERE s."userId" = m."userId";
