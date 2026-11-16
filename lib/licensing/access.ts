import { getLicenseRuntime } from './runtime';
import { resolveEntitlement } from './policy';

/** Local state only. Unreadable configuration/storage cannot grant paid use. */
export const getTeamEntitlement = async (teamId: string) => {
  try {
    return await getLicenseRuntime().entitlement(teamId);
  } catch {
    return resolveEntitlement({ teamId, license: { status: 'invalid' } });
  }
};
