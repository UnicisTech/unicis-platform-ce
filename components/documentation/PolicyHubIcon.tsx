/**
 * Policy Lifecycle Management module icon. The blue mark is used in both
 * themes: sidebar items and cards keep a light background even in dark mode,
 * where the light-on-dark variant disappears. Decorative, so hidden from
 * assistive tech.
 */
const PolicyHubIcon = ({ className }: { className?: string }) => (
  <span className={className} aria-hidden="true">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img
      src="/unicis-policy-hub-logo.svg"
      alt=""
      className="block h-full w-full"
    />
  </span>
);

export default PolicyHubIcon;
