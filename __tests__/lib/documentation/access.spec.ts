import {
  documentVisibilityWhere,
  requiresAcknowledgement,
  rolesThatAcknowledge,
  rolesThatCanRead,
} from '@/lib/documentation/access';

describe('who reads what', () => {
  it('Public and Internal are readable by everyone', () => {
    for (const classification of ['PUBLIC', 'INTERNAL']) {
      expect(rolesThatCanRead({ type: 'POLICY', classification })).toEqual(
        expect.arrayContaining(['OWNER', 'ADMIN', 'AUDITOR', 'MEMBER'])
      );
    }
  });

  it('Confidential hides from Members, Restricted from everyone but Owner and Admin', () => {
    expect(
      rolesThatCanRead({ type: 'POLICY', classification: 'CONFIDENTIAL' })
    ).toEqual(['OWNER', 'ADMIN', 'AUDITOR']);
    expect(
      rolesThatCanRead({ type: 'POLICY', classification: 'RESTRICTED' })
    ).toEqual(['OWNER', 'ADMIN']);
  });

  it('reports follow the same classification rules as every other type', () => {
    expect(
      rolesThatCanRead({ type: 'REPORT', classification: 'INTERNAL' })
    ).toContain('MEMBER');
    expect(
      rolesThatCanRead({ type: 'REPORT', classification: 'CONFIDENTIAL' })
    ).not.toContain('MEMBER');
    expect(
      rolesThatCanRead({ type: 'REPORT', classification: 'RESTRICTED' })
    ).toEqual(['OWNER', 'ADMIN']);
  });
});

describe('acknowledgement scope', () => {
  it('only policies, procedures and processes', () => {
    for (const type of ['POLICY', 'PROCEDURE', 'PROCESS']) {
      expect(requiresAcknowledgement(type)).toBe(true);
    }
    for (const type of ['REPORT', 'PLAN', 'REGISTER', 'RECORD', 'TEMPLATE']) {
      expect(requiresAcknowledgement(type)).toBe(false);
      expect(
        rolesThatAcknowledge({ type, classification: 'INTERNAL' })
      ).toEqual([]);
    }
  });

  it('Auditors never acknowledge; Members only what they can read', () => {
    expect(
      rolesThatAcknowledge({ type: 'POLICY', classification: 'INTERNAL' })
    ).toEqual(['OWNER', 'ADMIN', 'MEMBER']);
    expect(
      rolesThatAcknowledge({ type: 'POLICY', classification: 'CONFIDENTIAL' })
    ).toEqual(['OWNER', 'ADMIN']);
  });
});

describe('visibility filter', () => {
  const base = { teamId: 't', userId: 'u' };

  it('Owner and Admin see the whole team', () => {
    expect(documentVisibilityWhere({ ...base, role: 'OWNER' })).toEqual({
      teamId: 't',
    });
    expect(documentVisibilityWhere({ ...base, role: 'ADMIN' })).toEqual({
      teamId: 't',
    });
  });

  it('Auditors exclude Restricted', () => {
    expect(documentVisibilityWhere({ ...base, role: 'AUDITOR' })).toEqual({
      teamId: 't',
      classification: { not: 'RESTRICTED' },
    });
  });

  it('Members get published Public/Internal, or what they approve', () => {
    const where = documentVisibilityWhere({ ...base, role: 'MEMBER' });
    expect(JSON.stringify(where)).not.toContain('REPORT');
    expect(JSON.stringify(where)).toContain('"in":["PUBLIC","INTERNAL"]');
    expect(JSON.stringify(where)).toContain('"not":"RESTRICTED"');
  });
});
