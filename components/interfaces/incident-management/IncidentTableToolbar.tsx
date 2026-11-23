import { useId, type ReactNode } from 'react';
import { useTranslation } from 'next-i18next';
import {
  incidentClassifications,
  incidentSeverities,
  incidentStatuses,
} from 'types/incident';
import type { IncidentListFilters } from '@/lib/incident/list';
import { Label } from '@/components/shadcn/ui/label';
import { MultiSelect } from '@/components/shadcn/ui/multi-select';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/shadcn/ui/select';

const filterClassName =
  'min-w-0 [&>div]:min-w-0 [&>div>span]:min-w-0 [&>div>span]:truncate [&>div>svg]:shrink-0';

export default function IncidentTableToolbar({
  filters,
  onFiltersChange,
  perPage,
  onPerPageChange,
  actions,
}: {
  filters: IncidentListFilters;
  onFiltersChange: (filters: IncidentListFilters) => void;
  perPage: number;
  onPerPageChange: (perPage: number) => void;
  actions: ReactNode;
}) {
  const { t } = useTranslation(['common', 'incident']);
  const id = useId();
  return (
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 flex-wrap gap-2">
        {(
          [
            {
              key: 'statuses',
              values: incidentStatuses,
              namespace: 'status',
              label: t('filter-by-status'),
            },
            {
              key: 'severities',
              values: incidentSeverities,
              namespace: 'severity',
              label: t('incident:list.severity-filter'),
            },
            {
              key: 'classifications',
              values: incidentClassifications,
              namespace: 'classification',
              label: t('incident:list.classification-filter'),
            },
          ] as const
        ).map((filter) => (
          <div className="min-w-[150px] flex-1" key={filter.key}>
            <Label htmlFor={`${id}-${filter.key}`} className="sr-only">
              {filter.label}
            </Label>
            <MultiSelect
              id={`${id}-${filter.key}`}
              aria-label={filter.label}
              options={filter.values.map((value) => ({
                value,
                label: t(`incident:${filter.namespace}.${value}`),
              }))}
              defaultValue={filters[filter.key]}
              onValueChange={(selected) =>
                onFiltersChange({
                  ...filters,
                  [filter.key]: filter.values.filter((value) =>
                    selected.includes(value)
                  ),
                })
              }
              placeholder={filter.label}
              title={filter.label}
              className={filterClassName}
              maxCount={3}
            />
          </div>
        ))}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <div className="w-[100px]">
          <Select
            value={String(perPage)}
            onValueChange={(value) => onPerPageChange(Number(value))}
          >
            <SelectTrigger aria-label={t('per-page')} className="px-2 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[5, 10, 25, 50, 100].map((value) => (
                <SelectItem key={value} value={String(value)}>
                  {value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {actions}
      </div>
    </div>
  );
}
