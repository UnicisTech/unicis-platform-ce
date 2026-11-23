import type { CscStatus } from '@/lib/csc/csc-statuses';

export type PortalMark = 'OK' | 'NOT_OK' | 'NA';

/**
 * CSC status to the three public marks. The raw status never reaches the DTO.
 * The `never` default makes a newly added CSC status fail the build until it
 * is mapped.
 */
export const mapCscStatusToMark = (status: CscStatus): PortalMark => {
  switch (status) {
    case 'unknown':
    case 'not-performed':
      return 'NOT_OK';
    case 'not-applicable':
      return 'NA';
    case 'performed-informally':
    case 'planned':
    case 'well-defined':
    case 'quantitatively-controlled':
    case 'continuously-improving':
      return 'OK';
    default: {
      const unmapped: never = status;
      throw new Error(`Unmapped CSC status: ${String(unmapped)}`);
    }
  }
};
