import type { PortalPolicy } from './dto';

export type PolicyInput = {
  id: string;
  type: string;
  status: string;
  classification: string;
  reviewDate?: Date | null;
  lastReviewedAt?: Date | null;
  revision: {
    title: string;
    versionNumber: number;
    publishedAt: Date | null;
  } | null;
};

/**
 * Public policies: Published AND classification Public, type Policy, with a
 * published revision. Drafts, prior versions and other classifications never pass.
 * Policies with an overdue scheduled review are left out.
 */
export const projectPolicies = (
  docs: PolicyInput[],
  excluded: ReadonlySet<string> = new Set(),
  now = new Date()
): PortalPolicy[] =>
  docs
    .filter(
      (d) =>
        d.type === 'POLICY' &&
        d.status === 'PUBLISHED' &&
        d.classification === 'PUBLIC' &&
        d.revision?.publishedAt &&
        !excluded.has(d.id) &&
        // A policy whose scheduled review is overdue is not presented as current
        !(d.reviewDate && d.reviewDate < now)
    )
    .map((d) => ({
      id: d.id,
      title: d.revision!.title,
      version: `v${d.revision!.versionNumber}`,
      publishedAt: d.revision!.publishedAt!.toISOString(),
      ...(d.lastReviewedAt
        ? { lastReviewed: d.lastReviewedAt.toISOString() }
        : {}),
      ...(d.reviewDate ? { nextReview: d.reviewDate.toISOString() } : {}),
      classification: 'PUBLIC',
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
