import { withErrorTracking } from '@/lib/error-tracking';
import type { Prisma } from '@/generated/client';
import { prisma } from '@/lib/prisma';
import { getCurrentPlan, subscriptions } from '@/lib/subscriptions';
import { getTeamCscIso } from '@/lib/properties';
import { ApiError } from '@/lib/errors';
import { generatePortalSlug, isPortalSlug } from '@/lib/compliance-portal/slug';
import {
  CertificateError,
  validateCertificate,
} from '@/lib/compliance-portal/certificate';
import { assertPortalView, type PortalView } from '@/lib/compliance-portal/dto';
import {
  projectSubprocessors,
  type RopaTaskInput,
} from '@/lib/compliance-portal/subprocessors';
import { processorKey } from '@/lib/compliance-portal/normalize';
import { projectControlStatus } from '@/lib/compliance-portal/control-status';
import { projectPolicies } from '@/lib/compliance-portal/policies';
import { projectPrivacy } from '@/lib/compliance-portal/privacy';
import {
  applyAssurance,
  type AssuranceRow,
} from '@/lib/compliance-portal/assurance';
import {
  getCachedView,
  purgeSlug,
  purgeTeam,
  setCachedView,
} from '@/lib/compliance-portal/cache';

export type PortalActor = { userId: string; name: string };

export const isPlanEntitled = (
  subscription: Parameters<typeof getCurrentPlan>[0]
) =>
  subscriptions[getCurrentPlan(subscription)].teamFeatures.compliancePortal ===
  true;

export const isTeamEntitled = async (teamId: string) =>
  isPlanEntitled(await prisma.subscription.findUnique({ where: { teamId } }));

const recordAudit = (
  teamId: string,
  actor: PortalActor | null,
  action: string,
  metadata: Record<string, unknown> = {},
  tx: Prisma.TransactionClient | typeof prisma = prisma
) =>
  tx.compliancePortalAuditEvent.create({
    data: {
      teamId,
      actorId: actor?.userId ?? null,
      actorName: actor?.name ?? null,
      action,
      metadata: metadata as Prisma.InputJsonValue,
    },
  });

/** Certificate metadata only: the file bytes are never loaded with the framework list. */
const CERT_META = {
  certificate: { select: { filename: true, size: true, uploadedAt: true } },
} as const;

export const getPortal = (teamId: string) =>
  prisma.compliancePortal.findUnique({
    where: { teamId },
    include: { exclusions: true, frameworks: { include: CERT_META } },
  });

/** Unique slug that is neither in use nor retired (retired slugs are never reused). */
const freshSlug = async (): Promise<string> => {
  for (let i = 0; i < 8; i++) {
    const slug = generatePortalSlug();
    const [used, retired] = await Promise.all([
      prisma.compliancePortal.findUnique({ where: { portalSlug: slug } }),
      prisma.compliancePortalSlugHistory.findUnique({ where: { slug } }),
    ]);
    if (!used && !retired) return slug;
  }
  throw new ApiError(500, 'Could not allocate a portal link');
};

export const getPortalSettingsView = async (teamId: string) => {
  const [portal, team, entitled] = await Promise.all([
    getPortal(teamId),
    prisma.team.findUnique({
      where: { id: teamId },
      select: { properties: true },
    }),
    isTeamEntitled(teamId),
  ]);
  const activatedFrameworks = getTeamCscIso(team?.properties);
  return {
    entitled,
    activatedFrameworks,
    portal: portal
      ? {
          enabled: portal.enabled,
          portalSlug: portal.portalSlug,
          enabledAt: portal.enabledAt?.toISOString() ?? null,
          showSubprocessors: portal.showSubprocessors,
          showControlStatus: portal.showControlStatus,
          showPolicies: portal.showPolicies,
          showPrivacy: portal.showPrivacy,
          contactEmail: portal.contactEmail,
          introText: portal.introText,
          frameworkKeys: portal.frameworkKeys,
          frameworks: portal.frameworks.map((f) => ({
            frameworkKey: f.frameworkKey,
            status: f.status,
            body: f.body,
            scope: f.scope,
            validUntil: f.validUntil?.toISOString() ?? null,
            certificate: f.certificate
              ? {
                  filename: f.certificate.filename,
                  size: f.certificate.size,
                  uploadedAt: f.certificate.uploadedAt.toISOString(),
                }
              : null,
          })),
          exclusions: portal.exclusions.map((e) => ({
            id: e.id,
            kind: e.kind,
            sourceId: e.sourceId,
          })),
        }
      : null,
  };
};

