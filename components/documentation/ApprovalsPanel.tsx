import { useState } from 'react';
import { useTranslation } from 'next-i18next';
import toast from 'react-hot-toast';
import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import { Button } from '@/components/shadcn/ui/button';
import { Input } from '@/components/shadcn/ui/input';
import { Label } from '@/components/shadcn/ui/label';
import { Textarea } from '@/components/shadcn/ui/textarea';
import { MultiSelect } from '@/components/shadcn/ui/multi-select';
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
import useTeamMembers from 'hooks/useTeamMembers';
import { docRequest, mutateDocumentation } from '@/hooks/useDocumentation';
import { REVIEW_CYCLES } from '@/lib/documentation/constants';
import type { ApiResponse } from 'types';
import type {
  DocumentationDetails,
  DocumentationRevisionDetails,
} from 'types/documentation';
import { StatusBadge } from './badges';
import { formatDate, formatDateTime, toastError, versionLabel } from './utils';

const card =
  'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden';
const cardHead =
  'px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900';
const cardTitle =
  'text-[12px] font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide';

type Props = {
  slug: string;
  doc: DocumentationDetails;
  revision: DocumentationRevisionDetails | null;
};

export const RequestApprovalDialog = ({
  slug,
  doc,
  revision,
  open,
  onOpenChange,
}: Props & { open: boolean; onOpenChange: (o: boolean) => void }) => {
  const { t } = useTranslation(['common', 'documentation']);
  const { members } = useTeamMembers(slug);
  const [step, setStep] = useState(0);
  const [approverIds, setApproverIds] = useState<string[]>(
    doc.approvers.filter((a) => a.role === 'APPROVER').map((a) => a.userId)
  );
  const [auditorIds, setAuditorIds] = useState<string[]>(
    doc.approvers.filter((a) => a.role === 'AUDITOR').map((a) => a.userId)
  );
  const [changelog, setChangelog] = useState(revision?.changelog ?? '');
  const [busy, setBusy] = useState(false);

  const approverOptions = (members ?? [])
    .filter((m) => m.role !== 'AUDITOR')
    .map((m) => ({ value: m.user.id, label: m.user.name }));
  const auditorOptions = (members ?? []).map((m) => ({
    value: m.user.id,
    label: m.user.name,
  }));
  const steps = [
    t('documentation:approvals.step-approvers'),
    t('documentation:approvals.step-changelog'),
    t('documentation:approvals.step-confirm'),
  ];
  const error =
    (step === 0 &&
      approverIds.length === 0 &&
      t('documentation:errors.APPROVER_REQUIRED')) ||
    (step === 1 &&
      !changelog.trim() &&
      t('documentation:errors.CHANGELOG_REQUIRED')) ||
    '';
  const [showError, setShowError] = useState(false);

  const next = async () => {
    if (error) {
      setShowError(true);
      return;
    }
    setShowError(false);
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    if (!revision) return;
    setBusy(true);
    try {
      await docRequest(slug, `/${doc.id}/approvers`, 'PUT', {
        approverIds,
        auditorIds,
      });
      await docRequest(
        slug,
        `/${doc.id}/revisions/${revision.id}/submit`,
        'POST',
        { changelog }
      );
      toast.success(t('documentation:approvals.submitted'));
      await mutateDocumentation(slug, doc.id);
      onOpenChange(false);
      setStep(0);
    } catch (e) {
      toastError(t, e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] sm:max-w-xl max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{t('documentation:approvals.request')}</DialogTitle>
          <DialogDescription className="sr-only">
            {t('documentation:approvals.request-description')}
          </DialogDescription>
        </DialogHeader>
        <Stepper steps={steps} currentStep={step} />
        <div className="w-full flex-1 min-h-0 overflow-y-auto pt-2 space-y-4">
          {step === 0 && (
            <>
              <div className="space-y-1.5">
                <Label>{t('documentation:approvals.approvers')}</Label>
                <MultiSelect
                  options={approverOptions}
                  defaultValue={approverIds}
                  onValueChange={setApproverIds}
                  placeholder={t('documentation:approvals.select-approvers')}
                />
                <p className="text-[12px] text-slate-500 dark:text-slate-400">
                  {t('documentation:approvals.auditor-note')}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label>{t('documentation:approvals.auditors')}</Label>
                <MultiSelect
                  options={auditorOptions}
                  defaultValue={auditorIds}
                  onValueChange={setAuditorIds}
                  placeholder={t('documentation:approvals.select-auditors')}
                />
              </div>
            </>
          )}
          {step === 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="ra-changelog">
                {t('documentation:field.changelog')}
              </Label>
              <Textarea
                id="ra-changelog"
                rows={4}
                value={changelog}
                onChange={(e) => setChangelog(e.target.value)}
                aria-invalid={showError && !!error}
                aria-describedby={showError && error ? 'ra-err' : undefined}
              />
            </div>
          )}
          {step === 2 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
              <dt className="text-slate-500 dark:text-slate-400">
                {t('documentation:column.version')}
              </dt>
              <dd>
                {versionLabel(revision?.versionNumber)} ·{' '}
                {revision ? t(`documentation:kind.${revision.kind}`) : ''}
              </dd>
              <dt className="text-slate-500 dark:text-slate-400">
                {t('documentation:approvals.approvers')}
              </dt>
              <dd className="min-w-0 break-words">
                {approverOptions
                  .filter((o) => approverIds.includes(o.value))
                  .map((o) => o.label)
                  .join(', ')}
              </dd>
              <dt className="text-slate-500 dark:text-slate-400">
                {t('documentation:field.changelog')}
              </dt>
              <dd className="min-w-0 break-words">{changelog}</dd>
            </dl>
          )}
          {showError && error && (
            <p
              id="ra-err"
              role="alert"
              className="text-[12px] text-red-600 dark:text-red-400"
            >
              {error}
            </p>
          )}
        </div>
        <DialogFooter className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common:close')}
          </Button>
          {step > 0 && (
            <Button variant="outline" onClick={() => setStep(step - 1)}>
              {t('common:back')}
            </Button>
          )}
          <Button onClick={next} disabled={busy}>
            {step < 2 ? t('common:next') : t('documentation:approvals.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const CompleteReviewDialog = ({
  slug,
  doc,
  open,
  onOpenChange,
}: {
  slug: string;
  doc: DocumentationDetails;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) => {
  const { t } = useTranslation(['common', 'documentation']);
  const [outcome, setOutcome] = useState<'NO_CHANGE' | 'CHANGE_NEEDED'>(
    'NO_CHANGE'
  );
  const [note, setNote] = useState('');
  const submit = async () => {
    try {
      await docRequest(slug, `/${doc.id}/review`, 'POST', { outcome, note });
      toast.success(t('documentation:review.completed'));
      await mutateDocumentation(slug, doc.id);
      onOpenChange(false);
    } catch (e) {
      toastError(t, e);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] sm:max-w-lg max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{t('documentation:review.complete')}</DialogTitle>
          <DialogDescription>
            {t('documentation:review.complete-description')}
          </DialogDescription>
        </DialogHeader>
        <div className="w-full flex-1 min-h-0 overflow-y-auto space-y-3">
          <fieldset className="space-y-2">
            <legend className="text-[13px] font-medium">
              {t('documentation:review.outcome')}
            </legend>
            {(['NO_CHANGE', 'CHANGE_NEEDED'] as const).map((o) => (
              <label key={o} className="flex items-center gap-2 text-[13px]">
                <input
                  type="radio"
                  name="outcome"
                  checked={outcome === o}
                  onChange={() => setOutcome(o)}
                />
                {t(`documentation:review.outcome-${o}`)}
              </label>
            ))}
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="rv-note">{t('documentation:review.note')}</Label>
            <Textarea
              id="rv-note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common:close')}
          </Button>
          <Button onClick={submit}>{t('common:save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const ApprovalsPanel = ({ slug, doc, revision }: Props) => {
  const { t, i18n } = useTranslation(['common', 'documentation']);
  const open = doc.openRevision;
  const [comment, setComment] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [cycle, setCycle] = useState<string>(doc.reviewCycle ?? 'none');
  const [date, setDate] = useState<string>(
    doc.reviewDate ? doc.reviewDate.slice(0, 10) : ''
  );
  const { data: audit } = useSWR<
    ApiResponse<
      {
        id: string;
        action: string;
        actorName: string | null;
        createdAt: string;
      }[]
    >
  >(
    doc.viewer.role !== 'MEMBER'
      ? `/api/teams/${slug}/documentation/${doc.id}/audit`
      : null,
    fetcher
  );

  const canDecide =
    doc.viewer.canUsePaidFeatures &&
    doc.viewer.isAssignedApprover &&
    open?.status === 'IN_REVIEW' &&
    !open.approvals.some((a) => a.userId === doc.viewer.userId);
  const myApprovals = open?.approvals ?? [];

  const decide = async (decision: 'APPROVED' | 'REJECTED') => {
    if (!open) return;
    if (decision === 'REJECTED' && !comment.trim()) {
      toast.error(t('documentation:errors.COMMENT_REQUIRED'));
      return;
    }
    try {
      await docRequest(
        slug,
        `/${doc.id}/revisions/${open.id}/decision`,
        'POST',
        { decision, comment }
      );
      toast.success(t('documentation:approvals.decision-saved'));
      setComment('');
      await mutateDocumentation(slug, doc.id);
    } catch (e) {
      toastError(t, e);
    }
  };

  const saveCycle = async () => {
    try {
      await docRequest(slug, `/${doc.id}/review`, 'PUT', {
        reviewCycle: cycle === 'none' ? null : cycle,
        reviewDate: date
          ? new Date(`${date}T00:00:00.000Z`).toISOString()
          : null,
      });
      toast.success(t('documentation:review.cycle-saved'));
      await mutateDocumentation(slug, doc.id);
    } catch (e) {
      toastError(t, e);
    }
  };

  return (
    <div className="space-y-4">
      <section className={card} aria-labelledby="ap-people">
        <div className={cardHead}>
          <h2 id="ap-people" className={cardTitle}>
            {t('documentation:approvals.people')}
          </h2>
        </div>
        <div className="p-4 space-y-2">
          {doc.approvers.length === 0 ? (
            <p className="text-[13px] text-slate-500 dark:text-slate-400">
              {t('documentation:approvals.none-assigned')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-700">
              {doc.approvers.map((a) => (
                <li
                  key={`${a.userId}-${a.role}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-[13px]"
                >
                  <span className="min-w-0 truncate">{a.name ?? a.email}</span>
                  <span className="text-[12px] text-slate-500 dark:text-slate-400">
                    {t(`documentation:approvals.role-${a.role}`)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {doc.viewer.canEdit &&
            open &&
            ['DRAFT', 'CHANGE_REQUESTED'].includes(open.status) && (
              <Button
                size="sm"
                onClick={() => setRequestOpen(true)}
                disabled={open.status === 'CHANGE_REQUESTED'}
              >
                {t('documentation:approvals.request')}
              </Button>
            )}
          {doc.viewer.canEdit && open?.status === 'CHANGE_REQUESTED' && (
            <p className="text-[12px] text-slate-500 dark:text-slate-400">
              {t('documentation:approvals.edit-to-resubmit')}
            </p>
          )}
        </div>
      </section>

      <section className={card} aria-labelledby="ap-current">
        <div className={cardHead}>
          <h2 id="ap-current" className={cardTitle}>
            {t('documentation:approvals.current-review')}
          </h2>
        </div>
        <div className="p-4 space-y-3">
          {!open ? (
            <p className="text-[13px] text-slate-500 dark:text-slate-400">
              {t('documentation:approvals.no-open')}
            </p>
          ) : (
            <>
              <p className="flex flex-wrap items-center gap-2 text-[13px]">
                {versionLabel(open.versionNumber)}{' '}
                <StatusBadge value={open.status} kind="revision" />
              </p>
              {myApprovals.length > 0 && (
                <ul className="space-y-2">
                  {myApprovals.map((a) => (
                    <li
                      key={a.userId}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-[13px]"
                    >
                      <span className="font-medium">{a.userName ?? '—'}</span>
                      {' · '}
                      <span>
                        {t(`documentation:approvals.decision-${a.decision}`)}
                      </span>
                      {' · '}
                      <span className="text-slate-500 dark:text-slate-400">
                        {formatDateTime(a.decidedAt, i18n.language)}
                      </span>
                      {a.comment && (
                        <p className="mt-1 break-words text-slate-600 dark:text-slate-300">
                          {a.comment}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {doc.viewer.isAssignedApprover &&
                open.status === 'IN_REVIEW' &&
                canDecide && (
                  <div className="space-y-2">
                    <Label htmlFor="ap-comment">
                      {t('documentation:approvals.comment')}
                    </Label>
                    <Textarea
                      id="ap-comment"
                      rows={3}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => decide('APPROVED')}>
                        {t('documentation:approvals.approve')}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => decide('REJECTED')}
                      >
                        {t('documentation:approvals.request-changes')}
                      </Button>
                    </div>
                  </div>
                )}
              {doc.viewer.canEdit &&
                ['IN_REVIEW', 'VALIDATED'].includes(open.status) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      try {
                        await docRequest(
                          slug,
                          `/${doc.id}/revisions/${open.id}/withdraw`,
                          'POST',
                          {}
                        );
                        await mutateDocumentation(slug, doc.id);
                        toast.success(t('documentation:approvals.withdrawn'));
                      } catch (e) {
                        toastError(t, e);
                      }
                    }}
                  >
                    {t('documentation:approvals.withdraw')}
                  </Button>
                )}
            </>
          )}
        </div>
      </section>

      <section className={card} aria-labelledby="ap-review">
        <div className={cardHead}>
          <h2 id="ap-review" className={cardTitle}>
            {t('documentation:review.title')}
          </h2>
        </div>
        <div className="p-4 space-y-3">
          <p className="text-[13px] text-slate-600 dark:text-slate-300">
            {doc.reviewDate
              ? t('documentation:review.next', {
                  date: formatDate(doc.reviewDate, i18n.language),
                })
              : t('documentation:review.not-scheduled')}
            {doc.reviewOverdue && (
              <strong className="ml-1 text-red-700 dark:text-red-400">
                ({t('documentation:overdue')})
              </strong>
            )}
          </p>
          {doc.viewer.canEdit && (
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rv-cycle">
                  {t('documentation:review.cycle')}
                </Label>
                <Select value={cycle} onValueChange={setCycle}>
                  <SelectTrigger id="rv-cycle" className="h-9 w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">
                      {t('documentation:review.cycle-none')}
                    </SelectItem>
                    {REVIEW_CYCLES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {t(`documentation:review.cycle-${c}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rv-date">
                  {t('documentation:review.date')}
                </Label>
                <Input
                  id="rv-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-9 w-44"
                />
              </div>
              <Button size="sm" onClick={saveCycle}>
                {t('common:save')}
              </Button>
            </div>
          )}
          {doc.status === 'PUBLISHED' &&
            doc.viewer.canUsePaidFeatures &&
            (doc.viewer.canEdit || doc.viewer.isAssignedApprover) && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReviewOpen(true)}
              >
                {t('documentation:review.complete')}
              </Button>
            )}
        </div>
      </section>

      {audit?.data && (
        <section className={card} aria-labelledby="ap-audit">
          <div className={cardHead}>
            <h2 id="ap-audit" className={cardTitle}>
              {t('documentation:audit.title')}
            </h2>
          </div>
          <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700">
            {audit.data.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-[12px]"
              >
                <span className="text-slate-700 dark:text-slate-200">
                  {t(`documentation:audit.action.${e.action}`, {
                    defaultValue: e.action,
                  })}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {e.actorName ?? '—'} ·{' '}
                  {formatDateTime(e.createdAt, i18n.language)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <RequestApprovalDialog
        slug={slug}
        doc={doc}
        revision={revision ?? open}
        open={doc.viewer.canEdit && requestOpen}
        onOpenChange={setRequestOpen}
      />
      <CompleteReviewDialog
        slug={slug}
        doc={doc}
        open={doc.viewer.canUsePaidFeatures && reviewOpen}
        onOpenChange={setReviewOpen}
      />
    </div>
  );
};

export default ApprovalsPanel;
