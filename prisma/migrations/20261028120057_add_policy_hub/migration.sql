-- CreateEnum
CREATE TYPE "DocumentationStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "DocumentationVisibility" AS ENUM ('PRIVATE', 'PUBLIC');

-- CreateEnum
CREATE TYPE "DocumentationType" AS ENUM ('POLICY', 'PROCEDURE', 'PROCESS', 'PLAN', 'REGISTER', 'RECORD', 'REPORT', 'TEMPLATE');

-- CreateEnum
CREATE TYPE "DocumentationClassification" AS ENUM ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "RevisionStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'CHANGE_REQUESTED', 'VALIDATED', 'PUBLISHED', 'DEPRECATED');

-- CreateEnum
CREATE TYPE "RevisionKind" AS ENUM ('MINOR', 'MAJOR');

-- CreateEnum
CREATE TYPE "DocumentationLinkType" AS ENUM ('REFERENCE', 'APPROVAL', 'REVIEW');

-- CreateEnum
CREATE TYPE "DocumentationRole" AS ENUM ('APPROVER', 'AUDITOR');

-- CreateEnum
CREATE TYPE "ApprovalDecision" AS ENUM ('APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReviewOutcome" AS ENUM ('NO_CHANGE', 'CHANGE_NEEDED');

-- CreateEnum
CREATE TYPE "ShareMode" AS ENUM ('OPEN', 'ROSTER');

-- CreateEnum
CREATE TYPE "AcknowledgementSource" AS ENUM ('LINK_OPEN', 'LINK_ROSTER', 'IN_APP');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'DOC_APPROVAL_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_APPROVAL_PENDING';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_APPROVAL_DECIDED';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_VALIDATED';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_MAJOR_PUBLISHED';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_MINOR_PUBLISHED';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_REVIEW_DUE';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_REVIEW_COMPLETED';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_DEPRECATED';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_LINKED_TO_TASK';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_SHARE_EXPIRING';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_ROSTER_COMPLETED';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_ACK_CONFIRMED';
ALTER TYPE "NotificationType" ADD VALUE 'DOC_ACK_PENDING';

-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "documentationRevisionId" TEXT,
ADD COLUMN     "sha256" TEXT,
ALTER COLUMN "taskId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Documentation" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL DEFAULT '',
    "type" "DocumentationType" NOT NULL DEFAULT 'POLICY',
    "classification" "DocumentationClassification" NOT NULL DEFAULT 'INTERNAL',
    "language" TEXT NOT NULL DEFAULT 'en',
    "visibility" "DocumentationVisibility" NOT NULL DEFAULT 'PRIVATE',
    "status" "DocumentationStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "reviewDate" TIMESTAMPTZ,
    "reviewCycle" TEXT,
    "ownerId" TEXT,
    "notifyOnMinor" BOOLEAN NOT NULL DEFAULT false,
    "noticeAudience" TEXT NOT NULL DEFAULT 'ALL',
    "archivedAt" TIMESTAMPTZ,
    "teamId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "Documentation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentationRevision" (
    "id" TEXT NOT NULL,
    "documentationId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "kind" "RevisionKind" NOT NULL DEFAULT 'MINOR',
    "status" "RevisionStatus" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "changelog" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedById" TEXT,
    "publishedAt" TIMESTAMPTZ,

    CONSTRAINT "DocumentationRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentationTask" (
    "id" TEXT NOT NULL,
    "documentationId" TEXT NOT NULL,
    "taskId" INTEGER NOT NULL,
    "linkType" "DocumentationLinkType" NOT NULL DEFAULT 'REFERENCE',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentationTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentationApprover" (
    "id" TEXT NOT NULL,
    "documentationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "DocumentationRole" NOT NULL DEFAULT 'APPROVER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentationApprover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentationApproval" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "decision" "ApprovalDecision" NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentationApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentationReview" (
    "id" TEXT NOT NULL,
    "documentationId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "reviewedById" TEXT NOT NULL,
    "outcome" "ReviewOutcome" NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "taskId" INTEGER,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentationReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentationShareLink" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "documentationId" TEXT NOT NULL,
    "mode" "ShareMode" NOT NULL,
    "revisionId" TEXT,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ,
    "revokedAt" TIMESTAMPTZ,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentationShareLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentationRecipient" (
    "id" TEXT NOT NULL,
    "shareLinkId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedAt" TIMESTAMP(3),
    "reminderCount" INTEGER NOT NULL DEFAULT 0,
    "lastReminderAt" TIMESTAMP(3),
    "anonymizedAt" TIMESTAMP(3),

    CONSTRAINT "DocumentationRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentationAcknowledgement" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "shareLinkId" TEXT,
    "recipientId" TEXT,
    "userId" TEXT,
    "source" "AcknowledgementSource" NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "consentText" TEXT NOT NULL,
    "consentLocale" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMPTZ,
    "confirmExpiresAt" TIMESTAMPTZ,
    "ip" TEXT,
    "userAgent" TEXT,
    "confirmTokenHash" TEXT,
    "anonymizedAt" TIMESTAMPTZ,

    CONSTRAINT "DocumentationAcknowledgement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentationControl" (
    "id" TEXT NOT NULL,
    "documentationId" TEXT NOT NULL,
    "framework" TEXT NOT NULL,
    "controlId" TEXT NOT NULL,

    CONSTRAINT "DocumentationControl_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentationSettings" (
    "teamId" TEXT NOT NULL,
    "requireMinorApproval" BOOLEAN NOT NULL DEFAULT false,
    "segregationOfDuties" BOOLEAN NOT NULL DEFAULT true,
    "retentionYears" INTEGER NOT NULL DEFAULT 3,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentationSettings_pkey" PRIMARY KEY ("teamId")
);

-- CreateTable
CREATE TABLE "DocumentationAuditEvent" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "documentationId" TEXT,
    "revisionId" TEXT,
    "actorId" TEXT,
    "actorName" TEXT,
    "action" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentationAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Documentation_teamId_idx" ON "Documentation"("teamId");

-- CreateIndex
CREATE INDEX "Documentation_teamId_status_idx" ON "Documentation"("teamId", "status");

-- CreateIndex
CREATE INDEX "Documentation_teamId_reviewDate_idx" ON "Documentation"("teamId", "reviewDate");

-- CreateIndex
CREATE UNIQUE INDEX "Documentation_teamId_slug_key" ON "Documentation"("teamId", "slug");

-- CreateIndex
CREATE INDEX "DocumentationRevision_documentationId_status_idx" ON "DocumentationRevision"("documentationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentationRevision_documentationId_versionNumber_key" ON "DocumentationRevision"("documentationId", "versionNumber");

-- CreateIndex
CREATE INDEX "DocumentationTask_documentationId_idx" ON "DocumentationTask"("documentationId");

-- CreateIndex
CREATE INDEX "DocumentationTask_taskId_idx" ON "DocumentationTask"("taskId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentationTask_documentationId_taskId_linkType_key" ON "DocumentationTask"("documentationId", "taskId", "linkType");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentationApprover_documentationId_userId_role_key" ON "DocumentationApprover"("documentationId", "userId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentationApproval_revisionId_userId_key" ON "DocumentationApproval"("revisionId", "userId");

-- CreateIndex
CREATE INDEX "DocumentationReview_documentationId_idx" ON "DocumentationReview"("documentationId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentationShareLink_tokenHash_key" ON "DocumentationShareLink"("tokenHash");

-- CreateIndex
CREATE INDEX "DocumentationShareLink_teamId_documentationId_idx" ON "DocumentationShareLink"("teamId", "documentationId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentationRecipient_tokenHash_key" ON "DocumentationRecipient"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentationRecipient_shareLinkId_email_key" ON "DocumentationRecipient"("shareLinkId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentationAcknowledgement_confirmTokenHash_key" ON "DocumentationAcknowledgement"("confirmTokenHash");

-- CreateIndex
CREATE INDEX "DocumentationAcknowledgement_teamId_revisionId_idx" ON "DocumentationAcknowledgement"("teamId", "revisionId");

-- CreateIndex
CREATE INDEX "DocumentationAcknowledgement_email_idx" ON "DocumentationAcknowledgement"("email");

-- CreateIndex
CREATE INDEX "DocumentationAcknowledgement_userId_idx" ON "DocumentationAcknowledgement"("userId");

-- CreateIndex
CREATE INDEX "DocumentationControl_framework_controlId_idx" ON "DocumentationControl"("framework", "controlId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentationControl_documentationId_framework_controlId_key" ON "DocumentationControl"("documentationId", "framework", "controlId");

-- CreateIndex
CREATE INDEX "DocumentationAuditEvent_teamId_documentationId_idx" ON "DocumentationAuditEvent"("teamId", "documentationId");

-- CreateIndex
CREATE INDEX "DocumentationAuditEvent_teamId_createdAt_idx" ON "DocumentationAuditEvent"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "Attachment_documentationRevisionId_idx" ON "Attachment"("documentationRevisionId");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_documentationRevisionId_fkey" FOREIGN KEY ("documentationRevisionId") REFERENCES "DocumentationRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Documentation" ADD CONSTRAINT "Documentation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationRevision" ADD CONSTRAINT "DocumentationRevision_documentationId_fkey" FOREIGN KEY ("documentationId") REFERENCES "Documentation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationTask" ADD CONSTRAINT "DocumentationTask_documentationId_fkey" FOREIGN KEY ("documentationId") REFERENCES "Documentation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationTask" ADD CONSTRAINT "DocumentationTask_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationApprover" ADD CONSTRAINT "DocumentationApprover_documentationId_fkey" FOREIGN KEY ("documentationId") REFERENCES "Documentation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationApproval" ADD CONSTRAINT "DocumentationApproval_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "DocumentationRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationReview" ADD CONSTRAINT "DocumentationReview_documentationId_fkey" FOREIGN KEY ("documentationId") REFERENCES "Documentation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationReview" ADD CONSTRAINT "DocumentationReview_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "DocumentationRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationShareLink" ADD CONSTRAINT "DocumentationShareLink_documentationId_fkey" FOREIGN KEY ("documentationId") REFERENCES "Documentation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationRecipient" ADD CONSTRAINT "DocumentationRecipient_shareLinkId_fkey" FOREIGN KEY ("shareLinkId") REFERENCES "DocumentationShareLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationAcknowledgement" ADD CONSTRAINT "DocumentationAcknowledgement_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "DocumentationRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationControl" ADD CONSTRAINT "DocumentationControl_documentationId_fkey" FOREIGN KEY ("documentationId") REFERENCES "Documentation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentationSettings" ADD CONSTRAINT "DocumentationSettings_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