export type PortalSettingsInput = {
  showSubprocessors?: boolean;
  showControlStatus?: boolean;
  showPolicies?: boolean;
  showPrivacy?: boolean;
  contactEmail?: string | null;
  introText?: string | null;
  frameworkKeys?: string[];
};

const ensurePortal = async (teamId: string) => {
  const existing = await prisma.compliancePortal.findUnique({
    where: { teamId },
  });
  if (existing) return existing;
  return prisma.compliancePortal.create({
    data: { teamId, portalSlug: await freshSlug() },
  });
};

export const updatePortalSettings = async (
  teamId: string,
  actor: PortalActor,
  input: PortalSettingsInput
) => {
  const portal = await ensurePortal(teamId);
  const data: Prisma.CompliancePortalUpdateInput = {};

  if (input.showSubprocessors !== undefined)
    data.showSubprocessors = input.showSubprocessors;
  if (input.showControlStatus !== undefined)
    data.showControlStatus = input.showControlStatus;
  if (input.showPolicies !== undefined) data.showPolicies = input.showPolicies;
  if (input.showPrivacy !== undefined) data.showPrivacy = input.showPrivacy;
  if (input.contactEmail !== undefined)
    data.contactEmail = input.contactEmail || null;
  if (input.introText !== undefined) data.introText = input.introText || null;

  if (input.frameworkKeys !== undefined) {
    const team = await prisma.team.findUnique({
      where: { id: teamId },
      select: { properties: true },
    });
    const activated = new Set<string>(getTeamCscIso(team?.properties));
    const invalid = input.frameworkKeys.filter((k) => !activated.has(k));
    if (invalid.length) {
      throw new ApiError(400, 'Only frameworks activated in CSC can be shown');
    }
    data.frameworkKeys = [...new Set(input.frameworkKeys)];
  }

  await prisma.$transaction(async (tx) => {
    await tx.compliancePortal.update({ where: { id: portal.id }, data });
    await recordAudit(
      teamId,
      actor,
      'portal.settings_updated',
      {
        fields: Object.keys(input),
      },
      tx
    );
  });
  purgeTeam(teamId);
  return getPortalSettingsView(teamId);
};

export const setPortalEnabled = async (
  teamId: string,
  actor: PortalActor,
  enabled: boolean
) => {
  if (enabled && !(await isTeamEntitled(teamId))) {
    throw new ApiError(403, 'Compliance Portal requires a Premium plan');
  }
  const portal = await ensurePortal(teamId);
  await prisma.$transaction(async (tx) => {
    await tx.compliancePortal.update({
      where: { id: portal.id },
      data: enabled
        ? { enabled: true, enabledAt: new Date(), enabledById: actor.userId }
        : { enabled: false },
    });
    await recordAudit(
      teamId,
      actor,
      enabled ? 'portal.enabled' : 'portal.disabled',
      {},
      tx
    );
  });
  purgeSlug(portal.portalSlug);
  purgeTeam(teamId);
  return getPortalSettingsView(teamId);
};

export const regeneratePortalSlug = async (
  teamId: string,
  actor: PortalActor
) => {
  const portal = await ensurePortal(teamId);
  const next = await freshSlug();
  await prisma.$transaction(async (tx) => {
    await tx.compliancePortalSlugHistory.create({
      data: { portalId: portal.id, slug: portal.portalSlug },
    });
    await tx.compliancePortal.update({
      where: { id: portal.id },
      data: { portalSlug: next },
    });
    await recordAudit(teamId, actor, 'portal.slug_regenerated', {}, tx);
  });
  purgeSlug(portal.portalSlug);
  purgeTeam(teamId);
  return getPortalSettingsView(teamId);
};

export type FrameworkAssuranceInput = {
  frameworkKey: string;
  status: AssuranceRow['status'];
  body?: string | null;
  scope?: string | null;
  validUntil?: string | null;
};

