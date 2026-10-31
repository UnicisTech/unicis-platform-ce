/**
 * Compliance Portal against a real PostgreSQL database (DATABASE_URL).
 * Run with: npm run test:integration. Skipped without DATABASE_URL.
 */
import './env';
import './setup';
import { after, before, describe, it } from 'node:test';
import { expect } from './expect';
import { prisma } from '@/lib/prisma';
import {
  addExclusion,
  getPortalSettingsView,
  getPublicPortalPolicy,
  previewPortalView,
  regeneratePortalSlug,
  removeExclusion,
  resolvePublicPortal,
  clearFrameworkAssurance,
  getPublicCertificate,
  removeFrameworkCertificate,
  setFrameworkCertificate,
  setFrameworkAssurance,
  setPortalEnabled,
  updatePortalSettings,
} from 'models/compliance-portal';
import { clearPortalCache } from '@/lib/compliance-portal/cache';
import { assertPortalView } from '@/lib/compliance-portal/dto';
import frameworks from '@/lib/csc/frameworks';

const run = (name: string, fn: () => void) =>
  describe(name, { skip: !process.env.DATABASE_URL }, fn);
const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const ropa = (over: {
  type?: string;
  details?: string;
  transfer?: boolean;
  recipient?: string;
  country?: string;
  purpose?: string;
}) => ({
  rpa_procedure: [
    {
      reviewDate: '2026-01-01',
      controller: 'SECRET-CONTROLLER',
      dpo: 'SECRET-DPO',
    },
    {
      purpose: over.purpose ?? 'Hosting',
      category: ['SECRET-CAT'],
      datasubject: ['SECRET-SUBJ'],
      retentionperiod: 'SECRET-RET',
      specialcategory: [],
    },
    {
      recipientType: over.type ?? 'processors',
      recipientdetails: over.details,
    },
    {
      datatransfer: over.transfer ?? false,
      recipient: over.recipient ?? '',
      country: over.country ?? '',
      guarantee: over.transfer ? ['scc'] : [],
    },
    { toms: ['dataencryption'] },
    {
      involveProfiling: '',
      useAutomated: '',
      involveSurveillance: '',
      processedSpecialCategories: '',
      isBigData: '',
      dataSetsCombined: '',
      multipleControllers: '',
      imbalanceInRelationship: '',
      innovativeTechnologyUsed: '',
      transferredOutside: '',
      rightsRestricted: '',
      piaNeeded: '',
    },
  ],
});

type T = { id: string; slug: string; userId: string; authorId: string };
const mk = async (label: string, plan: 'PREMIUM' | 'COMMUNITY'): Promise<T> => {
  const user = await prisma.user.create({
    data: { name: `CP ${label}`, email: `cp-${label}-${suffix}@example.com` },
  });
  const gdpr = frameworks.gdpr.controls.map((c) => c.id);
  const team = await prisma.team.create({
    data: {
      name: `CP ${label} ${suffix}`,
      slug: `cp-${label}-${suffix}`,
      properties: {
        csc_iso: ['gdpr', 'iso-2022'],
        csc_statuses_gdpr: {
          [gdpr[0]]: 'well-defined',
          [gdpr[1]]: 'not-performed',
        },
      },
    },
  });
  await prisma.teamMember.create({
    data: { teamId: team.id, userId: user.id, role: 'ADMIN' },
  });
  await prisma.subscription.create({
    data: { teamId: team.id, userEmail: user.email, plan, status: 'ACTIVE' },
  });
  return { id: team.id, slug: team.slug, userId: user.id, authorId: user.id };
};

const task = (t: T, n: number, properties: object) =>
  prisma.task.create({
    data: {
      teamId: t.id,
      taskNumber: n,
      authorId: t.authorId,
      title: `RoPA ${n}`,
      status: 'todo',
      description: '',
      properties,
    },
  });

