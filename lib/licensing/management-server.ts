import 'server-only';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { createLicenseManagementHandlers } from './management';
import { getLicenseRuntime } from './runtime';

declare global {
  // Pages routes may be emitted in separate bundles. Keep one process budget.
  var unicisLicenseManagement:
    | ReturnType<typeof createLicenseManagementHandlers>
    | undefined;
}

export const licenseManagement = (globalThis.unicisLicenseManagement ??=
  createLicenseManagementHandlers({
    getSession,
    findMembership: (userId, slug) =>
      prisma.teamMember.findFirst({
        where: { userId, team: { slug } },
        select: { teamId: true, role: true },
      }),
    getRuntime: getLicenseRuntime,
  }));
