import { createMockReq, createMockRes } from '../helpers/mockReqRes';
import { TextDecoder, TextEncoder } from 'util';

jest.mock('lib/prisma', () => ({
  prisma: {
    team: {
      findUniqueOrThrow: jest.fn(),
    },
  },
}));

jest.mock('lib/session', () => ({
  getSession: jest.fn(),
}));

jest.mock('lib/api-key-auth', () => ({
  verifyApiKey: jest.fn(),
}));

jest.mock('lib/svix', () => ({
  findOrCreateApp: jest.fn(),
}));

jest.mock('lib/matomo/server', () => ({
  trackServerEvent: jest.fn(),
}));

jest.mock('models/subscription', () => ({
  addSubscription: jest.fn(),
}));

import { prisma } from 'lib/prisma';
import { getSession } from 'lib/session';
import { verifyApiKey } from 'lib/api-key-auth';
import frameworks from '@/lib/csc/frameworks';

const prismaMock = prisma as unknown as {
  team: {
    findUniqueOrThrow: jest.Mock;
  };
  teamMember: {
    findFirstOrThrow: jest.Mock;
  };
};

let throwIfNoTeamAccess: typeof import('models/team').throwIfNoTeamAccess;

describe('CSC read-only model access', () => {
  beforeEach(() => jest.clearAllMocks());

  it('computes the default selection without initializing stored properties', async () => {
    const { getCscIso } = await import('models/team');
    prismaMock.team.findUniqueOrThrow.mockResolvedValue({ properties: {} });
    expect(await getCscIso({ slug: 'test-team' })).toEqual(['mvsp']);
    expect(prismaMock.team.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { slug: 'test-team' },
      select: { properties: true },
    });
  });

  it('retains stored paid selections regardless of the effective tier', async () => {
    const { getCscIso } = await import('models/team');
    const properties = Object.freeze({ csc_iso: ['iso-2022', 'soc2v2'] });
    prismaMock.team.findUniqueOrThrow.mockResolvedValue({ properties });
    expect(await getCscIso({ slug: 'test-team' })).toEqual([
      'iso-2022',
      'soc2v2',
    ]);
  });

  it('fills unknown statuses in memory while preserving existing paid statuses', async () => {
    const { getCscStatusesBySlugAndIso } = await import('models/team');
    const [first, second] = frameworks['iso-2022'].controls;
    const properties = Object.freeze({
      'csc_statuses_iso-2022': { [first.id]: 'planned' },
    });
    prismaMock.team.findUniqueOrThrow.mockResolvedValue({ properties });
    const statuses = await getCscStatusesBySlugAndIso('test-team', 'iso-2022');
    expect(statuses[first.id]).toBe('planned');
    expect(statuses[second.id]).toBe('unknown');
    expect(Object.keys(statuses)).toHaveLength(
      frameworks['iso-2022'].controls.length
    );
    expect(properties['csc_statuses_iso-2022']).toEqual({
      [first.id]: 'planned',
    });
  });
});

describe('throwIfNoTeamAccess', () => {
  beforeAll(async () => {
    (global as any).TextEncoder = TextEncoder;
    (global as any).TextDecoder = TextDecoder;
    ({ throwIfNoTeamAccess } = await import('models/team'));
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('authenticates Bearer API keys without requiring a session cookie', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const updatedAt = new Date('2026-01-02T00:00:00.000Z');
    const team = {
      id: 'team-1',
      slug: 'test-team',
      name: 'Test Team',
      subscription: null,
    };
    const admin = {
      id: 'member-1',
      teamId: 'team-1',
      userId: 'user-1',
      createdAt,
      updatedAt,
      user: {
        id: 'user-1',
        name: 'API Admin',
        email: 'admin@example.com',
      },
    };

    (verifyApiKey as jest.Mock).mockResolvedValue({
      apiKey: { id: 'api-key-1', teamId: 'team-1' },
      admin,
    });
    prismaMock.team.findUniqueOrThrow.mockResolvedValue(team);

    const req = createMockReq({
      query: { slug: 'test-team' },
      headers: { authorization: 'Bearer test-api-key' },
    });
    const res = createMockRes();

    const teamMember = await throwIfNoTeamAccess(req, res);

    expect(verifyApiKey).toHaveBeenCalledWith('test-api-key', 'test-team');
    expect(prismaMock.team.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: 'team-1' },
      include: { subscription: true },
    });
    expect(getSession).not.toHaveBeenCalled();
    expect(teamMember).toMatchObject({
      id: 'member-1',
      teamId: 'team-1',
      userId: 'user-1',
      role: 'ADMIN',
      team,
      user: {
        id: 'user-1',
        name: 'API Admin',
        email: 'admin@example.com',
        roles: [{ teamId: 'team-1', role: 'ADMIN' }],
      },
    });
  });

  it('uses session auth without checking API keys when no Bearer token is present', async () => {
    const sessionUser = {
      id: 'user-2',
      name: 'Session User',
      email: 'session@example.com',
    };
    const teamMemberFromSession = {
      id: 'member-2',
      teamId: 'team-2',
      userId: 'user-2',
      role: 'MEMBER',
      team: {
        id: 'team-2',
        slug: 'session-team',
        name: 'Session Team',
        subscription: null,
      },
    };

    (getSession as jest.Mock).mockResolvedValue({ user: sessionUser });
    prismaMock.teamMember = {
      findFirstOrThrow: jest.fn().mockResolvedValue(teamMemberFromSession),
    };

    const req = createMockReq({
      query: { slug: 'session-team' },
      headers: {},
    });
    const res = createMockRes();

    const teamMember = await throwIfNoTeamAccess(req, res);

    expect(verifyApiKey).not.toHaveBeenCalled();
    expect(getSession).toHaveBeenCalledWith(req, res);
    expect(teamMember).toMatchObject({
      ...teamMemberFromSession,
      user: sessionUser,
    });
  });

  it('throws a typed 401 for missing sessions', async () => {
    (getSession as jest.Mock).mockResolvedValue(null);
    await expect(
      throwIfNoTeamAccess(
        createMockReq({ query: { slug: 'team' } }),
        createMockRes()
      )
    ).rejects.toMatchObject({ status: 401, message: 'Unauthorized' });
  });

  it('maps missing team membership to a typed 403 without masking database failures', async () => {
    (getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } });
    prismaMock.teamMember = {
      findFirstOrThrow: jest.fn().mockRejectedValue({ code: 'P2025' }),
    };
    const req = createMockReq({ query: { slug: 'other-team' } });
    await expect(
      throwIfNoTeamAccess(req, createMockRes())
    ).rejects.toMatchObject({ status: 403 });

    const databaseError = new Error('Database unavailable');
    prismaMock.teamMember.findFirstOrThrow.mockRejectedValue(databaseError);
    await expect(throwIfNoTeamAccess(req, createMockRes())).rejects.toBe(
      databaseError
    );
  });
});
