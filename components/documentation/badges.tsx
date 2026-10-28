import { useTranslation } from 'next-i18next';
import { Badge } from '@/components/shadcn/ui/badge';
import { cn } from '@/components/shadcn/lib/utils';

const TONES = {
  green:
    'bg-green-50 text-green-800 border-green-200 dark:bg-green-950 dark:text-green-300 dark:border-green-800',
  blue: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950 dark:text-blue-300 dark:border-blue-800',
  amber:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800',
  red: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-800',
  slate:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:border-slate-600',
} as const;

const DOTS = {
  green: 'bg-green-600',
  blue: 'bg-blue-600',
  amber: 'bg-amber-600',
  red: 'bg-red-600',
  slate: 'bg-slate-500',
} as const;

type Tone = keyof typeof TONES;

/** Text plus a dot, never colour alone (WCAG 1.4.1). */
export const ToneBadge = ({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
}) => (
  <Badge
    variant="outline"
    className={cn(
      'gap-1.5 whitespace-nowrap text-[11px] font-medium',
      TONES[tone],
      className
    )}
  >
    <span
      className={cn('h-1.5 w-1.5 rounded-full', DOTS[tone])}
      aria-hidden="true"
    />
    {children}
  </Badge>
);

const CLASSIFICATION_TONE: Record<string, Tone> = {
  PUBLIC: 'green',
  INTERNAL: 'blue',
  CONFIDENTIAL: 'amber',
  RESTRICTED: 'red',
};

export const ClassificationBadge = ({ value }: { value: string }) => {
  const { t } = useTranslation(['common', 'documentation']);
  return (
    <ToneBadge tone={CLASSIFICATION_TONE[value] ?? 'slate'}>
      {t(`documentation:classification.${value}`)}
    </ToneBadge>
  );
};

const STATUS_TONE: Record<string, Tone> = {
  DRAFT: 'slate',
  PUBLISHED: 'green',
  ARCHIVED: 'slate',
  IN_REVIEW: 'amber',
  CHANGE_REQUESTED: 'red',
  VALIDATED: 'blue',
  DEPRECATED: 'slate',
};

export const StatusBadge = ({
  value,
  kind = 'document',
}: {
  value: string;
  kind?: 'document' | 'revision';
}) => {
  const { t } = useTranslation(['common', 'documentation']);
  return (
    <ToneBadge tone={STATUS_TONE[value] ?? 'slate'}>
      {t(
        `documentation:${kind === 'revision' ? 'revision-status' : 'status'}.${value}`
      )}
    </ToneBadge>
  );
};

export const TypeLabel = ({ value }: { value: string }) => {
  const { t } = useTranslation(['common', 'documentation']);
  return <>{t(`documentation:type.${value}`)}</>;
};
