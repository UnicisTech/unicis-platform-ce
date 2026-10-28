import { useTranslation } from 'next-i18next';
import { cn } from '@/components/shadcn/lib/utils';
import type { LineDiff, TextDiff, WordSegment } from '@/lib/documentation/diff';

const MARK = { add: '+', remove: '-', equal: ' ' } as const;

const Words = ({
  words,
  op,
}: {
  words: WordSegment[];
  op: 'add' | 'remove';
}) => (
  <>
    {words.map((w, i) => (
      <span
        key={i}
        className={cn(
          w.op !== 'equal' &&
            (op === 'add'
              ? 'bg-green-200 dark:bg-green-900 font-semibold'
              : 'bg-red-200 dark:bg-red-900 font-semibold line-through')
        )}
      >
        {w.text}
      </span>
    ))}
  </>
);

const Line = ({
  line,
  srAdded,
  srRemoved,
}: {
  line: LineDiff;
  srAdded: string;
  srRemoved: string;
}) => (
  <div
    className={cn(
      'flex gap-2 px-2 py-0.5 font-mono text-[12px] leading-5 whitespace-pre-wrap break-words',
      line.op === 'add' &&
        'bg-green-50 text-green-900 dark:bg-green-950/50 dark:text-green-200',
      line.op === 'remove' &&
        'bg-red-50 text-red-900 dark:bg-red-950/50 dark:text-red-200',
      line.op === 'equal' && 'text-slate-600 dark:text-slate-300'
    )}
  >
    <span aria-hidden="true" className="w-3 flex-none select-none">
      {MARK[line.op]}
    </span>
    {line.op === 'add' && <span className="sr-only">{srAdded}</span>}
    {line.op === 'remove' && <span className="sr-only">{srRemoved}</span>}
    <span className="min-w-0 flex-1">
      {line.words && line.op !== 'equal' ? (
        <Words words={line.words} op={line.op} />
      ) : (
        line.text || ' '
      )}
    </span>
  </div>
);

/**
 * Side by side on lg+, inline below. Additions and removals carry a +/- mark
 * and screen-reader text so colour is never the only signal (spec 5.5).
 */
const DiffView = ({ diff, label }: { diff: TextDiff; label: string }) => {
  const { t } = useTranslation(['common', 'documentation']);
  const srAdded = t('documentation:diff.added');
  const srRemoved = t('documentation:diff.removed');

  if (!diff.changed) {
    return (
      <p
        role="status"
        className="text-[13px] text-slate-500 dark:text-slate-400"
      >
        {t('documentation:diff.no-changes')}
      </p>
    );
  }
  const left = diff.lines.filter((l) => l.op !== 'add');
  const right = diff.lines.filter((l) => l.op !== 'remove');

  return (
    <section aria-label={label}>
      <p className="mb-1 text-[12px] text-slate-500 dark:text-slate-400">
        {t('documentation:diff.summary', {
          additions: diff.additions,
          removals: diff.removals,
        })}
      </p>
      <div className="lg:hidden rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto">
        {diff.lines.map((l, i) => (
          <Line key={i} line={l} srAdded={srAdded} srRemoved={srRemoved} />
        ))}
      </div>
      <div className="hidden lg:grid grid-cols-2 gap-2">
        {[left, right].map((side, n) => (
          <div
            key={n}
            className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto"
          >
            {side.map((l, i) => (
              <Line key={i} line={l} srAdded={srAdded} srRemoved={srRemoved} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
};

export default DiffView;
