ALTER TABLE "TeamLicense" ADD COLUMN "clockHighWaterAt" TIMESTAMPTZ(3);

-- Existing offline proofs keep their historical acceptance as the initial floor.
UPDATE "TeamLicense" SET "clockHighWaterAt" = "verifiedAt" WHERE "source" = 'OFFLINE';

ALTER TABLE "TeamLicense" ADD CONSTRAINT "TeamLicense_offline_clock_check"
    CHECK ("source" <> 'OFFLINE' OR
        ("clockHighWaterAt" IS NOT NULL AND "clockHighWaterAt" >= "verifiedAt"));
