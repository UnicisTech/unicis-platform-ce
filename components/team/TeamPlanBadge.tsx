import { useDisplayedEntitlement } from '@/hooks/useTeamEntitlement';
import type { TeamEntitlementView } from '@/types/entitlement';

export default function TeamPlanBadge({
  teamId,
  entitlement,
}: {
  teamId: string;
  entitlement?: TeamEntitlementView;
}) {
  const { tier } = useDisplayedEntitlement(entitlement, teamId);
  const color = {
    COMMUNITY: 'oklch(50.8% .118 165.612)',
    PREMIUM: 'oklch(48.8% .243 264.376)',
    ULTIMATE: 'oklch(49.6% .265 301.924)',
  }[tier];
  return (
    <span
      className="badge badge-outline uppercase"
      style={{ borderColor: color, color }}
    >
      {tier}
    </span>
  );
}
