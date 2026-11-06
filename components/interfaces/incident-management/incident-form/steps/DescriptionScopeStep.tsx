import { useTranslation } from 'next-i18next';
import { IncidentTextField } from '../fields';

export default function DescriptionScopeStep() {
  const { t } = useTranslation(['common', 'incident']);
  return (
    <div className="space-y-4">
      <IncidentTextField
        name="Description"
        required
        multiline
        maxLength={2000}
        description={t('incident:descriptions.description')}
        placeholder={t('incident:placeholders.description')}
      />
      <IncidentTextField
        name="Scope"
        required
        multiline
        maxLength={2000}
        description={t('incident:descriptions.scope')}
        placeholder={t('incident:placeholders.scope')}
      />
      <IncidentTextField
        name="RootCause"
        multiline
        maxLength={2000}
        description={t('incident:descriptions.rootCause')}
      />
    </div>
  );
}
