import { diffLines, diffWordsWithSpace } from 'diff';

export type DiffOp = 'add' | 'remove' | 'equal';

export type WordSegment = { op: DiffOp; text: string };

export type LineDiff = {
  op: DiffOp;
  text: string;
  /** Word-level segments, set on removed/added lines that pair up. */
  words?: WordSegment[];
};

export type TextDiff = {
  lines: LineDiff[];
  additions: number;
  removals: number;
  changed: boolean;
};

const splitLines = (value: string) => {
  const lines = value.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
};

/** Line diff with word-level detail for replaced lines (spec 5.5). */
/** A missing final newline must not turn the last line into a change. */
const withNewline = (value: string) =>
  value && !value.endsWith('\n') ? `${value}\n` : value;

export const diffText = (from: string, to: string): TextDiff => {
  const parts = diffLines(withNewline(from ?? ''), withNewline(to ?? ''));
  const lines: LineDiff[] = [];
  let additions = 0;
  let removals = 0;

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    const next = parts[i + 1];

    if (part.removed && next?.added) {
      const removed = splitLines(part.value);
      const added = splitLines(next.value);
      const pairs = Math.min(removed.length, added.length);
      for (let j = 0; j < removed.length; j += 1) {
        removals += 1;
        const words =
          j < pairs
            ? diffWordsWithSpace(removed[j], added[j])
                .filter((w) => !w.added)
                .map((w) => ({
                  op: (w.removed ? 'remove' : 'equal') as DiffOp,
                  text: w.value,
                }))
            : undefined;
        lines.push({ op: 'remove', text: removed[j], words });
      }
      for (let j = 0; j < added.length; j += 1) {
        additions += 1;
        const words =
          j < pairs
            ? diffWordsWithSpace(removed[j], added[j])
                .filter((w) => !w.removed)
                .map((w) => ({
                  op: (w.added ? 'add' : 'equal') as DiffOp,
                  text: w.value,
                }))
            : undefined;
        lines.push({ op: 'add', text: added[j], words });
      }
      i += 1;
      continue;
    }

    const op: DiffOp = part.added ? 'add' : part.removed ? 'remove' : 'equal';
    for (const text of splitLines(part.value)) {
      if (op === 'add') additions += 1;
      if (op === 'remove') removals += 1;
      lines.push({ op, text });
    }
  }

  return { lines, additions, removals, changed: additions + removals > 0 };
};

export type RevisionDiff = {
  title: TextDiff;
  content: TextDiff;
  changed: boolean;
};

export const diffRevisionData = (
  from: { title: string; content: string },
  to: { title: string; content: string }
): RevisionDiff => {
  const title = diffText(from.title, to.title);
  const content = diffText(from.content, to.content);
  return { title, content, changed: title.changed || content.changed };
};
