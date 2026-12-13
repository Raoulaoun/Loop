-- CreateTable
CREATE TABLE "MemberSignup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "src" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),
    "userId" TEXT,

    CONSTRAINT "MemberSignup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberSignup_phone_createdAt_idx" ON "MemberSignup"("phone", "createdAt");

-- CreateIndex
CREATE INDEX "MemberSignup_ip_createdAt_idx" ON "MemberSignup"("ip", "createdAt");

-- CreateIndex
CREATE INDEX "MemberSignup_createdAt_idx" ON "MemberSignup"("createdAt");

-- AddForeignKey
ALTER TABLE "MemberSignup" ADD CONSTRAINT "MemberSignup_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
