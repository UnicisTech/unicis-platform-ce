import React from 'react';
import { useFormik } from 'formik';
import * as Yup from 'yup';
import toast from 'react-hot-toast';
import { useTranslation } from 'next-i18next';
import useCanAccess from 'hooks/useCanAccess';
import type { TeamWithSubscriptionDto } from 'types';
import useFrameworkAccess from '@/hooks/useFrameworkAccess';
import { getRequiredTier } from '@/lib/licensing/features';
import { mutate } from 'swr';
import { Label } from '@/components/shadcn/ui/label';
import { MultiSelect } from '@/components/shadcn/ui/multi-select';
import { Button } from '@/components/shadcn/ui/button';
import {
  ManagementCard,
  ManagementCardContent,
  ManagementCardHeader,
} from '@/components/shared';
import { Loader2 } from 'lucide-react';
import { isoOptions } from '@/lib/csc/csc-frameworks';
import { getTeamCscIso } from '@/lib/properties';

interface CSCSettingsProps {
  team: TeamWithSubscriptionDto;
}

const CSCSettings: React.FC<CSCSettingsProps> = ({ team }) => {
  const { t } = useTranslation('common');
  const canUpdate = useCanAccess(team.slug).canAccess('team', ['update']);
  const { canWriteFramework, error: accessError } = useFrameworkAccess(
    team.id,
    team.slug
  );
  const enabledFrameworks = getTeamCscIso(team.properties);

  const frameworkOptions = isoOptions.map((option) => {
    const unavailable = !canWriteFramework(option.value);
    // Retained paid selections can be removed or left unchanged after downgrade.
    const isDisabled = unavailable && !enabledFrameworks.includes(option.value);
    const message = unavailable
      ? ` - ${
          getRequiredTier({ kind: 'framework', name: option.value }) ===
          'ULTIMATE'
            ? t('csc-ultimate only')
            : t('csc-premium-and-ultimate only')
        }`
      : null;

    return {
      ...option,
      ...(isDisabled
        ? { isDisabled: true, label: option.label + message }
        : unavailable
          ? { label: option.label + message }
          : {}),
    };
  });

  const formik = useFormik({
    initialValues: {
      iso: enabledFrameworks,
    },
    validationSchema: Yup.object({
      iso: Yup.array(Yup.string().oneOf(isoOptions.map((o) => o.value)))
        .min(1, t('choose-iso-required'))
        .required(),
    }),
    enableReinitialize: true,
    onSubmit: async (values) => {
      try {
        const res = await fetch(`/api/teams/${team.slug}/csc/iso`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(values),
        });

        if (!res.ok) {
          const { error } = await res.json().catch(() => ({}));
          throw new Error(
            error?.message ? t(error.message) : t('errors.requestFailed')
          );
        }

        await mutate(`/api/teams/${team.slug}`);
        formik.resetForm({ values });
        toast.success(t('successfully-updated'));
      } catch (err: any) {
        toast.error(err?.message || t('errors.unexpectedError'));
      }
    },
  });

  return (
    <form onSubmit={formik.handleSubmit}>
      <ManagementCard>
        <ManagementCardHeader title={t('csc-settings')} />
        <ManagementCardContent className="space-y-4 p-4">
          <p>{t('csc-choose-iso')}</p>
          {accessError && (
            <p role="status" className="text-sm text-muted-foreground">
              {t('csc-access-unavailable')}
            </p>
          )}
          <div className="flex flex-col lg:flex-row gap-4">
            <div className="flex-1">
              <Label htmlFor="iso" className="sr-only">
                {t('iso')}
              </Label>
              <MultiSelect
                key={`${team.id}:${enabledFrameworks.join(',')}`}
                name="iso"
                options={frameworkOptions}
                value={formik.values.iso}
                onValueChange={(value: string[]) => {
                  formik.setFieldValue('iso', value);
                  formik.setFieldTouched('iso', true, false);
                }}
                defaultValue={enabledFrameworks}
                disabled={!canUpdate}
              />
            </div>
            <div className="items-center pt-0 flex justify-end">
              <Button
                type="submit"
                disabled={
                  !canUpdate ||
                  !formik.isValid ||
                  !formik.dirty ||
                  formik.isSubmitting
                }
              >
                {formik.isSubmitting && <Loader2 className="animate-spin" />}
                {t('choose')}
              </Button>
            </div>
          </div>
        </ManagementCardContent>
      </ManagementCard>
    </form>
  );
};

export default CSCSettings;
