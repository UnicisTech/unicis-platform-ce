import { createHash } from 'crypto';

export const sha256Hex = (input: string | Buffer) =>
  createHash('sha256').update(input).digest('hex');

const canonicalize = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${canonicalize(
            (value as Record<string, unknown>)[key]
          )}`
      );
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
};

/**
 * SHA-256 over canonical JSON of { title, content, attachments } where
 * attachments is the sorted list of the files' SHA-256 values (spec 4.2).
 */
export const computeContentHash = (input: {
  title: string;
  content: string;
  attachmentHashes?: string[];
}) =>
  sha256Hex(
    canonicalize({
      title: input.title,
      content: input.content,
      attachments: [...(input.attachmentHashes ?? [])].sort(),
    })
  );
