import toast from 'react-hot-toast';

/** Error codes are stable; messages come from the documentation namespace. */
export const toastError = (
  t: (key: string, options?: Record<string, unknown>) => string,
  error: unknown
) => {
  const code = (error as { code?: string })?.code;
  const message = (error as Error)?.message;
  toast.error(
    code
      ? t(`documentation:errors.${code}`, { defaultValue: message || code })
      : message || t('documentation:errors.GENERIC')
  );
};

/** Version labels are identifiers, not translatable text. */
export const versionLabel = (n: number | undefined | null) => `v${n ?? ''}`;

export const formatDate = (
  value: string | null | undefined,
  locale?: string
) =>
  value
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
        new Date(value)
      )
    : '—';

export const formatDateTime = (
  value: string | null | undefined,
  locale?: string
) =>
  value
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(value))
    : '—';
