-- ?src= kept on store sign-ups (lib/stores/signup.ts). Stores from before read "unknown".
ALTER TABLE "Store" ADD COLUMN "src" TEXT NOT NULL DEFAULT 'unknown';
