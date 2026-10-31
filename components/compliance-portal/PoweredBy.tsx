import { useTranslation } from 'next-i18next';

const BRAND = 'Unicis.Tech';
const SITE_URL = 'https://www.unicis.tech/';
const PLATFORM_URL = 'https://www.unicis.tech/platform/';
const LOGO = '/unicis-platform-logo-hor-cropped.png';

const PoweredBy = ({ className = '' }: { className?: string }) => {
  const { t } = useTranslation('compliance-portal');
  return (
    <footer
      className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-t border-slate-200 bg-slate-50 px-4 py-4 text-center text-[14px] text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 ${className}`}
    >
      <span className="inline-flex items-center gap-2">
        {t('powered-by')}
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
        {t('unicis-tagline', {
          defaultValue:
            'Open-Source GRC for Startups & SMEs. Stop losing deals to the trust gap.',
        })}{' '}
        <a
          href={PLATFORM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300"
        >
          {t('unicis-learn-more', { defaultValue: 'Learn more' })}
        </a>
      </span>
    </footer>
  );
};

export default PoweredBy;