run('Compliance Portal (database)', () => {
  let a: T;
  let b: T;
  let community: T;
  const actor = () => ({ userId: a.userId, name: 'CP admin' });

  before(async () => {
    a = await mk('a', 'PREMIUM');
    b = await mk('b', 'PREMIUM');
    community = await mk('c', 'COMMUNITY');
    await task(a, 1, ropa({ details: 'Local Hosting', purpose: 'Hosting' }));
    await task(
      a,
      2,
      ropa({
        transfer: true,
        recipient: 'US Cloud Inc',
        country: 'united states',
      })
    );
    await task(a, 3, ropa({ type: 'internaldepartment', details: 'HR Dept' }));
    await task(b, 1, ropa({ details: 'Team B Only Vendor' }));
  });

  after(async () => {
    const ids = [a?.id, b?.id, community?.id].filter(Boolean) as string[];
    await prisma.compliancePortalAuditEvent.deleteMany({
      where: { teamId: { in: ids } },
    });
    await prisma.documentation.deleteMany({ where: { teamId: { in: ids } } });
    await prisma.team.deleteMany({ where: { id: { in: ids } } });
    await prisma.user.deleteMany({
      where: { email: { endsWith: `-${suffix}@example.com` } },
    });
    await prisma.$disconnect();
  });

  it('enable creates a slug and the public route resolves; disable returns null at once', async () => {
    expect(await resolvePublicPortal('doesnotexist1')).toBe(null);
    const view = await setPortalEnabled(a.id, actor(), true);
    const slug = view.portal!.portalSlug;
    expect(slug).toMatch(/^[a-z2-7]{12}$/);
    expect(view.portal!.enabled).toBe(true);
    const live = await resolvePublicPortal(slug);
    expect(live?.view.team.name).toContain('CP a');
    await setPortalEnabled(a.id, actor(), false);
    expect(await resolvePublicPortal(slug)).toBe(null);
    await setPortalEnabled(a.id, actor(), true);
    expect(await resolvePublicPortal(slug)).not.toBe(null);
  });

  it('lists only processors with the resolved name and country, and no internal data', async () => {
    const { portalSlug } = (await getPortalSettingsView(a.id)).portal!;
    const { view } = (await resolvePublicPortal(portalSlug))!;
    expect(view.subprocessors!.map((s) => s.name)).toEqual([
      'Local Hosting',
      'US Cloud Inc',
    ]);
    expect(view.subprocessors![1].country).toBe('united states');
    expect(view.subprocessors![1].transfer?.safeguard).toBe('SCC');
    expect(JSON.stringify(view)).not.toMatch(/SECRET|HR Dept/);
    assertPortalView(view);
  });

  it('cross-tenant: team A never sees team B data and vice versa', async () => {
    await setPortalEnabled(b.id, { userId: b.userId, name: 'b' }, true);
    const sa = (await getPortalSettingsView(a.id)).portal!.portalSlug;
    const sb = (await getPortalSettingsView(b.id)).portal!.portalSlug;
    const va = JSON.stringify((await resolvePublicPortal(sa))!.view);
    const vb = JSON.stringify((await resolvePublicPortal(sb))!.view);
    expect(va).not.toContain('Team B Only Vendor');
    expect(vb).toContain('Team B Only Vendor');
    expect(vb).not.toContain('Local Hosting');
  });

  it('regenerating the slug makes the old URL 404 and never reuses it', async () => {
    const before = (await getPortalSettingsView(a.id)).portal!.portalSlug;
    await resolvePublicPortal(before); // warm cache
    const after = (await regeneratePortalSlug(a.id, actor())).portal!
      .portalSlug;
    expect(after).not.toBe(before);
    expect(await resolvePublicPortal(before)).toBe(null);
    expect(await resolvePublicPortal(after)).not.toBe(null);
    const retired = await prisma.compliancePortalSlugHistory.findUnique({
      where: { slug: before },
    });
    expect(retired).not.toBe(null);
  });

  it('community teams cannot enable; a downgrade unpublishes and an upgrade restores the same slug', async () => {
    await expect(
      setPortalEnabled(
        community.id,
        { userId: community.userId, name: 'c' },
        true
      )
    ).rejects.toMatchObject({ status: 403 });

    const slug = (await getPortalSettingsView(b.id)).portal!.portalSlug;
    expect(await resolvePublicPortal(slug)).not.toBe(null);
    await prisma.subscription.update({
      where: { teamId: b.id },
      data: { plan: 'COMMUNITY' },
    });
    clearPortalCache();
    expect(await resolvePublicPortal(slug)).toBe(null);
    await prisma.subscription.update({
      where: { teamId: b.id },
      data: { plan: 'PREMIUM' },
    });
    expect((await getPortalSettingsView(b.id)).portal!.portalSlug).toBe(slug);
    expect(await resolvePublicPortal(slug)).not.toBe(null);
  });

  it('frameworks: only activated ones can be chosen; control status shows marks and totals', async () => {
    await expect(
      updatePortalSettings(a.id, actor(), { frameworkKeys: ['mvsp'] })
    ).rejects.toMatchObject({ status: 400 });

    await updatePortalSettings(a.id, actor(), {
      frameworkKeys: ['gdpr', 'iso-2022'],
    });
    const slug = (await getPortalSettingsView(a.id)).portal!.portalSlug;
    const { view } = (await resolvePublicPortal(slug))!;
    const gdpr = view.controlStatus!.find((f) => f.frameworkKey === 'gdpr')!;
    expect(gdpr.totals.ok).toBe(1);
    expect(gdpr.controls.some((c) => c.title)).toBe(true);
    const iso = view.controlStatus!.find((f) => f.frameworkKey === 'iso-2022')!;
    expect(iso.controls.every((c) => !!c.title)).toBe(true);
  });

  it('framework assurance: defaults to self-assessed, expires, validates and resets', async () => {
    const slug = (await getPortalSettingsView(a.id)).portal!.portalSlug;
    const status = async (key: string) =>
      (await resolvePublicPortal(slug))!.view.controlStatus!.find(
        (f) => f.frameworkKey === key
      )!.assurance;
    expect(await status('gdpr')).toEqual({
      status: 'SELF_ASSESSED',
      expired: false,
    });

    await expect(
      setFrameworkAssurance(a.id, actor(), {
        frameworkKey: 'mvsp',
        status: 'CERTIFIED',
      })
    ).rejects.toMatchObject({ status: 400 });

    await setFrameworkAssurance(a.id, actor(), {
      frameworkKey: 'iso-2022',
      status: 'CERTIFIED',
      body: 'Test body',
      validUntil: '2999-01-01T00:00:00.000Z',
    });
    expect((await status('iso-2022'))!.status).toBe('CERTIFIED');
    expect((await status('iso-2022'))!.expired).toBe(false);

    await setFrameworkAssurance(a.id, actor(), {
      frameworkKey: 'iso-2022',
      status: 'CERTIFIED',
      validUntil: '2000-01-01T00:00:00.000Z',
    });
    expect((await status('iso-2022'))!.expired).toBe(true);

    await clearFrameworkAssurance(a.id, actor(), 'iso-2022');
    expect((await status('iso-2022'))!.status).toBe('SELF_ASSESSED');
  });

  it('certificate: uploadable only when Certified or Audited, public only while attested and valid', async () => {
    const slug = (await getPortalSettingsView(a.id)).portal!.portalSlug;
    const pdf = {
      filename: 'cert.pdf',
      mimetype: 'application/pdf',
      data: Buffer.from('%PDF-1.7 integration'),
    };
    await clearFrameworkAssurance(a.id, actor(), 'iso-2022');
    await expect(
      setFrameworkCertificate(a.id, actor(), 'iso-2022', pdf)
    ).rejects.toMatchObject({ status: 400 });

    await setFrameworkAssurance(a.id, actor(), {
      frameworkKey: 'iso-2022',
      status: 'CERTIFIED',
      validUntil: '2999-01-01T00:00:00.000Z',
    });
    await expect(
      setFrameworkCertificate(a.id, actor(), 'iso-2022', {
        ...pdf,
        data: Buffer.from('not a pdf'),
      })
    ).rejects.toMatchObject({ status: 415 });
    await setFrameworkCertificate(a.id, actor(), 'iso-2022', pdf);

    const offered = async () =>
      (await resolvePublicPortal(slug))!.view.controlStatus!.find(
        (f) => f.frameworkKey === 'iso-2022'
      )!.assurance!.certificate;
    expect(await offered()).toEqual({
      filename: 'cert.pdf',
      size: pdf.data.length,
    });
    expect((await getPublicCertificate(slug, 'iso-2022'))!.filename).toBe(
      'cert.pdf'
    );
    // other frameworks and unknown slugs get nothing
    expect(await getPublicCertificate(slug, 'gdpr')).toBeNull();
    expect(await getPublicCertificate('aaaaaaaaaaaa', 'iso-2022')).toBeNull();

    // expired: still stored, no longer offered or downloadable
    await setFrameworkAssurance(a.id, actor(), {
      frameworkKey: 'iso-2022',
      status: 'CERTIFIED',
      validUntil: '2000-01-01T00:00:00.000Z',
    });
    expect(await offered()).toEqual(undefined);
    expect(await getPublicCertificate(slug, 'iso-2022')).toBeNull();

    // Independently audited works like Certified
    await setFrameworkAssurance(a.id, actor(), {
      frameworkKey: 'iso-2022',
      status: 'AUDITED',
    });
    expect(await offered()).toBeDefined();
    expect((await getPublicCertificate(slug, 'iso-2022'))!.filename).toBe(
      'cert.pdf'
    );

    // neither: hidden but kept
    await setFrameworkAssurance(a.id, actor(), {
      frameworkKey: 'iso-2022',
      status: 'IN_PROGRESS',
    });
    expect(await offered()).toEqual(undefined);
    expect(await getPublicCertificate(slug, 'iso-2022')).toBeNull();
    const kept = (await getPortalSettingsView(a.id)).portal!.frameworks.find(
      (f) => f.frameworkKey === 'iso-2022'
    );
    expect(kept!.certificate!.filename).toBe('cert.pdf');

    await setFrameworkAssurance(a.id, actor(), {
      frameworkKey: 'iso-2022',
      status: 'CERTIFIED',
    });
    expect(await offered()).toBeDefined();
    await removeFrameworkCertificate(a.id, actor(), 'iso-2022');
    expect(await offered()).toEqual(undefined);
    await clearFrameworkAssurance(a.id, actor(), 'iso-2022');
  });

  it('privacy summary is opt-in and exposes only aggregated values', async () => {
    const slug = (await getPortalSettingsView(a.id)).portal!.portalSlug;
    expect((await resolvePublicPortal(slug))!.view.privacy).toBe(undefined);
    await updatePortalSettings(a.id, actor(), { showPrivacy: true });
    const { view } = (await resolvePublicPortal(slug))!;
    expect(view.privacy!.dataSubjects).toEqual(['SECRET-SUBJ']);
    expect(JSON.stringify(view)).not.toContain('SECRET-CONTROLLER');
    expect(JSON.stringify(view)).not.toContain('SECRET-DPO');
    await updatePortalSettings(a.id, actor(), { showPrivacy: false });
    expect((await resolvePublicPortal(slug))!.view.privacy).toBe(undefined);
  });

  it('section switches and exclusions remove content; source changes show after invalidation', async () => {
    const slug = (await getPortalSettingsView(a.id)).portal!.portalSlug;
    await addExclusion(a.id, actor(), 'SUBPROCESSOR', 'US Cloud Inc');
    expect(
      (await resolvePublicPortal(slug))!.view.subprocessors!.map((s) => s.name)
    ).toEqual(['Local Hosting']);
    await removeExclusion(a.id, actor(), 'SUBPROCESSOR', 'US Cloud Inc');
    expect((await resolvePublicPortal(slug))!.view.subprocessors).toHaveLength(
      2
    );

    await updatePortalSettings(a.id, actor(), {
      showSubprocessors: false,
      showControlStatus: false,
    });
    const hidden = (await resolvePublicPortal(slug))!.view;
    expect(hidden.subprocessors).toBe(undefined);
    expect(hidden.controlStatus).toBe(undefined);
    await updatePortalSettings(a.id, actor(), { showSubprocessors: true });

    await task(a, 9, ropa({ details: 'Brand New Vendor' }));
    const { purgeTeam } = await import('@/lib/compliance-portal/cache');
    purgeTeam(a.id);
    const names = (await resolvePublicPortal(slug))!.view.subprocessors!.map(
      (s) => s.name
    );
    expect(names).toContain('Brand New Vendor');
  });

  it('public policies: Published + Public + POLICY only; excluded or reclassified ones disappear', async () => {
    const slug = (await getPortalSettingsView(a.id)).portal!.portalSlug;
    const mkDoc = async (key: string, over: object) => {
      const d = await prisma.documentation.create({
        data: {
          slug: `${key}-${suffix}`,
          title: key,
          content: `# ${key}\n\nBody ${key}`,
          teamId: a.id,
          createdBy: a.userId,
          updatedBy: a.userId,
          status: 'PUBLISHED',
          classification: 'PUBLIC',
          type: 'POLICY',
          ...over,
        },
      });
      await prisma.documentationRevision.create({
        data: {
          documentationId: d.id,
          versionNumber: 2,
          status: 'PUBLISHED',
          title: key,
          content: `# ${key}\n\nBody ${key}`,
          publishedAt: new Date(),
          contentHash: 'h',
          createdById: a.userId,
        },
      });
      return d;
    };
    const pub = await mkDoc('pub', {});
    await mkDoc('internal', { classification: 'INTERNAL' });
    await mkDoc('draft', { status: 'DRAFT' });
    await mkDoc('report', { type: 'REPORT' });

    const { purgeTeam } = await import('@/lib/compliance-portal/cache');
    purgeTeam(a.id);
    const policies = (await resolvePublicPortal(slug))!.view.policies!;
    expect(policies.map((p) => p.title)).toEqual(['pub']);
    expect(policies[0].version).toBe('v2');

    expect((await getPublicPortalPolicy(slug, pub.id))?.content).toContain(
      'Body pub'
    );
    expect(await getPublicPortalPolicy(slug, 'nope')).toBe(null);

    await addExclusion(a.id, actor(), 'POLICY', pub.id);
    expect((await resolvePublicPortal(slug))!.view.policies).toEqual([]);
    expect(await getPublicPortalPolicy(slug, pub.id)).toBe(null);
    await removeExclusion(a.id, actor(), 'POLICY', pub.id);

    await prisma.documentation.update({
      where: { id: pub.id },
      data: { classification: 'CONFIDENTIAL' },
    });
    purgeTeam(a.id);
    expect((await resolvePublicPortal(slug))!.view.policies).toEqual([]);
  });

  it('a policy of another team cannot be excluded or read through this portal', async () => {
    const other = await prisma.documentation.create({
      data: {
        slug: `other-${suffix}`,
        title: 'other',
        teamId: b.id,
        createdBy: b.userId,
        updatedBy: b.userId,
        status: 'PUBLISHED',
        classification: 'PUBLIC',
      },
    });
    await expect(
      addExclusion(a.id, actor(), 'POLICY', other.id)
    ).rejects.toMatchObject({ status: 404 });
    const slug = (await getPortalSettingsView(a.id)).portal!.portalSlug;
    expect(await getPublicPortalPolicy(slug, other.id)).toBe(null);
    await prisma.documentation.delete({ where: { id: other.id } });
  });

  it('preview works while disabled and every change is audit logged', async () => {
    await setPortalEnabled(a.id, actor(), false);
    const view = await previewPortalView(a.id);
    expect(view.team.name).toContain('CP a');
    const actions = (
      await prisma.compliancePortalAuditEvent.findMany({
        where: { teamId: a.id },
      })
    ).map((e) => e.action);
    for (const expected of [
      'portal.enabled',
      'portal.disabled',
      'portal.slug_regenerated',
      'portal.settings_updated',
      'portal.exclusion_added',
      'portal.exclusion_removed',
    ]) {
      expect(actions).toContain(expected);
    }
  });
});
