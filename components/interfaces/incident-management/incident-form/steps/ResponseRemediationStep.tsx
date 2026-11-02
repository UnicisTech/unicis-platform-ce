import { useTranslation } from 'next-i18next';
import { IncidentTextField } from '../fields';

export default function ResponseRemediationStep() {
  const { t } = useTranslation(['common', 'incident']);
  return (
    <div className="space-y-4">
      <IncidentTextField
        name="CorrectiveActions"
        multiline
        maxLength={2000}
        description={t('incident:descriptions.correctiveActions')}
      />
      <IncidentTextField
        name="PreventiveActions"
        multiline
        maxLength={2000}
        description={t('incident:descriptions.preventiveActions')}
      />
    </div>
  );
}
