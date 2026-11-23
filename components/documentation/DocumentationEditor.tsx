import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'next-i18next';
import toast from 'react-hot-toast';
import { Paperclip, Trash2 } from 'lucide-react';
import { Button } from '@/components/shadcn/ui/button';
import { Input } from '@/components/shadcn/ui/input';
import { Label } from '@/components/shadcn/ui/label';
import { Textarea } from '@/components/shadcn/ui/textarea';
import { MDEditor } from '@/components/shared/uiw/Markdown';
import { diffText } from '@/lib/documentation/diff';
import { docRequest, mutateDocumentation } from '@/hooks/useDocumentation';
import type {
  DocumentationDetails,
  DocumentationRevisionDetails,
} from 'types/documentation';
import DiffView from './DiffView';
import { toastError } from './utils';

type Props = {
  slug: string;
  doc: DocumentationDetails;
  /** The open draft, or the published revision a new draft starts from. */
  base: DocumentationRevisionDetails;
  onClose: () => void;
};

const storageKey = (docId: string) => `documentation-draft:${docId}`;

/**
 * Explicit saves create revisions (spec 5.6). Local autosave keeps unsaved text
 * in this browser only and never creates a revision.
 */
const DocumentationEditor = ({ slug, doc, base, onClose }: Props) => {
  const { t } = useTranslation(['common', 'documentation']);
  const [title, setTitle] = useState(base.title);
  const [content, setContent] = useState(base.content);
  const [kind, setKind] = useState<'MINOR' | 'MAJOR'>('MINOR');
  const [changelog, setChangelog] = useState('');
  const [showDiff, setShowDiff] = useState(false);
  const [saving, setSaving] = useState(false);
  const [titleTouched, setTitleTouched] = useState(false);
  const [restored, setRestored] = useState(false);
  const [draftRevision, setDraftRevision] = useState<{
    id: string;
    versionNumber: number;
  } | null>(
    base.status === 'PUBLISHED'
      ? null
      : { id: base.id, versionNumber: base.versionNumber }
  );
  const fileInput = useRef<HTMLInputElement>(null);

  // Restore an unsaved local draft for the same base version
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey(doc.id));
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        title: string;
        content: string;
        base: number;
      };
      if (
        saved.base === base.versionNumber &&
        (saved.title !== base.title || saved.content !== base.content)
      ) {
        setTitle(saved.title);
        setContent(saved.content);
        setRestored(true);
      }
    } catch {
      /* storage unavailable: editing still works */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          storageKey(doc.id),
          JSON.stringify({ title, content, base: base.versionNumber })
        );
      } catch {
        /* ignore */
      }
    }, 800);
    return () => window.clearTimeout(id);
  }, [title, content, doc.id, base.versionNumber]);

  const diff = useMemo(
    () => (showDiff ? diffText(base.content, content) : null),
    [showDiff, base.content, content]
  );
  const titleDiff = useMemo(
    () => (showDiff ? diffText(base.title, title) : null),
    [showDiff, base.title, title]
  );
  const changed = title !== base.title || content !== base.content;
  const changelogError = kind === 'MAJOR' && !changelog.trim();
  const titleError = titleTouched && !title.trim();
  const attachments = base.attachments;

  const clearLocal = () => {
    try {
      window.localStorage.removeItem(storageKey(doc.id));
    } catch {
      /* ignore */
    }
  };

  const save = async () => {
    setTitleTouched(true);
    if (!title.trim() || changelogError) return;
    setSaving(true);
    try {
      const result = await docRequest<{ unchanged: boolean }>(
        slug,
        `/${doc.id}/revisions`,
        'POST',
        {
          title,
          content,
          changelog,
          kind,
          baseVersionNumber: draftRevision?.versionNumber ?? base.versionNumber,
        }
      );
      if (result.unchanged) {
        toast(t('documentation:editor.no-changes'));
      } else {
        toast.success(t('documentation:editor.saved'));
      }
      clearLocal();
      await mutateDocumentation(slug, doc.id);
      onClose();
    } catch (error) {
      toastError(t, error);
    } finally {
      setSaving(false);
    }
  };

  const upload = async (file: File) => {
    try {
      let target = draftRevision;
      if (!target) {
        target = await docRequest<{ id: string; versionNumber: number }>(
          slug,
          `/${doc.id}/draft`,
          'POST'
        );
        setDraftRevision(target);
      }
      const form = new FormData();
      form.append('file', file);
      const response = await fetch(
        `/api/teams/${slug}/documentation/${doc.id}/revisions/${target.id}/attachments`,
        { method: 'POST', body: form }
      );
      const json = await response.json();
      if (!response.ok)
        throw Object.assign(new Error(json?.error?.message), {
          code: json?.error?.code,
        });
      toast.success(t('documentation:editor.file-added'));
      await mutateDocumentation(slug, doc.id);
    } catch (error) {
      toastError(t, error);
    }
  };

  const removeFile = async (id: string) => {
    if (!draftRevision) return;
    try {
      await docRequest(
        slug,
        `/${doc.id}/revisions/${draftRevision.id}/attachments?id=${id}`,
        'DELETE'
      );
      await mutateDocumentation(slug, doc.id);
    } catch (error) {
      toastError(t, error);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
        <h2 className="text-[12px] font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide">
          {t('documentation:editor.title', { version: base.versionNumber })}
        </h2>
      </div>
      <div className="p-4 space-y-4">
        {restored && (
          <p
            role="status"
            className="text-[12px] text-amber-700 dark:text-amber-400"
          >
            {t('documentation:editor.restored')}{' '}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setTitle(base.title);
                setContent(base.content);
                setRestored(false);
                clearLocal();
              }}
            >
              {t('documentation:editor.discard-local')}
            </button>
          </p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="ed-title">{t('documentation:field.title')}</Label>
          <Input
            id="ed-title"
            value={title}
            maxLength={200}
            aria-invalid={titleError}
            aria-describedby={titleError ? 'ed-title-error' : undefined}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => setTitleTouched(true)}
          />
          {titleError && (
            <p
              id="ed-title-error"
              role="alert"
              className="text-[12px] text-red-600 dark:text-red-400"
            >
              {t('documentation:errors.title-required')}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ed-content">{t('documentation:field.content')}</Label>
          <div className="w-full overflow-x-auto">
            <MDEditor
              value={content}
              onChange={(v) => setContent(v ?? '')}
              height={380}
              textareaProps={{
                id: 'ed-content',
                'aria-label': t('documentation:field.content'),
              }}
            />
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-[13px] font-medium text-slate-700 dark:text-slate-200">
            {t('documentation:editor.revision-kind')}
          </legend>
          <div className="flex flex-wrap gap-4">
            {(['MINOR', 'MAJOR'] as const).map((k) => (
              <label
                key={k}
                className="flex items-center gap-2 text-[13px] text-slate-700 dark:text-slate-200"
              >
                <input
                  type="radio"
                  name="kind"
                  checked={kind === k}
                  onChange={() => setKind(k)}
                />
                {t(`documentation:kind.${k}`)}
              </label>
            ))}
          </div>
          <p className="text-[12px] text-slate-500 dark:text-slate-400">
            {t(`documentation:editor.kind-help.${kind}`)}
          </p>
        </fieldset>

        <div className="space-y-1.5">
          <Label htmlFor="ed-changelog">
            {t('documentation:field.changelog')}
          </Label>
          <Textarea
            id="ed-changelog"
            value={changelog}
            rows={2}
            aria-invalid={changelogError}
            aria-describedby={changelogError ? 'ed-changelog-error' : undefined}
            onChange={(e) => setChangelog(e.target.value)}
          />
          {changelogError && (
            <p
              id="ed-changelog-error"
              role="alert"
              className="text-[12px] text-red-600 dark:text-red-400"
            >
              {t('documentation:errors.CHANGELOG_REQUIRED')}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-[13px] font-medium text-slate-700 dark:text-slate-200">
            {t('documentation:editor.files')}
          </h3>
          {attachments.length > 0 && (
            <ul className="space-y-1">
              {attachments.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-2 text-[13px]"
                >
                  <span className="min-w-0 truncate">{a.filename}</span>
                  {draftRevision && (
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={t('documentation:editor.remove-file', {
                        name: a.filename,
                      })}
                      onClick={() => removeFile(a.id)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <input
            ref={fileInput}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-label={t('documentation:editor.add-file')}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
              e.target.value = '';
            }}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInput.current?.click()}
          >
            <Paperclip className="mr-1 h-4 w-4" aria-hidden="true" />
            {t('documentation:editor.add-file')}
          </Button>
          <p className="text-[12px] text-slate-500 dark:text-slate-400">
            {t('documentation:editor.files-help')}
          </p>
        </div>

        <div>
          <Button
            variant="outline"
            size="sm"
            aria-pressed={showDiff}
            onClick={() => setShowDiff(!showDiff)}
          >
            {showDiff
              ? t('documentation:editor.hide-diff')
              : t('documentation:editor.show-diff')}
          </Button>
          {showDiff && diff && titleDiff && (
            <div className="mt-3 space-y-3">
              {titleDiff.changed && (
                <DiffView
                  diff={titleDiff}
                  label={t('documentation:field.title')}
                />
              )}
              <DiffView diff={diff} label={t('documentation:field.content')} />
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => {
              onClose();
            }}
          >
            {t('common:cancel')}
          </Button>
          <Button
            onClick={save}
            disabled={saving || (!changed && kind === 'MINOR' && !changelog)}
          >
            {t('documentation:editor.save-revision')}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default DocumentationEditor;