/** Only frameworks currently selected for the portal can carry an assurance entry. */
export const setFrameworkAssurance = async (
  teamId: string,
  actor: PortalActor,
  input: FrameworkAssuranceInput
) => {
  const portal = await ensurePortal(teamId);
  if (!portal.frameworkKeys.includes(input.frameworkKey)) {
    throw new ApiError(400, 'Select the framework for the portal first');
  }
  const validUntil = input.validUntil ? new Date(input.validUntil) : null;
  if (validUntil && Number.isNaN(validUntil.getTime())) {
    throw new ApiError(400, 'Invalid validity date');
  }
  const data = {
    status: input.status,
    body: input.body?.trim() || null,
    scope: input.scope?.trim() || null,
    validUntil,
  };
  await prisma.$transaction(async (tx) => {
    await tx.compliancePortalFramework.upsert({
      where: {
        portalId_frameworkKey: {
          portalId: portal.id,
          frameworkKey: input.frameworkKey,
        },
      },
      create: {
        portalId: portal.id,
        frameworkKey: input.frameworkKey,
        ...data,
      },
      update: data,
    });
    await recordAudit(
      teamId,
      actor,
      'portal.framework_assurance_updated',
      { frameworkKey: input.frameworkKey, status: input.status },
      tx
    );
  });
  purgeSlug(portal.portalSlug);
  purgeTeam(teamId);
  return getPortalSettingsView(teamId);
};

export const clearFrameworkAssurance = async (
  teamId: string,
  actor: PortalActor,
  frameworkKey: string
) => {
  const portal = await ensurePortal(teamId);
  await prisma.$transaction(async (tx) => {
    await tx.compliancePortalFramework.deleteMany({
      where: { portalId: portal.id, frameworkKey },
    });
    await recordAudit(
      teamId,
      actor,
      'portal.framework_assurance_cleared',
      { frameworkKey },
      tx
    );
  });
  purgeSlug(portal.portalSlug);
  purgeTeam(teamId);
  return getPortalSettingsView(teamId);
};

export const addExclusion = async (
  teamId: string,
  actor: PortalActor,
  kind: 'SUBPROCESSOR' | 'POLICY',
  sourceId: string
) => {
  const portal = await ensurePortal(teamId);
  const id =
    kind === 'SUBPROCESSOR' ? processorKey(sourceId) || sourceId : sourceId;
  if (kind === 'POLICY') {
    const doc = await prisma.documentation.findFirst({
      where: { id, teamId },
      select: { id: true },
    });
    if (!doc) throw new ApiError(404, 'Policy not found');
  }
  await prisma.$transaction(async (tx) => {
    await tx.compliancePortalExclusion.upsert({
      where: {
        portalId_kind_sourceId: { portalId: portal.id, kind, sourceId: id },
      },
      create: {
        portalId: portal.id,
        kind,
        sourceId: id,
        createdById: actor.userId,
      },
      update: {},
    });
    await recordAudit(
      teamId,
      actor,
      'portal.exclusion_added',
      { kind, sourceId: id },
      tx
    );
  });
  purgeTeam(teamId);
  return getPortalSettingsView(teamId);
};

export const removeExclusion = async (
  teamId: string,
  actor: PortalActor,
  kind: 'SUBPROCESSOR' | 'POLICY',
  sourceId: string
) => {
  const portal = await ensurePortal(teamId);
  const id =
    kind === 'SUBPROCESSOR' ? processorKey(sourceId) || sourceId : sourceId;
  await prisma.$transaction(async (tx) => {
    await tx.compliancePortalExclusion.deleteMany({
      where: { portalId: portal.id, kind, sourceId: id },
    });
    await recordAudit(
      teamId,
      actor,
      'portal.exclusion_removed',
      { kind, sourceId: id },
      tx
    );
  });
  purgeTeam(teamId);
  return getPortalSettingsView(teamId);
};

const loadRopaTasks = async (teamId: string): Promise<RopaTaskInput[]> => {
  const tasks = await prisma.task.findMany({
    where: { teamId },
    select: { id: true, taskNumber: true, properties: true },
    orderBy: { taskNumber: 'asc' },
  });
  return tasks;
};

/** Admin-only helper for the settings page: all candidates and incomplete records. */
export const getExclusionCandidates = async (teamId: string) => {
  const [tasks, docs] = await Promise.all([
    loadRopaTasks(teamId),
    prisma.documentation.findMany({
      where: {
        teamId,
        type: 'POLICY',
        status: 'PUBLISHED',
        classification: 'PUBLIC',
      },
      select: { id: true, title: true, reviewDate: true },
      orderBy: { title: 'asc' },
    }),
  ]);
  const now = new Date();
  const { subprocessors, incomplete } = projectSubprocessors(tasks);
  return {
    subprocessors: subprocessors.map((s) => ({
      sourceId: processorKey(s.name),
      name: s.name,
    })),
    incomplete,
    policies: docs.map((d) => ({
      id: d.id,
      title: d.title,
      reviewOverdue: !!d.reviewDate && d.reviewDate < now,
    })),
  };
};

