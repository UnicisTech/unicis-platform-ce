import { useTranslation } from 'next-i18next';
import { useCurrentAssetAccess } from '@/hooks/useAssetAccess';

const AssetLicenseNotice = ({ teamId }: { teamId?: string }) => {
  const { access, licensed, error, isLoading } = useCurrentAssetAccess(teamId);
  const { t } = useTranslation('fleet');
  if (isLoading || licensed || (!access && !error)) return null;
  return (
    <div
      role="status"
      className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <p className="font-medium">{t('license-read-only-title')}</p>
      <p className="mt-1">
        {error
          ? t('license-access-unavailable')
          : t('license-read-only-description')}
      </p>
    </div>
  );
};

export default AssetLicenseNotice;
