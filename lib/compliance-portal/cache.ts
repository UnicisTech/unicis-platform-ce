import type { PortalView } from './dto';

export const PORTAL_CACHE_TTL_MS = 300_000;

type Entry = { view: PortalView; expires: number; teamId: string };

const g = globalThis as unknown as { __portalCache?: Map<string, Entry> };
const store = (g.__portalCache ??= new Map<string, Entry>());

/**
 * Per-slug cache of the built DTO. Nothing in it varies per visitor.
 * Enabled/entitlement checks run on every request before this is read.
 */
export const getCachedView = (slug: string, now = Date.now()) => {
  const hit = store.get(slug);
  if (!hit) return undefined;
  if (hit.expires <= now) {
    store.delete(slug);
    return undefined;
  }
  return hit.view;
};

export const setCachedView = (
  slug: string,
  teamId: string,
  view: PortalView,
  now = Date.now()
) => {
  if (store.size > 500) store.clear();
  store.set(slug, { view, teamId, expires: now + PORTAL_CACHE_TTL_MS });
};

/** Drops every locale variant of a slug (cache keys are `slug:locale`). */
export const purgeSlug = (slug: string) => {
  for (const key of store.keys()) {
    if (key === slug || key.startsWith(`${slug}:`)) store.delete(key);
  }
};

/** Source data or settings changed for a team: drop its cached pages. */
export const purgeTeam = (teamId: string) => {
  for (const [slug, entry] of store) {
    if (entry.teamId === teamId) store.delete(slug);
  }
};

export const clearPortalCache = () => store.clear();

/**
 * Source writes often run inside a transaction that has not committed yet, so
 * purge now and again shortly after the commit. The TTL bounds any remaining gap.
 */
export const purgeTeamSoon = (teamId: string) => {
  purgeTeam(teamId);
  setTimeout(() => purgeTeam(teamId), 2000).unref?.();
};
