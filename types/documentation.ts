import type {
  AcknowledgementSource,
  ApprovalDecision,
  DocumentationClassification,
  DocumentationLinkType,
  DocumentationStatus,
  DocumentationType,
  DocumentationVisibility,
  RevisionKind,
  RevisionStatus,
  ShareMode,
} from '@/generated/enums';

export type DocumentationSummary = {
  id: string;
  slug: string;
  title: string;
  type: DocumentationType;
  classification: DocumentationClassification;
  status: DocumentationStatus;
  visibility: DocumentationVisibility;
  version: number;
  language: string;
  ownerId: string | null;
  ownerName: string | null;
  reviewDate: string | null;
  reviewCycle: string | null;
  reviewOverdue: boolean;
  linkedTaskCount: number;
  updatedAt: string;
  openRevisionStatus: RevisionStatus | null;
};

export type DocumentationListResponse = {
  items: DocumentationSummary[];
  total: number;
  page: number;
  pageSize: number;
  overdueCount: number;
};

export type DocumentationRevisionSummary = {
  id: string;
  versionNumber: number;
  kind: RevisionKind;
  status: RevisionStatus;
  title: string;
  changelog: string;
  createdById: string;
  createdByName: string | null;
  createdAt: string;
  publishedAt: string | null;
  contentHash: string;
};

export type DocumentationAttachmentInfo = {
  id: string;
  filename: string;
  url: string;
  sha256: string | null;
};

export type DocumentationRevisionDetails = DocumentationRevisionSummary & {
  content: string;
  attachments: DocumentationAttachmentInfo[];
  approvals: {
    userId: string;
    userName: string | null;
    decision: ApprovalDecision;
    comment: string;
    decidedAt: string;
  }[];
};

export type DocumentationApproverInfo = {
  userId: string;
  name: string | null;
  email: string | null;
  role: 'APPROVER' | 'AUDITOR';
};

export type DocumentationDetails = {
  id: string;
  slug: string;
  title: string;
  type: DocumentationType;
  classification: DocumentationClassification;
  status: DocumentationStatus;
  visibility: DocumentationVisibility;
  language: string;
  version: number;
  ownerId: string | null;
  ownerName: string | null;
  reviewDate: string | null;
  reviewCycle: string | null;
  reviewOverdue: boolean;
  notifyOnMinor: boolean;
  noticeAudience: string;
  createdAt: string;
  updatedAt: string;
  /** Revision shown by default: open one for editors, otherwise current. */
  currentRevision: DocumentationRevisionDetails | null;
  publishedRevision: DocumentationRevisionDetails | null;
  openRevision: DocumentationRevisionDetails | null;
  approvers: DocumentationApproverInfo[];
  viewer: {
    userId: string;
    role: string;
    canUsePaidFeatures: boolean;
    canEdit: boolean;
    canShare: boolean;
    canViewSharing: boolean;
    canViewAcknowledgements: boolean;
    /** Auditors review independently: they comment on linked tasks instead. */
    canAcknowledge: boolean;
    /** Only policies, procedures and processes are acknowledged. */
    acknowledgementApplies: boolean;
    isAssignedApprover: boolean;
    hasAcknowledgedCurrent: boolean;
    sharingEnabled: boolean;
  };
};

export type LinkedTaskInfo = {
  linkType: DocumentationLinkType;
  createdAt: string;
  task: {
    id: number;
    taskNumber: number;
    title: string;
    status: string;
    duedate: string | null;
  };
};

export type LinkedDocumentInfo = {
  linkType: DocumentationLinkType;
  documentation: {
    id: string;
    slug: string;
    title: string;
    type: DocumentationType;
    classification: DocumentationClassification;
    status: DocumentationStatus;
    version: number;
  };
};

export type ShareLinkInfo = {
  id: string;
  mode: ShareMode;
  revisionId: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  createdById: string;
  recipientCount: number;
  confirmedCount: number;
  /** Only returned once, at creation. */
  url?: string;
};

export type RecipientInfo = {
  id: string;
  name: string;
  email: string;
  invitedAt: string | null;
  reminderCount: number;
  confirmed: boolean;
};

export type AcknowledgementInfo = {
  id: string;
  revisionId: string;
  versionNumber: number;
  source: AcknowledgementSource;
  name: string;
  email: string;
  requestedAt: string;
  confirmedAt: string | null;
  ip: string | null;
  contentHash: string;
  anonymized: boolean;
};

export type AcknowledgementSummary = {
  items: AcknowledgementInfo[];
  total: number;
  confirmed: number;
  pending: number;
};

export type DocumentationApiError = { message: string; code?: string };
