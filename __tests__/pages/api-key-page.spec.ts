import { getServerSideProps } from '@/pages/teams/[slug]/api-keys';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import env from '@/lib/env';
import type { GetServerSidePropsContext } from 'next';

jest.mock('../../lib/prisma', () => ({
  prisma: { teamMember: { findFirst: jest.fn() } },
}));
jest.mock('../../lib/session', () => ({ getSession: jest.fn() }));
jest.mock('../../lib/env', () => ({
  __esModule: true,
  default: { teamFeatures: { apiKey: true } },
}));
jest.mock('next-i18next/serverSideTranslations', () => ({
  serverSideTranslations: jest.fn(async () => ({})),
}));
jest.mock('../../components/apiKey/APIKeysContainer', () => ({
  __esModule: true,
  default: () => null,
}));
const invoke = () =>
  getServerSideProps({
    query: { slug: 'team-a' },
    locale: 'en',
  } as unknown as GetServerSidePropsContext);
beforeEach(() => {
  jest.resetAllMocks();
  env.teamFeatures.apiKey = true;
  (getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-a' } });
});
it.each(['ADMIN', 'OWNER'])(
  'retains the %s metadata page without a subscription or license',
  async (role) => {
    (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue({
      teamId: 'team-a',
      role,
    });
    expect(await invoke()).toHaveProperty('props.teamFeatures.apiKey', true);
  }
);
it.each(['MEMBER', 'AUDITOR'])(
  'denies the %s metadata page independently of tier',
  async (role) => {
    (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue({
      teamId: 'team-a',
      role,
    });
    expect(await invoke()).toEqual({ notFound: true });
  }
);
it('denies a nonmember', async () => {
  (prisma.teamMember.findFirst as jest.Mock).mockResolvedValue(null);
  expect(await invoke()).toEqual({ notFound: true });
});
it('denies missing sessions before querying', async () => {
  (getSession as jest.Mock).mockResolvedValue(null);
  expect(await invoke()).toEqual({ notFound: true });
  expect(prisma.teamMember.findFirst).not.toHaveBeenCalled();
});
it('honors a disabled deployment feature even for administrators', async () => {
  env.teamFeatures.apiKey = false;
  expect(await invoke()).toEqual({ notFound: true });
  expect(prisma.teamMember.findFirst).not.toHaveBeenCalled();
});
