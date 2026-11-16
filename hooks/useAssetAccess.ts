import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import type { AssetAccess } from '@/types/asset-access';

const useAssetAccess = (slug?: string) => {
  const { data, error, isLoading } = useSWR<{ data: AssetAccess }>(
    slug ? `/api/teams/${encodeURIComponent(slug)}/asset-access` : null,
    fetcher,
    { refreshInterval: 30000, shouldRetryOnError: false }
  );
  const [observedAt, observe] = useState(Date.now);
  const access = error ? undefined : data?.data;
  const deadline = Math.min(
    ...[access?.expiresAt, access?.graceUntil]
      .filter((value): value is string => !!value)
      .map((value) => new Date(value).getTime())
  );
  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      const time = Date.now();
      observe(time);
      if (Number.isFinite(deadline) && time < deadline)
        timer = setTimeout(check, Math.min(deadline - time, 2147483647));
    };
    timer = setTimeout(check, 0);
    return () => clearTimeout(timer);
  }, [deadline]);
  const licensed =
    !!access?.licensed && Number.isFinite(deadline) && observedAt < deadline;
  return {
    access,
    licensed,
    canWrite: licensed && access?.canWrite === true,
    isLoading,
    error,
  };
};

export const useCurrentAssetAccess = (teamId?: string) => {
  const { query } = useRouter();
  const state = useAssetAccess(
    typeof query.slug === 'string' ? query.slug : undefined
  );
  const matches = !!teamId && state.access?.teamId === teamId;
  return {
    ...state,
    access: matches ? state.access : undefined,
    licensed: matches && state.licensed,
    canWrite: matches && state.canWrite,
  };
};

export default useAssetAccess;
