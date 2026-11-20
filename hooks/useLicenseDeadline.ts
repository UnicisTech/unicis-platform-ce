import { useEffect, useState } from 'react';

/** Polling is not sufficient for a known expiry/grace deadline. */
export const useLicenseDeadlineState = (access?: {
  expiresAt: string | null;
  graceUntil: string | null;
}) => {
  const deadline = Math.min(
    ...[access?.expiresAt, access?.graceUntil]
      .filter((value): value is string => !!value)
      .map((value) => new Date(value).getTime())
  );
  const [observation, observe] = useState(() => ({
    deadline,
    time: Date.now(),
  }));
  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      const time = Date.now();
      observe({ deadline, time });
      if (time < deadline)
        timer = setTimeout(check, Math.min(deadline - time, 2147483647));
    };
    timer = setTimeout(check, 0);
    return () => clearTimeout(timer);
  }, [deadline]);
  // A newly received deadline needs its own clock observation. An old
  // observation must not briefly enable an already-expired cached response.
  const observedAt =
    observation.deadline === deadline ? observation.time : undefined;
  return {
    observedAt,
    beforeDeadline:
      Number.isFinite(deadline) &&
      observedAt !== undefined &&
      observedAt < deadline,
  };
};

const useLicenseDeadline = (
  access?: Parameters<typeof useLicenseDeadlineState>[0]
) => useLicenseDeadlineState(access).beforeDeadline;

export default useLicenseDeadline;
