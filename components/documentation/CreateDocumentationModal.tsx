import { useState } from 'react';
import { useTranslation } from 'next-i18next';
import { Button } from '@/components/shadcn/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/shadcn/ui/dialog';
import { Input } from '@/components/shadcn/ui/input';
import { Label } from '@/components/shadcn/ui/label';
import { Stepper } from '@/components/shadcn/ui/stepper';
import {
  DOCUMENTATION_TEMPLATES,
  getTemplate,
} from '../../constants/documentationTemplates';
import { cn } from '@/components/shadcn/lib/utils';
import { docRequest, mutateDocumentation } from '@/hooks/useDocumentation';
import { toastError } from './utils';
import { TypeLabel } from './badges';

type Props = {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "Create & Link" passes a callback that links the new document. */
  onCreated?: (doc: { id: string; title: string }) => unknown;
  defaultLanguage?: string;
};

const CreateDocumentationModal = ({
  slug,
  open,
  onOpenChange,
  onCreated,
  defaultLanguage = 'en',
}: Props) => {
  const { t } = useTranslation(['common', 'documentation']);
  const [step, setStep] = useState(0);
  const [templateKey, setTemplateKey] = useState('empty');
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  const steps = [
    t('documentation:wizard.select-template'),
    t('documentation:wizard.enter-title'),
    t('documentation:wizard.review'),
  ];
  const template = getTemplate(templateKey);
  const titleError = titleTouched && !title.trim();

  const reset = () => {
    setStep(0);
    setTemplateKey('empty');
    setTitle('');
    setTitleTouched(false);
  };

  const next = async () => {
    if (step === 1 && !title.trim()) {
      setTitleTouched(true);
      return;
    }
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    setSaving(true);
    try {
      const doc = await docRequest<{ id: string; title: string }>(
        slug,
        '',
        'POST',
        {
          title: title.trim(),
          templateKey,
          language: defaultLanguage,
        }
      );
      await mutateDocumentation(slug);
      await onCreated?.(doc);
      onOpenChange(false);
      reset();
    } catch (error) {
      toastError(t, error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        onOpenChange(value);
        if (!value) reset();
      }}
    >
      <DialogContent className="max-w-[95vw] sm:max-w-2xl max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{t('documentation:create-document')}</DialogTitle>
          <DialogDescription className="sr-only">
            {t('documentation:wizard.description')}
          </DialogDescription>
        </DialogHeader>
        <Stepper steps={steps} currentStep={step} />

        <div className="w-full flex-1 min-h-0 overflow-y-auto pt-2">
          {step === 0 && (
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium text-slate-700 dark:text-slate-200">
                {t('documentation:wizard.select-template')}
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DOCUMENTATION_TEMPLATES.map((tpl) => (
                  <label
                    key={tpl.key}
                    className={cn(
                      'flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-left focus-within:ring-2 focus-within:ring-blue-500',
                      templateKey === tpl.key
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/40'
                    )}
                  >
                    <input
                      type="radio"
                      name="template"
                      className="sr-only"
                      checked={templateKey === tpl.key}
                      onChange={() => setTemplateKey(tpl.key)}
                    />
                    <span className="text-[13px] font-medium text-slate-900 dark:text-slate-100">
                      {t(`documentation:${tpl.nameKey}`)}
                    </span>
                    <span className="text-[12px] text-slate-500 dark:text-slate-400">
                      <TypeLabel value={tpl.type} />
                      {tpl.recommended
                        ? ` · ${t('documentation:wizard.recommended')}`
                        : ''}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {step === 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="doc-title">
                {t('documentation:field.title')}
              </Label>
              <Input
                id="doc-title"
                value={title}
                maxLength={200}
                autoFocus
                aria-invalid={titleError}
                aria-describedby={titleError ? 'doc-title-error' : undefined}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => setTitleTouched(true)}
              />
              {titleError && (
                <p
                  id="doc-title-error"
                  role="alert"
                  className="text-[12px] text-red-600 dark:text-red-400"
                >
                  {t('documentation:errors.title-required')}
                </p>
              )}
            </div>
          )}

          {step === 2 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
              <dt className="text-slate-500 dark:text-slate-400">
                {t('documentation:wizard.template')}
              </dt>
              <dd className="text-slate-900 dark:text-slate-100">
                {t(`documentation:${template.nameKey}`)}
              </dd>
              <dt className="text-slate-500 dark:text-slate-400">
                {t('documentation:field.title')}
              </dt>
              <dd className="min-w-0 break-words text-slate-900 dark:text-slate-100">
                {title}
              </dd>
              <dt className="text-slate-500 dark:text-slate-400">
                {t('documentation:field.type')}
              </dt>
              <dd className="text-slate-900 dark:text-slate-100">
                <TypeLabel value={template.type} />
              </dd>
              <dt className="text-slate-500 dark:text-slate-400">
                {t('documentation:field.classification')}
              </dt>
              <dd className="text-slate-900 dark:text-slate-100">
                {t(`documentation:classification.${template.classification}`)}
              </dd>
            </dl>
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
          <Button onClick={next} disabled={saving}>
            {step < 2 ? t('common:next') : t('documentation:create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CreateDocumentationModal;
