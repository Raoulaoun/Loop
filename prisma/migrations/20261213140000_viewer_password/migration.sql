-- Password sign-in for viewer-only accounts (lib/auth/password.ts).
ALTER TABLE "User" ADD COLUMN "login" TEXT,
ADD COLUMN "passwordHash" TEXT;

CREATE UNIQUE INDEX "User_login_key" ON "User"("login");

CREATE TABLE "PasswordAttempt" (
    "id" TEXT NOT NULL,
    "login" TEXT NOT NULL,
    "ip" TEXT,
    "ok" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordAttempt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PasswordAttempt_login_createdAt_idx" ON "PasswordAttempt"("login", "createdAt");
CREATE INDEX "PasswordAttempt_ip_createdAt_idx" ON "PasswordAttempt"("ip", "createdAt");