/**
 * The projection layer: reads the source modules and returns the single
 * allowlisted DTO. All queries are scoped by teamId.
 */
export const buildPortalView = async (
  portalId: string,
  locale = 'en'
): Promise<{ teamId: string; view: PortalView }> => {
  const portal = await prisma.compliancePortal.findUniqueOrThrow({
    where: { id: portalId },
    include: {
      exclusions: true,
      frameworks: { include: CERT_META },
      team: { select: { name: true, properties: true } },
    },
  });
  const { teamId } = portal;
  const excluded = (kind: 'SUBPROCESSOR' | 'POLICY') =>
    new Set(
      portal.exclusions.filter((e) => e.kind === kind).map((e) => e.sourceId)
    );

  const view: PortalView = {
    team: { name: portal.team.name },
    generatedAt: new Date().toISOString(),
    ...(portal.introText ? { intro: portal.introText } : {}),
    ...(portal.contactEmail ? { contactEmail: portal.contactEmail } : {}),
  };

  if (portal.showSubprocessors) {
    view.subprocessors = projectSubprocessors(
      await loadRopaTasks(teamId),
      excluded('SUBPROCESSOR')
    ).subprocessors;
  }

  if (portal.showControlStatus && portal.frameworkKeys.length) {
    view.controlStatus = applyAssurance(
      projectControlStatus(
        portal.team.properties,
        portal.frameworkKeys,
        locale
      ),
      portal.frameworks
    );
  }

  if (portal.showPrivacy) {
    view.privacy = projectPrivacy(await loadRopaTasks(teamId));
  }

  if (portal.showPolicies) {
    const docs = await prisma.documentation.findMany({
      where: {
        teamId,
        type: 'POLICY',
        status: 'PUBLISHED',
        classification: 'PUBLIC',
      },
      select: {
        id: true,
        type: true,
        status: true,
        classification: true,
        reviewDate: true,
        revisions: {
          where: { status: 'PUBLISHED' },
          select: { title: true, versionNumber: true, publishedAt: true },
          take: 1,
        },
        reviews: {
          orderBy: { reviewedAt: 'desc' },
          select: { reviewedAt: true },
          take: 1,
        },
      },
    });
    view.policies = projectPolicies(
      docs.map((d) => ({
        ...d,
        lastReviewedAt: d.reviews[0]?.reviewedAt ?? null,
        revision: d.revisions[0] ?? null,
      })),
      excluded('POLICY')
    );
  }

  return { teamId, view: assertPortalView(view) };
};

/** Preview for admins/members: current DTO regardless of enabled state, never cached. */
export const previewPortalView = async (teamId: string, locale = 'en') => {
  const portal = await ensurePortal(teamId);
  return (await buildPortalView(portal.id, locale)).view;
};

/**
 * Public resolution. Unknown slug, retired slug, disabled portal and a plan
 * that is not entitled all return null, so the route answers identically.
 */
const resolvePublicPortalUntracked = async (slug: string, locale = 'en') => {
  if (!isPortalSlug(slug)) return null;
  const portal = await prisma.compliancePortal.findUnique({
    where: { portalSlug: slug },
    select: {
      id: true,
      teamId: true,
      enabled: true,
      team: { select: { subscription: true } },
    },
  });
  if (!portal || !portal.enabled || !isPlanEntitled(portal.team.subscription)) {
    return null;
  }
  const key = `${slug}:${locale}`;
  const cached = getCachedView(key);
  if (cached) return { teamId: portal.teamId, view: cached };

  const built = await buildPortalView(portal.id, locale);
  setCachedView(key, portal.teamId, built.view);
  return built;
};

export const resolvePublicPortal = withErrorTracking(
  'compliance-portal',
  resolvePublicPortalUntracked
);

