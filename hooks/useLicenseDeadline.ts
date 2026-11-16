import { useEffect, useState } from 'react';

/** Polling is not sufficient for a known expiry/grace deadline. */
const useLicenseDeadline = (access?: {
  expiresAt: string | null;
  graceUntil: string | null;
}) => {
  const [observedAt, observe] = useState(Date.now);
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
      if (time < deadline)
        timer = setTimeout(check, Math.min(deadline - time, 2147483647));
    };
    timer = setTimeout(check, 0);
    return () => clearTimeout(timer);
  }, [deadline]);
  return Number.isFinite(deadline) && observedAt < deadline;
};

export default useLicenseDeadline;
