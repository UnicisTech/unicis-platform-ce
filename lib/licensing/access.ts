import { getLicenseRuntime } from './runtime';
import { resolveEntitlement } from './policy';
import type { Prisma } from '@/generated/client';
import { isRetryableTransactionError } from '@/lib/prisma-transaction-errors';

/** Local state only. Unreadable configuration/storage cannot grant paid use. */
export const getTeamEntitlement = async (
  teamId: string,
  reader?: Pick<Prisma.TransactionClient, 'teamLicense'>
) => {
  try {
    return await getLicenseRuntime().entitlement(teamId, reader);
  } catch (error) {
    // A serialization failure must retry the entire quota mutation, rather
    // than turn its failed transaction snapshot into a Community decision.
    if (reader && isRetryableTransactionError(error)) throw error;
    return resolveEntitlement({ teamId, license: { status: 'invalid' } });
  }
};
