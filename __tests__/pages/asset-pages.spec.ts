/** @jest-environment node */
import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';

jest.mock('../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../lib/prisma', () => ({
  prisma: { teamMember: { findFirst: jest.fn() } },
}));
jest.mock('next-i18next/serverSideTranslations', () => ({
  serverSideTranslations: jest.fn(async () => ({})),
}));
const context = {
  query: { slug: 'team-a' },
  locale: 'en',
} as unknown as GetServerSidePropsContext;
beforeEach(() => {
  jest.clearAllMocks();
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-a' } });
  (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue({
    role: 'ADMIN',
    team: {
      id: 'team-a',
      subscription: { status: 'CANCELED', plan: 'ULTIMATE' },
    },
    user: { id: 'user-a', email: 'test@example.invalid' },
  });
});
it('does not load any team data without authentication', async () => {
  (getSession as jest.Mock).mockResolvedValue(null);
  expect(await assetPageProps(false)(context)).toEqual({ notFound: true });
  expect(prisma.teamMember.findFirst).not.toHaveBeenCalled();
});
it('does not return another team to a nonmember', async () => {
  (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue(null);
  expect(await assetPageProps(false)(context)).toEqual({ notFound: true });
  expect(prisma.teamMember.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { userId: 'user-a', team: { slug: 'team-a' } },
    })
  );
});
it('retains settings/data pages when subscription access is canceled', async () => {
  const response = await assetPageProps(true)(context);
  expect(response).toHaveProperty('props.team.id', 'team-a');
  expect(response).toHaveProperty('props.isTeamAdmin', true);
});
it.each(['MEMBER', 'AUDITOR'])(
  'allows %s asset reads and denies settings according to existing RBAC',
  async (role) => {
    (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue({
      role,
      team: { id: 'team-a', subscription: null },
      user: { id: 'user-a' },
    });
    expect(await assetPageProps(false)(context)).toHaveProperty(
      'props.team.id',
      'team-a'
    );
    expect(await assetPageProps(true)(context)).toEqual({ notFound: true });
  }
);
