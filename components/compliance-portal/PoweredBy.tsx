import { useTranslation } from 'next-i18next';
import UnicisFooter from '@/components/shared/UnicisFooter';

const PoweredBy = ({ className = '' }: { className?: string }) => {
  const { t } = useTranslation('compliance-portal');
  return (
    <UnicisFooter
      className={className}
      labels={{
        poweredBy: t('powered-by'),
        tagline: t('unicis-tagline', {
          defaultValue:
            'Open-Source GRC for Startups & SMEs. Stop losing deals to the trust gap.',
        }),
        learnMore: t('unicis-learn-more', { defaultValue: 'Learn more' }),
      }}
    />
  );
};

export default PoweredBy;
