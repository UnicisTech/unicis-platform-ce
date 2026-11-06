import { useTranslation } from 'next-i18next';
import { useFormContext, useWatch } from 'react-hook-form';
import { Checkbox } from '@/components/shadcn/ui/checkbox';
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/shadcn/ui/form';
import { IncidentTextField } from '../fields';
import type { IncidentReportFormValues } from '../types';

export default function LegalCrossBorderStep() {
  const { t } = useTranslation(['common', 'incident']);
  const {
    control,
    formState: { errors },
  } = useFormContext<IncidentReportFormValues>();
  const suspectedUnlawfulAct = useWatch({
    control,
    name: 'SuspectedUnlawfulAct',
  });
  const crossBorderImpact = useWatch({ control, name: 'CrossBorderImpact' });
  return (
    <div className="space-y-6">
      <fieldset className="space-y-4">
        <legend className="mb-3 text-sm font-medium">
          {t('incident:groups.legal')}
        </legend>
        <FormField
          control={control}
          name="SuspectedUnlawfulAct"
          render={({ field }) => (
            <FormItem>
              <div className="flex items-center gap-2">
                <FormControl>
                  <Checkbox
                    ref={field.ref}
                    name={field.name}
                    checked={field.value}
                    onCheckedChange={(checked) =>
                      field.onChange(checked === true)
                    }
                    onBlur={field.onBlur}
                  />
                </FormControl>
                <FormLabel>
                  {t('incident:fields.SuspectedUnlawfulAct')}
                </FormLabel>
              </div>
              <FormDescription>
                {t('incident:descriptions.unlawfulAct')}
              </FormDescription>
              <FormMessage role="alert" />
            </FormItem>
          )}
        />
        {(suspectedUnlawfulAct || errors.UnlawfulActDescription) && (
          <IncidentTextField
            name="UnlawfulActDescription"
            multiline
            required={suspectedUnlawfulAct}
            maxLength={2000}
          />
        )}
      </fieldset>
      <fieldset className="space-y-4">
        <legend className="mb-3 text-sm font-medium">
          {t('incident:groups.crossBorder')}
        </legend>
        <FormField
          control={control}
          name="CrossBorderImpact"
          render={({ field }) => (
            <FormItem>
              <div className="flex items-center gap-2">
                <FormControl>
                  <Checkbox
                    ref={field.ref}
                    name={field.name}
                    checked={field.value}
                    onCheckedChange={(checked) =>
                      field.onChange(checked === true)
                    }
                    onBlur={field.onBlur}
                  />
                </FormControl>
                <FormLabel>{t('incident:fields.CrossBorderImpact')}</FormLabel>
              </div>
              <FormDescription>
                {t('incident:descriptions.crossBorderImpact')}
              </FormDescription>
              <FormMessage role="alert" />
            </FormItem>
          )}
        />
        {(crossBorderImpact || errors.CrossBorderImpactDetails) && (
          <IncidentTextField
            name="CrossBorderImpactDetails"
            multiline
            required={crossBorderImpact}
            maxLength={2000}
          />
        )}
      </fieldset>
    </div>
  );
}
