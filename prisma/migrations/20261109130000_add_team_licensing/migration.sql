-- CreateEnum
CREATE TYPE "LicenseSource" AS ENUM ('ONLINE', 'OFFLINE');

-- CreateEnum
CREATE TYPE "LicenseVerificationStatus" AS ENUM ('UNVERIFIED', 'VERIFIED', 'INVALID', 'REVOKED', 'EXPIRED', 'CLOCK_ERROR');

-- CreateTable
CREATE TABLE "TeamLicense" (
    "teamId" TEXT NOT NULL,
    "source" "LicenseSource" NOT NULL,
    "keyCiphertext" TEXT,
    "verifiedToken" TEXT NOT NULL,
    "verifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "lastAuthoritativeStatus" "LicenseVerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "refreshUnavailable" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "TeamLicense_pkey" PRIMARY KEY ("teamId")
);

-- CreateIndex
CREATE INDEX "TeamLicense_source_lastAuthoritativeStatus_verifiedAt_idx" ON "TeamLicense"("source", "lastAuthoritativeStatus", "verifiedAt");

-- AddForeignKey
ALTER TABLE "TeamLicense" ADD CONSTRAINT "TeamLicense_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Claims are authenticated from the encrypted proof rather than cached columns.
ALTER TABLE "TeamLicense"
    ADD CONSTRAINT "TeamLicense_version_check" CHECK ("version" > 0),
    ADD CONSTRAINT "TeamLicense_source_key_check" CHECK (
        ("source" = 'ONLINE' AND "keyCiphertext" IS NOT NULL)
        OR ("source" = 'OFFLINE' AND "keyCiphertext" IS NULL)
    );
