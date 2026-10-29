-- CreateEnum
CREATE TYPE "PortalAssuranceStatus" AS ENUM ('CERTIFIED', 'AUDITED', 'SELF_ASSESSED', 'IN_PROGRESS');

-- AlterTable: the privacy section is opt-in, existing portals do not start publishing it
ALTER TABLE "CompliancePortal" ADD COLUMN "showPrivacy" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CompliancePortalFramework" (
    "id" TEXT NOT NULL,
    "portalId" TEXT NOT NULL,
    "frameworkKey" TEXT NOT NULL,
    "status" "PortalAssuranceStatus" NOT NULL DEFAULT 'SELF_ASSESSED',
    "body" VARCHAR(120),
    "scope" VARCHAR(300),
    "validUntil" TIMESTAMPTZ,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompliancePortalFramework_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CompliancePortalFramework_portalId_frameworkKey_key" ON "CompliancePortalFramework"("portalId", "frameworkKey");

-- AddForeignKey
ALTER TABLE "CompliancePortalFramework" ADD CONSTRAINT "CompliancePortalFramework_portalId_fkey" FOREIGN KEY ("portalId") REFERENCES "CompliancePortal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
