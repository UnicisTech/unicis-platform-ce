import { FEATURE_TIER } from '@/lib/licensing/features';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import toast from 'react-hot-toast';
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/shadcn/ui/button';
import { Input } from '@/components/shadcn/ui/input';
import { Label } from '@/components/shadcn/ui/label';
import { Textarea } from '@/components/shadcn/ui/textarea';
import { MultiSelect } from '@/components/shadcn/ui/multi-select';
import {
  ManagementCard,
  ManagementCardContent,
  ManagementCardHeader,
} from '@/components/shared';
import ConfirmationDialog from '@/components/shared/ConfirmationDialog';
import CopyToClipboardButton from '@/components/shared/CopyToClipboardButton';
import { UpgradeGate } from '@/components/shared/UpgradeGate';
import { Error as ErrorState, Loading } from '@/components/shared';
import useCanAccess from 'hooks/useCanAccess';
import { isoValueToLabel } from '@/lib/csc/csc-frameworks';
import type { ISO } from 'types';
import type { PortalView } from '@/lib/compliance-portal/dto';
import {
  portalRequest,
  useCompliancePortal,
  type AssuranceStatus,
  type PortalSettings as PortalSettingsData,
} from '@/hooks/useCompliancePortal';

const Switch = ({
  id,
  checked,
  onChange,
  disabled,
  label,
}: {
  id: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
}) => (
  <label
    htmlFor={id}
    className="flex items-center justify-between gap-3 text-[13px] text-slate-800 dark:text-slate-200"
  >
    <span>{label}</span>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${
        checked
          ? 'border-primary bg-primary dark:border-blue-500 dark:bg-blue-500'
          : 'border-slate-300 bg-slate-200 dark:border-slate-600 dark:bg-slate-700'
      }`}
    >
      <span
        aria-hidden
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </button>
  </label>
);

const STATUSES: AssuranceStatus[] = [
  'SELF_ASSESSED',
  'IN_PROGRESS',
  'AUDITED',
  'CERTIFIED',
];

const uploadCertificate = async (
  slug: string,
  frameworkKey: string,
  file: File
) => {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(
    `/api/teams/${slug}/compliance-portal/certificate?frameworkKey=${encodeURIComponent(frameworkKey)}`,
    { method: 'POST', body: form }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || 'Upload failed');
};

const FrameworkAssuranceRow = ({
  slug,
  frameworkKey,
  label,
  saved,
  canEdit,
  onChanged,
}: {
  slug: string;
  frameworkKey: string;
  label: string;
  saved?: NonNullable<PortalSettingsData['portal']>['frameworks'][number];
  canEdit: boolean;
  onChanged: () => void;
}) => {
  const { t } = useTranslation('compliance-portal');
  const [status, setStatus] = useState<AssuranceStatus>(
    saved?.status ?? 'SELF_ASSESSED'
  );
  const [body, setBody] = useState(saved?.body ?? '');
  const [scope, setScope] = useState(saved?.scope ?? '');
  const [validUntil, setValidUntil] = useState(
    saved?.validUntil ? saved.validUntil.slice(0, 10) : ''
  );
  const [busy, setBusy] = useState(false);
  const attested = status === 'CERTIFIED' || status === 'AUDITED';

  const submit = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      onChanged();
      toast.success(t('assurance.saved'));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <legend className="px-1 text-[13px] font-semibold">{label}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`as-status-${frameworkKey}`}>
            {t('assurance.status')}
          </Label>
          <select
            id={`as-status-${frameworkKey}`}
            value={status}
            disabled={!canEdit}
            onChange={(e) => setStatus(e.target.value as AssuranceStatus)}
            className="min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2 text-[14px] dark:border-slate-600 dark:bg-slate-800"
          >
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`assurance.${value}`)}
              </option>
            ))}
          </select>
        </div>
        {attested && (
          <div className="space-y-1">
            <Label htmlFor={`as-valid-${frameworkKey}`}>
              {t('assurance.valid-until-label')}
            </Label>
            <Input
              id={`as-valid-${frameworkKey}`}
              type="date"
              value={validUntil}
              disabled={!canEdit}
              onChange={(e) => setValidUntil(e.target.value)}
            />
          </div>
        )}
        {attested && (
          <div className="space-y-1">
            <Label htmlFor={`as-body-${frameworkKey}`}>
              {t('assurance.body-label')}
            </Label>
            <Input
              id={`as-body-${frameworkKey}`}
              maxLength={120}
              value={body}
              disabled={!canEdit}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
        )}
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor={`as-scope-${frameworkKey}`}>
            {t('assurance.scope-label')}
          </Label>
          <Input
            id={`as-scope-${frameworkKey}`}
            maxLength={300}
            value={scope}
            disabled={!canEdit}
            onChange={(e) => setScope(e.target.value)}
          />
        </div>
      </div>
      {attested && (
        <div className="space-y-2 rounded-md bg-slate-50 p-3 dark:bg-slate-800/60">
          <Label htmlFor={`as-cert-${frameworkKey}`}>
            {t('assurance.certificate-label')}
          </Label>
          {saved?.status !== status ? (
            <p className="text-[12px] text-slate-500 dark:text-slate-400">
              {t('assurance.certificate-save-first')}
            </p>
          ) : (
            <>
              {saved.certificate && (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                  <span className="break-all font-medium">
                    {saved.certificate.filename}
                  </span>
                  <a
                    className="inline-flex items-center gap-1 text-sky-700 hover:underline dark:text-sky-300"
                    href={`/api/teams/${slug}/compliance-portal/certificate?frameworkKey=${encodeURIComponent(frameworkKey)}`}
                  >
                    <ArrowDownTrayIcon className="h-4 w-4" aria-hidden />
                    {t('assurance.download-certificate')}
                  </a>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={busy}
                      className="text-red-700 hover:underline dark:text-red-400"
                      onClick={() =>
                        submit(() =>
                          fetch(
                            `/api/teams/${slug}/compliance-portal/certificate?frameworkKey=${encodeURIComponent(frameworkKey)}`,
                            { method: 'DELETE' }
                          ).then((r) => {
                            if (!r.ok) throw new Error('Request failed');
                          })
                        )
                      }
                    >
                      {t('assurance.certificate-remove')}
                    </button>
                  )}
                </p>
              )}
              {canEdit && (
                <input
                  id={`as-cert-${frameworkKey}`}
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={busy}
                  className="block w-full text-[13px] file:mr-3 file:min-h-[36px] file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:text-[13px] dark:file:border-slate-600 dark:file:bg-slate-800"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      submit(() => uploadCertificate(slug, frameworkKey, file));
                    }
                  }}
                />
              )}
              <p className="text-[12px] text-slate-500 dark:text-slate-400">
                {t('assurance.certificate-hint')}
              </p>
            </>
          )}
        </div>
      )}
      {!attested && saved?.certificate && (
        <p className="text-[12px] text-slate-500 dark:text-slate-400">
          {t('assurance.certificate-hidden')}
        </p>
      )}
      {canEdit && (
        <div className="flex justify-end gap-2">
          {saved && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                submit(() =>
                  portalRequest(slug, '/frameworks', 'DELETE', { frameworkKey })
                )
              }
            >
              {t('assurance.reset')}
            </Button>
          )}
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              submit(() =>
                portalRequest(slug, '/frameworks', 'PUT', {
                  frameworkKey,
                  status,
                  body: attested ? body.trim() || null : null,
                  scope: scope.trim() || null,
                  validUntil:
                    attested && validUntil
                      ? new Date(`${validUntil}T23:59:59Z`).toISOString()
                      : null,
                })
              )
            }
          >
            {t('common:save')}
          </Button>
        </div>
      )}
    </fieldset>
  );
};

const PortalSettings = ({ slug }: { slug: string }) => {
  const { t } = useTranslation(['compliance-portal', 'common']);
  const router = useRouter();
  const { canAccess } = useCanAccess(slug);
  const canEdit = canAccess('compliance_portal', ['update']);
  const { settings, error, isLoading, mutate } = useCompliancePortal(slug);

  const [busy, setBusy] = useState(false);
  const [enableCounts, setEnableCounts] = useState<PortalView | null>(null);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  // MultiSelect keeps its own selection from defaultValue, so remount it
  // whenever the saved settings are loaded into the form.
  const [formVersion, setFormVersion] = useState(0);
  const [form, setForm] = useState({
    contactEmail: '',
    introText: '',
    frameworkKeys: [] as string[],
    showSubprocessors: true,
    showControlStatus: true,
    showPolicies: true,
    showPrivacy: false,
  });

  const portal = settings?.portal ?? null;
  useEffect(() => {
    if (!portal) return;
    setForm({
      contactEmail: portal.contactEmail ?? '',
      introText: portal.introText ?? '',
      frameworkKeys: portal.frameworkKeys,
      showSubprocessors: portal.showSubprocessors,
      showControlStatus: portal.showControlStatus,
      showPolicies: portal.showPolicies,
      showPrivacy: portal.showPrivacy,
    });
    setFormVersion((v) => v + 1);
  }, [portal]);

  if (isLoading) return <Loading />;
  if (error) return <ErrorState message={error.message} />;
  if (!settings) return null;

  const link = portal
    ? `${settings.appUrl || window.location.origin}/compliance/${portal.portalSlug}`
    : null;

  const run = async (action: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await action();
      await mutate();
      if (success) toast.success(success);
    } catch (err) {
      toast.error((err as Error).message || t('common:errors.unexpectedError'));
    } finally {
      setBusy(false);
    }
  };

  const startEnable = async () => {
    setBusy(true);
    try {
      setEnableCounts(await portalRequest<PortalView>(slug, '/preview', 'GET'));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onToggle = (next: boolean) => {
    if (next) return startEnable();
    return run(
      () => portalRequest(slug, '/toggle', 'POST', { enabled: false }),
      t('toasts.disabled')
    );
  };

  const exclusionIds = new Set(
    (portal?.exclusions ?? []).map((e) => `${e.kind}:${e.sourceId}`)
  );
  const toggleExclusion = (kind: 'SUBPROCESSOR' | 'POLICY', sourceId: string) =>
    run(() =>
      portalRequest(
        slug,
        '/exclusions',
        exclusionIds.has(`${kind}:${sourceId}`) ? 'DELETE' : 'POST',
        { kind, sourceId }
      )
    );

  const save = () =>
    run(
      () =>
        portalRequest(slug, '', 'PUT', {
          ...form,
          contactEmail: form.contactEmail.trim() || null,
          introText: form.introText.trim() || null,
        }),
      t('toasts.saved')
    );

  const frameworkOptions = settings.activatedFrameworks.map((value) => ({
    value,
    label: isoValueToLabel(value as ISO) ?? value,
  }));

  return (
    <div className="space-y-6">
      {!settings.entitled && (
        <UpgradeGate
          featureName={t('title')}
          description={t('locked.description')}
          requiredPlan={FEATURE_TIER.compliancePortal}
          onUpgrade={() => router.push(`/teams/${slug}/settings`)}
        />
      )}

      <ManagementCard>
        <ManagementCardHeader
          title={t('title')}
          description={t('settings.description')}
        />
        <ManagementCardContent className="space-y-4 p-4">
          <Switch
            id="portal-enabled"
            label={t('settings.enable')}
            checked={!!portal?.enabled}
            disabled={
              !canEdit || (!settings.entitled && !portal?.enabled) || busy
            }
            onChange={onToggle}
          />
          {!canEdit && (
            <p className="text-[12px] text-slate-500">
              {t('settings.read-only')}
            </p>
          )}

          {link && (
            <div className="space-y-1">
              <Label htmlFor="portal-link">{t('settings.public-link')}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="portal-link"
                  readOnly
                  value={link}
                  className="flex-1 min-w-[220px]"
                />
                <CopyToClipboardButton value={link} />
                {portal?.enabled && (
                  <Button variant="outline" size="sm" asChild>
                    <a href={link} target="_blank" rel="noopener noreferrer">
                      {t('settings.open')}
                    </a>
                  </Button>
                )}
                {canEdit && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => setConfirmRegenerate(true)}
                  >
                    {t('settings.regenerate')}
                  </Button>
                )}
              </div>
              {!portal?.enabled && (
                <p className="text-[12px] text-slate-500">
                  {t('settings.disabled-note')}
                </p>
              )}
            </div>
          )}

          <Button variant="outline" size="sm" asChild>
            <Link href={`/teams/${slug}/compliance-portal/preview`}>
              {t('settings.preview')}
            </Link>
          </Button>
        </ManagementCardContent>
      </ManagementCard>

      <ManagementCard>
        <ManagementCardHeader title={t('settings.content')} />
        <ManagementCardContent className="space-y-4 p-4">
          <div className="space-y-3">
            <Switch
              id="show-subprocessors"
              label={t('settings.show-subprocessors')}
              checked={form.showSubprocessors}
              disabled={!canEdit}
              onChange={(v) => setForm({ ...form, showSubprocessors: v })}
            />
            <Switch
              id="show-controls"
              label={t('settings.show-controls')}
              checked={form.showControlStatus}
              disabled={!canEdit}
              onChange={(v) => setForm({ ...form, showControlStatus: v })}
            />
            <Switch
              id="show-policies"
              label={t('settings.show-policies')}
              checked={form.showPolicies}
              disabled={!canEdit}
              onChange={(v) => setForm({ ...form, showPolicies: v })}
            />
            <Switch
              id="show-privacy"
              label={t('settings.show-privacy')}
              checked={form.showPrivacy}
              disabled={!canEdit}
              onChange={(v) => setForm({ ...form, showPrivacy: v })}
            />
            <p className="text-[12px] text-slate-500">
              {t('settings.show-privacy-hint')}
            </p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="portal-frameworks">
              {t('settings.frameworks')}
            </Label>
            <MultiSelect
              key={formVersion}
              name="portal-frameworks"
              options={frameworkOptions}
              value={form.frameworkKeys}
              onValueChange={(v: string[]) =>
                setForm({ ...form, frameworkKeys: v })
              }
              defaultValue={form.frameworkKeys}
              disabled={!canEdit}
            />
            <p className="text-[12px] text-slate-500">
              {t('settings.frameworks-hint')}
            </p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="portal-contact">{t('settings.contact')}</Label>
            <Input
              id="portal-contact"
              type="email"
              value={form.contactEmail}
              disabled={!canEdit}
              onChange={(e) =>
                setForm({ ...form, contactEmail: e.target.value })
              }
            />
            <p className="text-[12px] text-slate-500">
              {t('settings.contact-hint')}
            </p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="portal-intro">{t('settings.intro')}</Label>
            <Textarea
              id="portal-intro"
              maxLength={500}
              rows={3}
              value={form.introText}
              disabled={!canEdit}
              onChange={(e) => setForm({ ...form, introText: e.target.value })}
            />
            <p className="text-[12px] text-slate-500">
              {t('settings.intro-hint', { count: form.introText.length })}
            </p>
          </div>

          {canEdit && (
            <div className="flex justify-end">
              <Button onClick={save} disabled={busy || !settings.entitled}>
                {busy && <Loader2 className="animate-spin" />}
                {t('common:save')}
              </Button>
            </div>
          )}
        </ManagementCardContent>
      </ManagementCard>

      {portal && portal.frameworkKeys.length > 0 && (
        <ManagementCard>
          <ManagementCardHeader
            title={t('assurance.title')}
            description={t('assurance.description')}
          />
          <ManagementCardContent className="space-y-4 p-4">
            {portal.frameworkKeys.map((key) => (
              <FrameworkAssuranceRow
                key={`${key}:${formVersion}`}
                slug={slug}
                frameworkKey={key}
                label={isoValueToLabel(key as ISO) ?? key}
                saved={portal.frameworks.find((f) => f.frameworkKey === key)}
                canEdit={canEdit}
                onChanged={() => mutate()}
              />
            ))}
          </ManagementCardContent>
        </ManagementCard>
      )}

      <ManagementCard>
        <ManagementCardHeader
          title={t('exclusions.title')}
          description={t('exclusions.description')}
        />
        <ManagementCardContent className="space-y-5 p-4">
          <div>
            <h3 className="text-[13px] font-semibold mb-2">
              {t('nav.subprocessors')}
            </h3>
            {settings.candidates.subprocessors.length === 0 ? (
              <p className="text-[12px] text-slate-500">
                {t('exclusions.none-subprocessors')}
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                {settings.candidates.subprocessors.map((s) => {
                  const hidden = exclusionIds.has(`SUBPROCESSOR:${s.sourceId}`);
                  return (
                    <li
                      key={s.sourceId}
                      className="flex items-center justify-between gap-3 py-2 text-[13px]"
                    >
                      <span
                        className={hidden ? 'line-through text-slate-400' : ''}
                      >
                        {s.name}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canEdit || busy}
                        onClick={() =>
                          toggleExclusion('SUBPROCESSOR', s.sourceId)
                        }
                      >
                        {hidden ? t('exclusions.show') : t('exclusions.hide')}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            {settings.candidates.incomplete.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[12px] text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100">
                <p className="font-medium">{t('exclusions.incomplete')}</p>
                <ul className="mt-1 list-disc pl-4">
                  {settings.candidates.incomplete.map((r) => (
                    <li key={r.taskId}>
                      <Link
                        className="underline"
                        href={`/teams/${slug}/tasks/${r.taskNumber ?? ''}`}
                      >
                        {t('exclusions.record', {
                          number: r.taskNumber ?? r.taskId,
                        })}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div>
            <h3 className="text-[13px] font-semibold mb-2">
              {t('nav.policies')}
            </h3>
            {settings.candidates.policies.length === 0 ? (
              <p className="text-[12px] text-slate-500">
                {t('exclusions.none-policies')}
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                {settings.candidates.policies.map((p) => {
                  const hidden = exclusionIds.has(`POLICY:${p.id}`);
                  return (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-3 py-2 text-[13px]"
                    >
                      <span
                        className={hidden ? 'line-through text-slate-400' : ''}
                      >
                        {p.title}
                        {p.reviewOverdue && (
                          <span className="ml-2 text-[12px] text-amber-700 dark:text-amber-300">
                            {t('exclusions.review-overdue')}
                          </span>
                        )}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canEdit || busy}
                        onClick={() => toggleExclusion('POLICY', p.id)}
                      >
                        {hidden ? t('exclusions.show') : t('exclusions.hide')}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </ManagementCardContent>
      </ManagementCard>

      <ConfirmationDialog
        visible={!!enableCounts}
        title={t('enable-dialog.title')}
        confirmText={t('enable-dialog.confirm')}
        onCancel={() => setEnableCounts(null)}
        onConfirm={async () => {
          setEnableCounts(null);
          await run(
            () => portalRequest(slug, '/toggle', 'POST', { enabled: true }),
            t('toasts.enabled')
          );
        }}
      >
        <div className="space-y-2 text-[13px]">
          <p>{t('enable-dialog.body')}</p>
          <ul className="list-disc pl-5">
            {enableCounts?.subprocessors && (
              <li>
                {t('enable-dialog.subprocessors', {
                  count: enableCounts.subprocessors.length,
                })}
              </li>
            )}
            {enableCounts?.controlStatus && (
              <li>
                {t('enable-dialog.frameworks', {
                  count: enableCounts.controlStatus.length,
                })}
              </li>
            )}
            {enableCounts?.policies && (
              <li>
                {t('enable-dialog.policies', {
                  count: enableCounts.policies.length,
                })}
              </li>
            )}
          </ul>
        </div>
      </ConfirmationDialog>

      <ConfirmationDialog
        visible={confirmRegenerate}
        title={t('regenerate-dialog.title')}
        confirmText={t('regenerate-dialog.confirm')}
        onCancel={() => setConfirmRegenerate(false)}
        onConfirm={async () => {
          setConfirmRegenerate(false);
          await run(
            () => portalRequest(slug, '/regenerate-slug', 'POST'),
            t('toasts.regenerated')
          );
        }}
      >
        <p className="text-[13px]">{t('regenerate-dialog.body')}</p>
      </ConfirmationDialog>
    </div>
  );
};

export default PortalSettings;
