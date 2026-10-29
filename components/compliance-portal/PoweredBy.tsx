import { useTranslation } from 'next-i18next';

const BRAND = 'Unicis.Tech';

const PoweredBy = ({ className = '' }: { className?: string }) => {
  const { t } = useTranslation('compliance-portal');
  return (
    <p
      className={`text-center text-[12px] text-slate-500 dark:text-slate-400 ${className}`}
    >
      {t('powered-by')}{' '}
      <a
        href="https://www.unicis.tech/"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-sky-700 underline dark:text-sky-300"
      >
        {BRAND}
      </a>
    </p>
  );
};

export default PoweredBy;
