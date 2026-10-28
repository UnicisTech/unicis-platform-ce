import {
  canCreateShareLink,
  canUsePublicVisibility,
  checkTransition,
  groupOfRevision,
  visibleRevisionStatuses,
} from '@/lib/documentation/lifecycle';

const ctx = {
  kind: 'MAJOR' as const,
  approverCount: 1,
  changelog: 'Changed',
  requireMinorApproval: false,
};

describe('revision status machine (spec 5.1)', () => {
  it('DRAFT to IN_REVIEW needs an approver and a changelog', () => {
    expect(checkTransition('DRAFT', 'IN_REVIEW', ctx)).toEqual({ ok: true });
    expect(
      checkTransition('DRAFT', 'IN_REVIEW', { ...ctx, approverCount: 0 })
    ).toEqual({ ok: false, code: 'APPROVER_REQUIRED' });
    expect(
      checkTransition('DRAFT', 'IN_REVIEW', { ...ctx, changelog: '  ' })
    ).toEqual({ ok: false, code: 'CHANGELOG_REQUIRED' });
  });

  it('IN_REVIEW to VALIDATED only when every approver approved', () => {
    expect(
      checkTransition('IN_REVIEW', 'VALIDATED', { ...ctx, allApproved: true })
    ).toEqual({ ok: true });
    expect(
      checkTransition('IN_REVIEW', 'VALIDATED', { ...ctx, allApproved: false })
    ).toEqual({ ok: false, code: 'APPROVALS_INCOMPLETE' });
  });

  it('one rejection moves IN_REVIEW to CHANGE_REQUESTED', () => {
    expect(
      checkTransition('IN_REVIEW', 'CHANGE_REQUESTED', {
        ...ctx,
        anyRejected: true,
      })
    ).toEqual({ ok: true });
    expect(checkTransition('IN_REVIEW', 'CHANGE_REQUESTED', ctx)).toEqual({
      ok: false,
      code: 'NO_REJECTION',
    });
  });

  it('a major revision cannot skip approval', () => {
    expect(checkTransition('DRAFT', 'PUBLISHED', ctx)).toEqual({
      ok: false,
      code: 'MAJOR_REQUIRES_APPROVAL',
    });
  });

  it('a minor revision publishes directly unless the team requires approval', () => {
    const minor = { ...ctx, kind: 'MINOR' as const };
    expect(checkTransition('DRAFT', 'PUBLISHED', minor)).toEqual({ ok: true });
    expect(
      checkTransition('DRAFT', 'PUBLISHED', {
        ...minor,
        requireMinorApproval: true,
      })
    ).toEqual({ ok: false, code: 'MINOR_REQUIRES_APPROVAL' });
  });

  it('VALIDATED publishes, PUBLISHED deprecates, and nothing else jumps', () => {
    expect(checkTransition('VALIDATED', 'PUBLISHED', ctx)).toEqual({
      ok: true,
    });
    expect(checkTransition('PUBLISHED', 'DEPRECATED', ctx)).toEqual({
      ok: true,
    });
    expect(checkTransition('PUBLISHED', 'DRAFT', ctx)).toEqual({
      ok: false,
      code: 'INVALID_TRANSITION',
    });
    expect(checkTransition('DEPRECATED', 'PUBLISHED', ctx)).toEqual({
      ok: false,
      code: 'INVALID_TRANSITION',
    });
    expect(checkTransition('CHANGE_REQUESTED', 'PUBLISHED', ctx)).toEqual({
      ok: false,
      code: 'INVALID_TRANSITION',
    });
  });
});

describe('draft visibility (spec 3)', () => {
  it('Owner, Admin and Auditor read every status', () => {
    for (const role of ['OWNER', 'ADMIN', 'AUDITOR'] as const) {
      expect(visibleRevisionStatuses(role, false)).toBe('ALL');
    }
  });

  it('Members never see drafts or in-review revisions', () => {
    expect(visibleRevisionStatuses('MEMBER', false)).toEqual([
      'PUBLISHED',
      'DEPRECATED',
    ]);
  });

  it('an assigned approver also sees in-flight revisions but never drafts', () => {
    const statuses = visibleRevisionStatuses('MEMBER', true);
    expect(statuses).toEqual(
      expect.arrayContaining([
        'IN_REVIEW',
        'CHANGE_REQUESTED',
        'VALIDATED',
        'PUBLISHED',
      ])
    );
    expect(statuses).not.toContain('DRAFT');
  });
});

describe('history grouping', () => {
  it('groups published, in review and drafts', () => {
    expect(
      groupOfRevision({ status: 'PUBLISHED', publishedAt: new Date() })
    ).toBe('published');
    expect(
      groupOfRevision({ status: 'DEPRECATED', publishedAt: new Date() })
    ).toBe('published');
    expect(groupOfRevision({ status: 'DEPRECATED', publishedAt: null })).toBe(
      'drafts'
    );
    expect(groupOfRevision({ status: 'IN_REVIEW', publishedAt: null })).toBe(
      'in_review'
    );
    expect(groupOfRevision({ status: 'VALIDATED', publishedAt: null })).toBe(
      'in_review'
    );
    expect(groupOfRevision({ status: 'DRAFT', publishedAt: null })).toBe(
      'drafts'
    );
    expect(
      groupOfRevision({ status: 'CHANGE_REQUESTED', publishedAt: null })
    ).toBe('drafts');
  });
});

describe('sharing rules (spec 7.1, acceptance 12 and 16)', () => {
  it('PUBLIC visibility needs a published, Public document', () => {
    expect(
      canUsePublicVisibility({ status: 'PUBLISHED', classification: 'PUBLIC' })
    ).toBe(true);
    expect(
      canUsePublicVisibility({ status: 'DRAFT', classification: 'PUBLIC' })
    ).toBe(false);
    expect(
      canUsePublicVisibility({
        status: 'PUBLISHED',
        classification: 'INTERNAL',
      })
    ).toBe(false);
  });

  it('Confidential cannot use an open link, Restricted cannot be shared', () => {
    const published = { status: 'PUBLISHED' as const };
    expect(
      canCreateShareLink({
        ...published,
        mode: 'OPEN',
        classification: 'INTERNAL',
      })
    ).toEqual({ ok: true });
    expect(
      canCreateShareLink({
        ...published,
        mode: 'OPEN',
        classification: 'CONFIDENTIAL',
      })
    ).toEqual({ ok: false, code: 'CONFIDENTIAL_NO_OPEN_LINK' });
    expect(
      canCreateShareLink({
        ...published,
        mode: 'ROSTER',
        classification: 'CONFIDENTIAL',
      })
    ).toEqual({ ok: true });
    expect(
      canCreateShareLink({
        ...published,
        mode: 'ROSTER',
        classification: 'RESTRICTED',
      })
    ).toEqual({ ok: false, code: 'RESTRICTED_NOT_SHAREABLE' });
    expect(
      canCreateShareLink({
        status: 'DRAFT',
        mode: 'OPEN',
        classification: 'PUBLIC',
      })
    ).toEqual({ ok: false, code: 'NOT_PUBLISHED' });
  });
});
