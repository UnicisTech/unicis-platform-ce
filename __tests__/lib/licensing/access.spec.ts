/** @jest-environment node */
import { getTeamEntitlement } from '@/lib/licensing/access';
import { getLicenseRuntime } from '@/lib/licensing/runtime';
import type { Prisma } from '@/generated/client';
jest.mock('../../../lib/licensing/runtime', () => ({
  getLicenseRuntime: jest.fn(),
}));

it('fails closed when runtime configuration is unavailable', async () => {
  (getLicenseRuntime as jest.Mock).mockImplementation(() => {
    throw new Error('Unavailable configuration');
  });
  await expect(getTeamEntitlement('team-a')).resolves.toMatchObject({
    tier: 'COMMUNITY',
    status: 'invalid',
  });
});
it('fails closed when committed state cannot be read', async () => {
  (getLicenseRuntime as jest.Mock).mockReturnValue({
    entitlement: async () => {
      throw new Error('Unavailable storage');
    },
  });
  await expect(getTeamEntitlement('team-a')).resolves.toMatchObject({
    tier: 'COMMUNITY',
    status: 'invalid',
  });
});

it('forwards the quota transaction to the verified state reader', async () => {
  const entitlement = jest
    .fn()
    .mockResolvedValue({ teamId: 'team-a', tier: 'PREMIUM' });
  (getLicenseRuntime as jest.Mock).mockReturnValue({ entitlement });
  const tx = { teamLicense: {} } as unknown as Prisma.TransactionClient;
  await getTeamEntitlement('team-a', tx);
  expect(entitlement).toHaveBeenCalledWith('team-a', tx);
});
it('rethrows transaction serialization errors so the whole mutation can retry', async () => {
  const error = { code: 'P2034' };
  (getLicenseRuntime as jest.Mock).mockReturnValue({
    entitlement: async () => {
      throw error;
    },
  });
  const tx = { teamLicense: {} } as unknown as Prisma.TransactionClient;
  await expect(getTeamEntitlement('team-a', tx)).rejects.toBe(error);
});

it('does not swallow adapter conflicts inside a quota transaction', async () => {
  const error = {
    name: 'DriverAdapterError',
    cause: { kind: 'TransactionWriteConflict', originalCode: '40001' },
  };
  (getLicenseRuntime as jest.Mock).mockReturnValue({
    entitlement: async () => {
      throw error;
    },
  });
  const tx = { teamLicense: {} } as unknown as Prisma.TransactionClient;
  await expect(getTeamEntitlement('team-a', tx)).rejects.toBe(error);
});
