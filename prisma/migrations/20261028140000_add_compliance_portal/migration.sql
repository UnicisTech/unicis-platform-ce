-- CreateEnum
CREATE TYPE "PortalExclusionKind" AS ENUM ('SUBPROCESSOR', 'POLICY');

-- CreateTable
CREATE TABLE "CompliancePortal" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "portalSlug" TEXT NOT NULL,
    "enabledAt" TIMESTAMPTZ,
    "enabledById" TEXT,
    "showSubprocessors" BOOLEAN NOT NULL DEFAULT true,
    "showControlStatus" BOOLEAN NOT NULL DEFAULT true,
    "showPolicies" BOOLEAN NOT NULL DEFAULT true,
    "contactEmail" TEXT,
    "introText" VARCHAR(500),
    "frameworkKeys" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompliancePortal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompliancePortalExclusion" (
    "id" TEXT NOT NULL,
    "portalId" TEXT NOT NULL,
    "kind" "PortalExclusionKind" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,

    CONSTRAINT "CompliancePortalExclusion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompliancePortalSlugHistory" (
    "id" TEXT NOT NULL,
    "portalId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "retiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompliancePortalSlugHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompliancePortalAuditEvent" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT,
    "action" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompliancePortalAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CompliancePortal_teamId_key" ON "CompliancePortal"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "CompliancePortal_portalSlug_key" ON "CompliancePortal"("portalSlug");

-- CreateIndex
CREATE UNIQUE INDEX "CompliancePortalExclusion_portalId_kind_sourceId_key" ON "CompliancePortalExclusion"("portalId", "kind", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "CompliancePortalSlugHistory_slug_key" ON "CompliancePortalSlugHistory"("slug");

-- CreateIndex
CREATE INDEX "CompliancePortalAuditEvent_teamId_createdAt_idx" ON "CompliancePortalAuditEvent"("teamId", "createdAt");

-- AddForeignKey
ALTER TABLE "CompliancePortal" ADD CONSTRAINT "CompliancePortal_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompliancePortalExclusion" ADD CONSTRAINT "CompliancePortalExclusion_portalId_fkey" FOREIGN KEY ("portalId") REFERENCES "CompliancePortal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompliancePortalSlugHistory" ADD CONSTRAINT "CompliancePortalSlugHistory_portalId_fkey" FOREIGN KEY ("portalId") REFERENCES "CompliancePortal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

