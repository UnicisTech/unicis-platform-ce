import { useTranslation } from 'next-i18next';
import ModuleBadge from '@/components/shared/ModuleBadge';

/** PLM module badge for tasks linked to at least one document (list, Kanban). */
const TaskDocumentBadge = ({ count }: { count?: number }) => {
  const { t } = useTranslation(['common', 'documentation']);
  if (!count) return null;
  return (
    <span title={t('documentation:linking.documents-count', { count })}>
      <ModuleBadge propName="plm" />
      <span className="sr-only">
        {t('documentation:linking.documents-count', { count })}
      </span>
    </span>
  );
};

export default TaskDocumentBadge;
