/** @jest-environment node */
import { getTeamEntitlement } from '@/lib/licensing/access';
import { getLicenseRuntime } from '@/lib/licensing/runtime';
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
