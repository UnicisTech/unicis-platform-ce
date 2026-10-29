const LEGAL_SUFFIXES = new Set([
  'inc',
  'inc.',
  'llc',
  'ltd',
  'ltd.',
  'limited',
  'gmbh',
  'ag',
  'sa',
  's.a.',
  'bv',
  'b.v.',
  'nv',
  'oy',
  'ab',
  'as',
  'a/s',
  'srl',
  'sarl',
  'sas',
  'plc',
  'corp',
  'corp.',
  'corporation',
  'co',
  'co.',
  'company',
  'ug',
  'kg',
  'se',
  'spa',
  's.p.a.',
  'llp',
  'pty',
  'pte',
]);

/** Grouping key: trimmed, case-insensitive, legal-form suffix and punctuation removed. */
export const processorKey = (name: string) => {
  const parts = name
    .trim()
    .toLowerCase()
    .replace(/[,]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  while (parts.length > 1 && LEGAL_SUFFIXES.has(parts[parts.length - 1])) {
    parts.pop();
  }
  return parts
    .join(' ')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .trim();
};

/** Stable, opaque id for exclusions: the group key, so it survives reordering. */
export const processorSourceId = (name: string) => processorKey(name);

export const cleanText = (value: unknown, max = 500) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
