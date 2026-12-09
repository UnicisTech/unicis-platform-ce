import { useState } from 'react';
import { useTranslation } from 'next-i18next';
import toast from 'react-hot-toast';
import { Copy, Mail, Plus, Upload } from 'lucide-react';
import { Button } from '@/components/shadcn/ui/button';
import { Input } from '@/components/shadcn/ui/input';
import { Label } from '@/components/shadcn/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/shadcn/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/shadcn/ui/dialog';
import { Stepper } from '@/components/shadcn/ui/stepper';
import ConfirmationDialog from '@/components/shared/ConfirmationDialog';
import {
  docRequest,
  useRecipients,
  useRevisions,
  useShareLinks,
} from '@/hooks/useDocumentation';
import type { DocumentationDetails, ShareLinkInfo } from 'types/documentation';
import { ToneBadge } from './badges';
import { formatDate, toastError, versionLabel } from './utils';

const card =
  'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden';
const cardHead =
  'flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900';
const cardTitle =
  'text-[12px] font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide';

type ImportPreview = {
  valid: { line: number; name: string; email: string }[];
  invalid: { line: number; name: string; email: string; error?: string }[];
};

const RosterImportDialog = ({
  slug,
  docId,
  shareLinkId,
  open,
  onOpenChange,
  onDone,
}: {
  slug: string;
  docId: string;
  shareLinkId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: () => void;
}) => {
  const { t } = useTranslation(['common', 'documentation']);
  const [step, setStep] = useState(0);
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const steps = [
    t('documentation:roster.step-upload'),
    t('documentation:roster.step-preview'),
    t('documentation:roster.step-send'),
  ];

  const reset = () => {
    setStep(0);
    setCsv('');
    setPreview(null);
  };

  const next = async () => {
    try {
      if (step === 0) {
        if (!csv.trim()) {
          toast.error(t('documentation:roster.csv-required'));
          return;
        }
        setPreview(
          await docRequest<ImportPreview>(
            slug,
            `/${docId}/recipients/import`,
            'POST',
            { shareLinkId, csv, commit: false }
          )
        );
        setStep(1);
      } else if (step === 1) {
        if (!preview?.valid.length) {
          toast.error(t('documentation:roster.nothing-to-import'));
          return;
        }
        await docRequest(slug, `/${docId}/recipients/import`, 'POST', {
          shareLinkId,
          csv,
          commit: true,
        });
        setStep(2);
        onDone();
      } else {
        const r = await docRequest<{ sent: number; failed: number }>(
          slug,
          `/${docId}/recipients/invite`,
          'POST',
          { shareLinkId, confirm: true }
        );
        toast.success(
          t('documentation:roster.invited', { sent: r.sent, failed: r.failed })
        );
        onDone();
        onOpenChange(false);
        reset();
      }
    } catch (e) {
      toastError(t, e);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) reset();
      }}
    >
      <DialogContent className="max-w-[95vw] sm:max-w-2xl max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{t('documentation:roster.import')}</DialogTitle>
          <DialogDescription className="sr-only">
            {t('documentation:roster.import-description')}
          </DialogDescription>
        </DialogHeader>
        <Stepper steps={steps} currentStep={step} />
        <div className="w-full flex-1 min-h-0 overflow-y-auto pt-2 space-y-3">
          {step === 0 && (
            <>
              <p className="text-[13px] text-slate-600 dark:text-slate-300">
                <a
                  className="underline text-blue-700 dark:text-blue-400"
                  href={`/api/teams/${slug}/documentation/${docId}/recipients/template`}
                >
                  {t('documentation:roster.download-template')}
                </a>
              </p>
              <Label htmlFor="roster-file">
                {t('documentation:roster.csv-file')}
              </Label>
              <Input
                id="roster-file"
                type="file"
                accept=".csv,text/csv"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setCsv(await f.text());
                }}
              />
              <Label htmlFor="roster-text">
                {t('documentation:roster.csv-paste')}
              </Label>
              <textarea
                id="roster-text"
                rows={5}
                value={csv}
                onChange={(e) => setCsv(e.target.value)}
                placeholder="name,email"
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 font-mono text-[12px]"
              />
            </>
          )}
          {step === 1 && preview && (
            <>
              <p role="status" className="text-[13px]">
                {t('documentation:roster.preview-summary', {
                  valid: preview.valid.length,
                  invalid: preview.invalid.length,
                })}
              </p>
              {preview.invalid.length > 0 && (
                <ul className="space-y-1 text-[12px] text-red-700 dark:text-red-400">
                  {preview.invalid.map((r) => (
                    <li key={r.line}>
                      {t('documentation:roster.line', { line: r.line })}:{' '}
                      {r.email || r.name} —{' '}
                      {t(`documentation:roster.error-${r.error}`)}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {step === 2 && (
            <p className="text-[13px]">{t('documentation:roster.send-help')}</p>
          )}
        </div>
        <DialogFooter className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common:close')}
          </Button>
          {step === 1 && (
            <Button variant="outline" onClick={() => setStep(0)}>
              {t('common:back')}
            </Button>
          )}
          <Button onClick={next}>
            {step === 2 ? t('documentation:roster.send') : t('common:next')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const RosterSection = ({
  slug,
  doc,
  link,
}: {
  slug: string;
  doc: DocumentationDetails;
  link: ShareLinkInfo;
}) => {
  const { t } = useTranslation(['common', 'documentation']);
  const { recipients, mutate } = useRecipients(slug, doc.id, link.id);
  const [importOpen, setImportOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const emailInvalid =
    emailTouched && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const add = async () => {
    setEmailTouched(true);
    if (!name.trim() || emailInvalid || !email) return;
    try {
      await docRequest(slug, `/${doc.id}/recipients`, 'POST', {
        shareLinkId: link.id,
        name,
        email,
      });
      setName('');
      setEmail('');
      setEmailTouched(false);
      await mutate();
    } catch (e) {
      toastError(t, e);
    }
  };
  const confirmed = recipients.filter((r) => r.confirmed).length;

  return (
    <div className="p-4 space-y-3 border-t border-slate-100 dark:border-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          role="img"
          aria-label={t('documentation:roster.progress-label', {
            confirmed,
            total: recipients.length,
          })}
          className="text-[13px] font-medium"
        >
          {t('documentation:roster.progress', {
            confirmed,
            total: recipients.length,
          })}
        </p>
        {doc.viewer.canUsePaidFeatures && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setImportOpen(true)}
            >
              <Upload className="mr-1 h-4 w-4" aria-hidden="true" />
              {t('documentation:roster.import')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  const r = await docRequest<{ sent: number; failed: number }>(
                    slug,
                    `/${doc.id}/recipients/invite`,
                    'POST',
                    { shareLinkId: link.id, confirm: true }
                  );
                  toast.success(
                    t('documentation:roster.invited', {
                      sent: r.sent,
                      failed: r.failed,
                    })
                  );
                  await mutate();
                } catch (e) {
                  toastError(t, e);
                }
              }}
            >
              <Mail className="mr-1 h-4 w-4" aria-hidden="true" />
              {t('documentation:roster.send')}
            </Button>
          </div>
        )}
      </div>
      <div
        className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="h-full bg-green-600"
          style={{
            width: recipients.length
              ? `${(confirmed / recipients.length) * 100}%`
              : '0%',
          }}
        />
      </div>
      {doc.viewer.canUsePaidFeatures && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor={`rn-${link.id}`}>
              {t('documentation:roster.name')}
            </Label>
            <Input
              id={`rn-${link.id}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-9 w-44"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`re-${link.id}`}>
              {t('documentation:roster.email')}
            </Label>
            <Input
              id={`re-${link.id}`}
              type="email"
              value={email}
              aria-invalid={emailInvalid}
              aria-describedby={emailInvalid ? `re-err-${link.id}` : undefined}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setEmailTouched(true)}
              className="h-9 w-56"
            />
          </div>
          <Button size="sm" onClick={add}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
            {t('documentation:roster.add')}
          </Button>
        </div>
      )}
      {doc.viewer.canUsePaidFeatures && emailInvalid && (
        <p
          id={`re-err-${link.id}`}
          role="alert"
          className="text-[12px] text-red-600 dark:text-red-400"
        >
          {t('documentation:roster.error-INVALID_EMAIL')}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="min-w-full">
          <caption className="sr-only">
            {t('documentation:roster.title')}
          </caption>
          <thead>
            <tr>
              {['name', 'email', 'invited', 'status'].map((c) => (
                <th
                  key={c}
                  scope="col"
                  className="px-1.5 py-1.5 text-left text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide"
                >
                  {t(`documentation:roster.col-${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
            {recipients.map((r) => (
              <tr key={r.id}>
                <td className="px-1.5 py-1.5 text-[13px]">{r.name}</td>
                <td className="px-1.5 py-1.5 text-[12px] text-slate-600 dark:text-slate-300">
                  {r.email}
                </td>
                <td className="px-1.5 py-1.5 text-[12px] text-slate-600 dark:text-slate-300">
                  {r.invitedAt ? formatDate(r.invitedAt) : '—'}
                </td>
                <td className="px-1.5 py-1.5">
                  <ToneBadge tone={r.confirmed ? 'green' : 'amber'}>
                    {r.confirmed
                      ? t('documentation:ack.confirmed')
                      : t('documentation:ack.pending')}
                  </ToneBadge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <RosterImportDialog
        slug={slug}
        docId={doc.id}
        shareLinkId={link.id}
        open={doc.viewer.canUsePaidFeatures && importOpen}
        onOpenChange={setImportOpen}
        onDone={() => mutate()}
      />
    </div>
  );
};

const SharingPanel = ({
  slug,
  doc,
}: {
  slug: string;
  doc: DocumentationDetails;
}) => {
  const { t, i18n } = useTranslation(['common', 'documentation']);
  const { links, mutate } = useShareLinks(
    slug,
    doc.id,
    doc.viewer.canViewSharing
  );
  const { revisions } = useRevisions(slug, doc.id);
  const published = revisions.filter((r) => r.publishedAt);
  const [createOpen, setCreateOpen] = useState(false);
  const [mode, setMode] = useState<'OPEN' | 'ROSTER'>('OPEN');
  const [revisionId, setRevisionId] = useState('latest');
  const [expires, setExpires] = useState('');
  const [created, setCreated] = useState<string | null>(null);
  const [rosterCreated, setRosterCreated] = useState(false);
  const [revoking, setRevoking] = useState<ShareLinkInfo | null>(null);

  const canOpen =
    doc.classification === 'PUBLIC' || doc.classification === 'INTERNAL';
  const restricted = doc.classification === 'RESTRICTED';
  const disabledReason = !doc.viewer.sharingEnabled
    ? t('documentation:sharing.disabled-no-email')
    : doc.status !== 'PUBLISHED'
      ? t('documentation:sharing.not-published')
      : restricted
        ? t('documentation:sharing.restricted')
        : null;

  const create = async () => {
    try {
      const link = await docRequest<ShareLinkInfo>(
        slug,
        `/${doc.id}/share-links`,
        'POST',
        {
          mode,
          revisionId: revisionId === 'latest' ? null : revisionId,
          expiresAt: expires
            ? new Date(`${expires}T23:59:59.000Z`).toISOString()
            : null,
        }
      );
      setCreated(link.url ?? null);
      setRosterCreated(!link.url);
      await mutate();
    } catch (e) {
      toastError(t, e);
    }
  };

  const setVisibility = async (visibility: 'PUBLIC' | 'PRIVATE') => {
    try {
      await docRequest(slug, `/${doc.id}`, 'PUT', { visibility });
      toast.success(t('documentation:sharing.visibility-saved'));
      const { mutateDocumentation } = await import('@/hooks/useDocumentation');
      await mutateDocumentation(slug, doc.id);
    } catch (e) {
      toastError(t, e);
    }
  };

  return (
    <div className="space-y-4">
      <section className={card} aria-labelledby="sh-public">
        <div className={cardHead}>
          <h2 id="sh-public" className={cardTitle}>
            {t('documentation:sharing.public-page')}
          </h2>
        </div>
        <div className="p-4 space-y-2 text-[13px]">
          <p className="text-slate-600 dark:text-slate-300">
            {t('documentation:sharing.public-help')}
          </p>
          {doc.visibility === 'PUBLIC' ? (
            <>
              <p>
                <a
                  className="underline text-blue-700 dark:text-blue-400 break-all"
                  href={`/policies/${slug}/${doc.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {`/policies/${slug}/${doc.slug}`}
                  <span className="sr-only">
                    {' '}
                    {t('documentation:opens-in-new-tab')}
                  </span>
                </a>
              </p>
              {doc.viewer.canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setVisibility('PRIVATE')}
                >
                  {t('documentation:sharing.make-private')}
                </Button>
              )}
            </>
          ) : (
            doc.viewer.canEdit && (
              <Button
                size="sm"
                variant="outline"
                disabled={
                  doc.status !== 'PUBLISHED' || doc.classification !== 'PUBLIC'
                }
                onClick={() => setVisibility('PUBLIC')}
              >
                {t('documentation:sharing.make-public')}
              </Button>
            )
          )}
          {doc.viewer.canEdit &&
            (doc.status !== 'PUBLISHED' || doc.classification !== 'PUBLIC') &&
            doc.visibility !== 'PUBLIC' && (
              <p className="text-[12px] text-slate-500 dark:text-slate-400">
                {t('documentation:sharing.public-requires')}
              </p>
            )}
        </div>
      </section>

      <section className={card} aria-labelledby="sh-links">
        <div className={cardHead}>
          <h2 id="sh-links" className={cardTitle}>
            {t('documentation:sharing.links')}
          </h2>
          {doc.viewer.canShare && (
            <Button
              size="sm"
              disabled={!!disabledReason}
              onClick={() => {
                setCreated(null);
                setRosterCreated(false);
                setCreateOpen(true);
              }}
            >
              <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
              {t('documentation:sharing.create')}
            </Button>
          )}
        </div>
        {disabledReason && (
          <p
            role="status"
            className="px-4 pt-3 text-[13px] text-amber-700 dark:text-amber-400"
          >
            {disabledReason}
          </p>
        )}
        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
          {links.map((l) => {
            const inactive =
              !!l.revokedAt ||
              (l.expiresAt && new Date(l.expiresAt) < new Date());
            return (
              <li key={l.id}>
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0 text-[13px]">
                    <span className="font-medium">
                      {t(`documentation:sharing.mode-${l.mode}`)}
                    </span>
                    <span className="ml-2 text-[12px] text-slate-500 dark:text-slate-400">
                      {l.revisionId
                        ? t('documentation:sharing.pinned')
                        : t('documentation:sharing.latest')}{' '}
                      ·{' '}
                      {t('documentation:sharing.confirmed-count', {
                        count: l.confirmedCount,
                      })}
                      {l.expiresAt
                        ? ` · ${t('documentation:sharing.expires', { date: formatDate(l.expiresAt, i18n.language) })}`
                        : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <ToneBadge tone={inactive ? 'slate' : 'green'}>
                      {inactive
                        ? t('documentation:sharing.inactive')
                        : t('documentation:sharing.active')}
                    </ToneBadge>
                    {!inactive && doc.viewer.canShare && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setRevoking(l)}
                      >
                        {t('documentation:sharing.revoke')}
                      </Button>
                    )}
                  </div>
                </div>
                {l.mode === 'ROSTER' && !inactive && (
                  <RosterSection slug={slug} doc={doc} link={l} />
                )}
              </li>
            );
          })}
          {links.length === 0 && (
            <li className="px-4 py-6 text-center text-[13px] text-slate-500 dark:text-slate-400">
              {t('documentation:sharing.none')}
            </li>
          )}
        </ul>
      </section>

      <Dialog
        open={doc.viewer.canShare && createOpen}
        onOpenChange={setCreateOpen}
      >
        <DialogContent className="max-w-[95vw] sm:max-w-lg max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>{t('documentation:sharing.create')}</DialogTitle>
            <DialogDescription>
              {t('documentation:sharing.create-description')}
            </DialogDescription>
          </DialogHeader>
          <div className="w-full flex-1 min-h-0 overflow-y-auto space-y-4">
            {created ? (
              <div className="space-y-2" role="status">
                <p className="text-[13px]">
                  {t('documentation:sharing.copy-once')}
                </p>
                <div className="flex gap-2">
                  <Input
                    readOnly
                    value={created}
                    aria-label={t('documentation:sharing.link-url')}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={t('documentation:sharing.copy')}
                    onClick={async () => {
                      await navigator.clipboard.writeText(created);
                      toast.success(t('documentation:sharing.copied'));
                    }}
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ) : rosterCreated ? (
              <p role="status" className="text-[13px]">
                {t('documentation:sharing.roster-created')}
              </p>
            ) : (
              <>
                <fieldset className="space-y-2">
                  <legend className="text-[13px] font-medium">
                    {t('documentation:sharing.mode')}
                  </legend>
                  <label className="flex items-start gap-2 text-[13px]">
                    <input
                      type="radio"
                      name="mode"
                      disabled={!canOpen}
                      checked={mode === 'OPEN'}
                      onChange={() => setMode('OPEN')}
                    />
                    <span>
                      {t('documentation:sharing.mode-OPEN')}
                      <span className="block text-[12px] text-slate-500 dark:text-slate-400">
                        {canOpen
                          ? t('documentation:sharing.mode-OPEN-help')
                          : t('documentation:sharing.open-not-allowed')}
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2 text-[13px]">
                    <input
                      type="radio"
                      name="mode"
                      disabled={!doc.viewer.acknowledgementApplies}
                      checked={
                        mode === 'ROSTER' ||
                        (!canOpen && doc.viewer.acknowledgementApplies)
                      }
                      onChange={() => setMode('ROSTER')}
                    />
                    <span>
                      {t('documentation:sharing.mode-ROSTER')}
                      <span className="block text-[12px] text-slate-500 dark:text-slate-400">
                        {doc.viewer.acknowledgementApplies
                          ? t('documentation:sharing.mode-ROSTER-help')
                          : t('documentation:sharing.roster-not-applicable')}
                      </span>
                    </span>
                  </label>
                </fieldset>
                <div className="space-y-1.5">
                  <Label htmlFor="sh-rev">
                    {t('documentation:sharing.revision')}
                  </Label>
                  <Select value={revisionId} onValueChange={setRevisionId}>
                    <SelectTrigger id="sh-rev" className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="latest">
                        {t('documentation:sharing.latest')}
                      </SelectItem>
                      {published.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {versionLabel(r.versionNumber)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sh-exp">
                    {t('documentation:sharing.expiry')}
                  </Label>
                  <Input
                    id="sh-exp"
                    type="date"
                    value={expires}
                    onChange={(e) => setExpires(e.target.value)}
                    className="h-9 w-48"
                  />
                </div>
              </>
            )}
          </div>
          <DialogFooter className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {t('common:close')}
            </Button>
            {!created && !rosterCreated && (
              <Button onClick={create}>
                {t('documentation:sharing.create')}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        visible={doc.viewer.canShare && !!revoking}
        title={t('documentation:sharing.revoke')}
        onCancel={() => setRevoking(null)}
        onConfirm={async () => {
          if (!revoking) return;
          try {
            await docRequest(slug, `/${doc.id}/share-links`, 'DELETE', {
              shareLinkId: revoking.id,
            });
            await mutate();
          } catch (e) {
            toastError(t, e);
          }
          setRevoking(null);
        }}
        confirmText={t('documentation:sharing.revoke')}
      >
        {t('documentation:sharing.revoke-confirm')}
      </ConfirmationDialog>
    </div>
  );
};

export default SharingPanel;
