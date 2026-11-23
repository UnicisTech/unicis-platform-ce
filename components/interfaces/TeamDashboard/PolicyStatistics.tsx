import Link from 'next/link';
import { useTranslation } from 'next-i18next';
import {
  ManagementCard,
  ManagementCardContent,
  ManagementCardHeader,
} from '@/components/shared';
import useCanAccess from 'hooks/useCanAccess';
import { useDocumentationDashboard } from '@/hooks/useDocumentation';
import { cn } from '@/components/shadcn/lib/utils';

const Tile = ({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: number;
  tone?: 'neutral' | 'amber' | 'red';
}) => (
  <div className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
    <p
      className={cn(
        'text-[18px] font-semibold leading-tight',
        tone === 'red' && value > 0 && 'text-red-700 dark:text-red-400',
        tone === 'amber' && value > 0 && 'text-amber-700 dark:text-amber-400',
        (tone === 'neutral' || value === 0) &&
          'text-slate-900 dark:text-slate-100'
      )}
    >
      {value}
    </p>
    <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
  </div>
);

/**
 * Policy Lifecycle Management figures for the Cybersecurity tab. Acknowledgement
 * coverage is the number shown to auditors; Members do not see evidence.
 */
export default function PolicyStatistics({ slug }: { slug: string }) {
  const { t } = useTranslation(['common', 'documentation']);
  const { canAccess } = useCanAccess(slug);
  const stats = useDocumentationDashboard(
    canAccess('documentation', ['read']) ? slug : undefined
  );

  if (!stats || stats.total === 0) return null;
  const { coverage } = stats;

  return (
    <ManagementCard className="mt-3">
      <ManagementCardHeader
        title={t('documentation:dashboard.stats-title')}
        action={
          <Link
            href={`/teams/${slug}/documentation`}
            className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline"
          >
            {t('documentation:dashboard.open')}
          </Link>
        }
      />
      <ManagementCardContent className="space-y-3 p-3">
        {coverage && (
          <div
            role="img"
            aria-label={t('documentation:dashboard.coverage-label', {
              acknowledged: coverage.acknowledged,
              expected: coverage.expected,
              percent: coverage.percent,
            })}
            className="w-full"
          >
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <span className="text-[12px] font-medium text-slate-700 dark:text-slate-200">
                {t('documentation:dashboard.coverage', {
                  percent: coverage.percent,
                })}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('documentation:dashboard.acknowledged-of', {
                  acknowledged: coverage.acknowledged,
                  expected: coverage.expected,
                })}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
              <div
                className={cn(
                  'h-full',
                  coverage.percent >= 80
                    ? 'bg-green-600'
                    : coverage.percent >= 50
                      ? 'bg-amber-500'
                      : 'bg-red-600'
                )}
                style={{ width: `${coverage.percent}%` }}
              />
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Tile
            label={t('documentation:dashboard.published-label')}
            value={stats.published}
          />
          <Tile
            label={t('documentation:dashboard.in-review')}
            value={stats.inReview}
          />
          <Tile
            label={t('documentation:dashboard.overdue')}
            value={stats.overdueReviews}
            tone="red"
          />
          <Tile
            label={t('documentation:dashboard.due-soon')}
            value={stats.dueSoonReviews}
            tone="amber"
          />
        </div>
      </ManagementCardContent>
    </ManagementCard>
  );
}
