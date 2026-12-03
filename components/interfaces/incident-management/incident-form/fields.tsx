import { useTranslation } from 'next-i18next';
import { useFormContext } from 'react-hook-form';
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/shadcn/ui/form';
import { Input } from '@/components/shadcn/ui/input';
import { Textarea } from '@/components/shadcn/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/shadcn/ui/select';
import type { IncidentReportFormValues, IncidentTextFieldName } from './types';

export function IncidentTextField({
  name,
  description,
  placeholder,
  required = false,
  multiline = false,
  maxLength,
  type = 'text',
  min,
  max,
}: {
  name: IncidentTextFieldName;
  description?: string;
  placeholder?: string;
  required?: boolean;
  multiline?: boolean;
  maxLength?: number;
  type?: 'text' | 'date';
  min?: string;
  max?: string;
}) {
  const { t } = useTranslation(['common', 'incident']);
  const { control } = useFormContext<IncidentReportFormValues>();
  return (
    <FormField
      control={control}
      name={name}
      rules={{ required }}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t(`incident:fields.${name}`)}</FormLabel>
          <FormDescription className={description ? undefined : 'sr-only'}>
            {description ??
              (required ? t('required') : t('incident:descriptions.optional'))}
          </FormDescription>
          <FormControl>
            {multiline ? (
              <Textarea
                {...field}
                className="resize-y max-h-[20vh]"
                rows={4}
                maxLength={maxLength}
                placeholder={placeholder}
                aria-required={required}
              />
            ) : (
              <Input
                {...field}
                type={type}
                maxLength={maxLength}
                placeholder={placeholder}
                min={min}
                max={max}
                onClick={
                  type === 'date'
                    ? (event) => event.currentTarget.showPicker?.()
                    : undefined
                }
                aria-required={required}
              />
            )}
          </FormControl>
          <FormMessage role="alert" />
        </FormItem>
      )}
    />
  );
}

export function IncidentSelectField({
  name,
  options,
  disabled = false,
}: {
  name: 'Status' | 'Classification' | 'AttackType' | 'Severity' | 'ReporterId';
  options: { value: string; label: string }[];
  disabled?: boolean;
}) {
  const { t } = useTranslation(['common', 'incident']);
  const { control } = useFormContext<IncidentReportFormValues>();
  return (
    <FormField
      control={control}
      name={name}
      rules={{ required: true }}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t(`incident:fields.${name}`)}</FormLabel>
          <FormDescription className="sr-only">{t('required')}</FormDescription>
          <Select
            name={field.name}
            value={field.value}
            onValueChange={field.onChange}
            disabled={disabled}
          >
            <FormControl>
              <SelectTrigger
                ref={field.ref}
                onBlur={field.onBlur}
                aria-required="true"
              >
                <SelectValue placeholder={t('incident:placeholders.select')} />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormMessage role="alert" />
        </FormItem>
      )}
    />
  );
}
