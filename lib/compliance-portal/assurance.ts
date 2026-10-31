import type { PortalAssurance, PortalFrameworkStatus } from './dto';
import { cleanText } from './normalize';

export type AssuranceRow = {
  frameworkKey: string;
  status: PortalAssurance['status'];
  body: string | null;
  scope: string | null;
  validUntil: Date | null;
  certificate?: { filename: string; size: number } | null;
};

/**
 * Attaches the assurance level to each framework. With no admin entry the
 * framework is "self-assessed": Unicis only knows the team's own CSC statuses.
 * A certified or audited entry past its validity date is flagged as expired
 * so the page never shows a lapsed certificate as valid.
 */
export const applyAssurance = (
  frameworks: PortalFrameworkStatus[],
  rows: AssuranceRow[],
  now = new Date()
): PortalFrameworkStatus[] =>
  frameworks.map((framework) => {
    const row = rows.find((r) => r.frameworkKey === framework.frameworkKey);
    if (!row) {
      return {
        ...framework,
        assurance: { status: 'SELF_ASSESSED', expired: false },
      };
    }
    const body = cleanText(row.body, 120);
    const scope = cleanText(row.scope, 300);
    const attested = row.status === 'CERTIFIED' || row.status === 'AUDITED';
    const expired = attested && !!row.validUntil && row.validUntil < now;
    // The certificate is offered only while the framework is certified or
    // independently audited, and still valid
    const certificate = attested && !expired ? row.certificate : null;
    return {
      ...framework,
      assurance: {
        status: row.status,
        ...(body ? { body } : {}),
        ...(scope ? { scope } : {}),
        ...(row.validUntil ? { validUntil: row.validUntil.toISOString() } : {}),
        expired,
        ...(certificate
          ? {
              certificate: {
                filename: certificate.filename,
                size: certificate.size,
              },
            }
          : {}),
      },
    };
  });
