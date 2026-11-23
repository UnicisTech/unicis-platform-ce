import { slugify } from '@/lib/server-common';

export const baseSlug = (title: string) =>
  slugify(title).slice(0, 80) || 'document';

/** Returns the first free slug: base, base-2, base-3, ... */
export const nextAvailableSlug = (title: string, taken: Iterable<string>) => {
  const used = new Set(taken);
  const base = baseSlug(title);
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
};
