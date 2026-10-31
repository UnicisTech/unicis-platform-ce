-- CreateTable
CREATE TABLE "CompliancePortalCertificate" (
    "id" TEXT NOT NULL,
    "frameworkId" TEXT NOT NULL,
    "filename" VARCHAR(200) NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedBy" TEXT,

    CONSTRAINT "CompliancePortalCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CompliancePortalCertificate_frameworkId_key" ON "CompliancePortalCertificate"("frameworkId");

-- AddForeignKey
ALTER TABLE "CompliancePortalCertificate" ADD CONSTRAINT "CompliancePortalCertificate_frameworkId_fkey" FOREIGN KEY ("frameworkId") REFERENCES "CompliancePortalFramework"("id") ON DELETE CASCADE ON UPDATE CASCADE;