/** Public policy page: same gates as the portal plus the policy must be listed on it. */
const getPublicPortalPolicyUntracked = async (
  slug: string,
  policyId: string
) => {
  const resolved = await resolvePublicPortal(slug);
  if (!resolved || !resolved.view.policies?.some((p) => p.id === policyId)) {
    return null;
  }
  const doc = await prisma.documentation.findFirst({
    where: {
      id: policyId,
      teamId: resolved.teamId,
      type: 'POLICY',
      status: 'PUBLISHED',
      classification: 'PUBLIC',
    },
    select: { language: true },
  });
  if (!doc) return null;
  const revision = await prisma.documentationRevision.findFirst({
    where: { documentationId: policyId, status: 'PUBLISHED' },
    select: {
      title: true,
      content: true,
      versionNumber: true,
      publishedAt: true,
    },
  });
  if (!revision) return null;
  return {
    teamName: resolved.view.team.name,
    title: revision.title,
    content: revision.content,
    version: `v${revision.versionNumber}`,
    language: doc.language,
    publishedAt: revision.publishedAt?.toISOString() ?? null,
  };
};

export const getPublicPortalPolicy = withErrorTracking(
  'compliance-portal',
  getPublicPortalPolicyUntracked
);

export const listPortalAudit = (teamId: string) =>
  prisma.compliancePortalAuditEvent.findMany({
    where: { teamId },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

// ─── Certificates (PDF, shown for CERTIFIED and AUDITED frameworks) ───────────────────

export const setFrameworkCertificate = async (
  teamId: string,
  actor: PortalActor,
  frameworkKey: string,
  file: {
    filename: string | null | undefined;
    mimetype?: string | null;
    data: Buffer;
  }
) => {
  const portal = await ensurePortal(teamId);
  const framework = await prisma.compliancePortalFramework.findUnique({
    where: { portalId_frameworkKey: { portalId: portal.id, frameworkKey } },
  });
  if (
    !framework ||
    (framework.status !== 'CERTIFIED' && framework.status !== 'AUDITED')
  ) {
    throw new ApiError(
      400,
      'Save the framework as Certified or Independently audited before uploading a certificate'
    );
  }
  const meta = validateCertificate(file);
  await prisma.$transaction(async (tx) => {
    const data = {
      filename: meta.filename,
      size: meta.size,
      sha256: meta.sha256,
      data: new Uint8Array(file.data),
      uploadedBy: actor.userId,
      uploadedAt: new Date(),
    };
    await tx.compliancePortalCertificate.upsert({
      where: { frameworkId: framework.id },
      create: { frameworkId: framework.id, ...data },
      update: data,
    });
    await recordAudit(
      teamId,
      actor,
      'portal.certificate_uploaded',
      { frameworkKey, size: meta.size, sha256: meta.sha256 },
      tx
    );
  });
  purgeSlug(portal.portalSlug);
  purgeTeam(teamId);
  return getPortalSettingsView(teamId);
};

export const removeFrameworkCertificate = async (
  teamId: string,
  actor: PortalActor,
  frameworkKey: string
) => {
  const portal = await ensurePortal(teamId);
  await prisma.$transaction(async (tx) => {
    await tx.compliancePortalCertificate.deleteMany({
      where: { framework: { portalId: portal.id, frameworkKey } },
    });
    await recordAudit(
      teamId,
      actor,
      'portal.certificate_removed',
      { frameworkKey },
      tx
    );
  });
  purgeSlug(portal.portalSlug);
  purgeTeam(teamId);
  return getPortalSettingsView(teamId);
};

/** File bytes for the admin download (any status, so admins can check what they stored). */
export const getFrameworkCertificate = async (
  teamId: string,
  frameworkKey: string
) =>
  prisma.compliancePortalCertificate.findFirst({
    where: { framework: { frameworkKey, portal: { teamId } } },
    select: { filename: true, data: true, size: true },
  });

const getPublicCertificateUntracked = async (
  slug: string,
  frameworkKey: string
) => {
  const resolved = await resolvePublicPortal(slug);
  if (!resolved) return null;
  // Only what the public view offers can be downloaded: certified, not expired
  const offered = resolved.view.controlStatus?.some(
    (f) => f.frameworkKey === frameworkKey && !!f.assurance?.certificate
  );
  if (!offered) return null;
  return getFrameworkCertificate(resolved.teamId, frameworkKey);
};

export const getPublicCertificate = withErrorTracking(
  'compliance-portal',
  getPublicCertificateUntracked
);

export { CertificateError };
