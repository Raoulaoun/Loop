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
CREATE TABLE "JoinStart" (
    "id" TEXT NOT NULL,
    "phoneHash" TEXT NOT NULL,
    "src" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JoinStart_pkey" PRIMARY KEY ("id")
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
CREATE INDEX "JoinStart_createdAt_idx" ON "JoinStart"("createdAt");

-- CreateIndex
CREATE INDEX "JoinStart_phoneHash_idx" ON "JoinStart"("phoneHash");

-- CreateIndex
CREATE INDEX "BotExport_file_createdAt_idx" ON "BotExport"("file", "createdAt");
