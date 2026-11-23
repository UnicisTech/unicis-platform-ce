import {
  hasRequiredPlan,
  subscriptions,
  type SubscriptionType,
} from '@/lib/subscriptions';
import type { ISO } from 'types';

export const FEATURE_TIER = Object.freeze({
  assetManagement: 'ULTIMATE',
  aiChat: 'PREMIUM',
  apiKeyManagement: 'PREMIUM',
  auditLog: 'ULTIMATE',
  incidentManagement: 'PREMIUM',
  policyHub: 'PREMIUM',
  compliancePortal: 'PREMIUM',
  sso: 'COMMUNITY',
  directorySync: 'COMMUNITY',
  webhooks: 'COMMUNITY',
  tasks: 'COMMUNITY',
  privacy: 'COMMUNITY',
  riskManagement: 'COMMUNITY',
  learning: 'COMMUNITY',
  teamManagement: 'COMMUNITY',
} as const satisfies Record<string, SubscriptionType>);

export type FeatureId = keyof typeof FEATURE_TIER;

export const hasFeatureTier = (tier: SubscriptionType, feature: FeatureId) =>
  hasRequiredPlan(tier, FEATURE_TIER[feature]);

export type AccessTarget =
  | { kind: 'feature'; name: FeatureId }
  | { kind: 'framework'; name: ISO };

export const getRequiredTier = (
  target: AccessTarget
): SubscriptionType | null => {
  if (target.kind === 'feature') {
    return Object.prototype.hasOwnProperty.call(FEATURE_TIER, target.name)
      ? FEATURE_TIER[target.name]
      : null;
  }

  if (target.kind === 'framework') {
    for (const tier of ['COMMUNITY', 'PREMIUM', 'ULTIMATE'] as const) {
      if (subscriptions[tier].avaliableISO.includes(target.name)) {
        return tier;
      }
    }
  }

  return null;
};
