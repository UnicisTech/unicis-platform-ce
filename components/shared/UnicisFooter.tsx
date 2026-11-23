const SITE_URL = 'https://www.unicis.tech/';
const PLATFORM_URL = 'https://www.unicis.tech/platform/';
const LOGO = '/unicis-platform-logo-hor-cropped.png';
const BRAND = 'Unicis.Tech';

export type UnicisFooterLabels = {
  poweredBy: string;
  tagline: string;
  learnMore: string;
};

/**
 * "Powered by <logo> | tagline Learn more" bar for public pages (Compliance
 * Portal, Policy Hub documents). Labels come from the caller's namespace.
 */
const UnicisFooter = ({
  labels,
  className = '',
}: {
  labels: UnicisFooterLabels;
  className?: string;
}) => (
  <footer
    className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-t border-slate-200 bg-slate-50 px-4 py-4 text-center text-[14px] text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 ${className}`}
  >
    <span className="inline-flex items-center gap-2">
      {labels.poweredBy}
      <a
        href={SITE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={BRAND}
        className="inline-flex"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={LOGO}
          alt={BRAND}
          width={783}
          height={218}
          className="h-8 w-auto"
        />
      </a>
    </span>
    <span
      aria-hidden
      className="hidden h-5 w-px bg-slate-300 dark:bg-slate-600 sm:block"
    />
    <span>
      {labels.tagline}{' '}
      <a
        href={PLATFORM_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300"
      >
        {labels.learnMore}
      </a>
    </span>
  </footer>
);

export default UnicisFooter;
