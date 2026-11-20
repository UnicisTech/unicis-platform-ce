import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import { useLicenseDeadlineState } from '@/hooks/useLicenseDeadline';
import type { TeamEntitlementView } from '@/types/entitlement';

/** UI only. Paid server operations always resolve their own current state. */
export const useDisplayedEntitlement = (
  view: TeamEntitlementView | undefined,
  teamId: string
): TeamEntitlementView => {
  const matching = view?.teamId === teamId ? view : undefined;
  const { observedAt } = useLicenseDeadlineState(matching);
  if (!matching)
    return {
      teamId,
      tier: 'COMMUNITY',
      status: 'unverified',
      expiresAt: null,
      graceUntil: null,
    };
  if (matching.tier === 'COMMUNITY') return matching;
  const expiry = matching.expiresAt ? Date.parse(matching.expiresAt) : NaN;
  const grace = matching.graceUntil
    ? Date.parse(matching.graceUntil)
    : Infinity;
  if (
    ['PREMIUM', 'ULTIMATE'].includes(matching.tier) &&
    ['verified', 'grace'].includes(matching.status) &&
    Number.isFinite(expiry) &&
    (matching.status !== 'grace' || Number.isFinite(grace)) &&
    observedAt !== undefined &&
    observedAt < expiry &&
    observedAt < grace
  )
    return matching;
  return {
    ...matching,
    tier: 'COMMUNITY',
    status:
      observedAt === undefined
        ? 'unverified'
        : observedAt >= expiry
          ? 'expired'
          : observedAt >= grace
            ? 'grace-exhausted'
            : 'invalid',
  };
};

const useTeamEntitlement = (teamId?: string, slug?: string) => {
  const { data, error, isLoading, mutate } = useSWR<{
    data: TeamEntitlementView;
  }>(
    teamId && slug
      ? `/api/teams/${encodeURIComponent(slug)}/entitlement`
      : null,
    fetcher,
    { refreshInterval: 30000, shouldRetryOnError: false }
  );
  const view = useDisplayedEntitlement(
    !error ? data?.data : undefined,
    teamId ?? ''
  );
  return { ...view, isLoading, error, refresh: mutate };
};

export default useTeamEntitlement;
