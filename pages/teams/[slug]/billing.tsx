import { useState } from 'react';
import { Error, Loading } from '@/components/shared';
import { TeamTab } from '@/components/team';
import useTeam from 'hooks/useTeam';
import type { GetServerSidePropsContext } from 'next';
import { useTranslation } from 'next-i18next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { DetailsModal, Pricing, WisePaymentCard } from '@/components/billing';
import type { BillingPeriod } from '@/components/billing/Pricing';
import { Plan } from '@/generated/browser';
import { isAllowed } from '@/lib/permissions';
import useCanAccess from '@/hooks/useCanAccess';
import useTeamEntitlement from '@/hooks/useTeamEntitlement';
import type { TeamFeature, TeamWithSubscriptionDto } from 'types';
import { NextPageWithLayout } from 'types';
import { inferSSRProps } from '@/lib/inferSSRProps';
import { getTeamAccess } from '@/lib/teams';
import { trackEvent } from '@/lib/matomo/client';
import { MatomoEvent } from '@/lib/matomo/events';
import LicenseRequestDialog from '@/components/billing/LicenseRequestDialog';
import { readLicenseHostingType } from '@/lib/licensing/config';
import env from '@/lib/env';

const plans = [
  {
    id: Plan.COMMUNITY,
    basePrice: 0,
    nameKey: 'billing.plans.community.name',
    descriptionKey: 'billing.plans.community.description',
    usersKey: 'billing.plans.community.users',
    subpriceKey: 'billing.plans.community.subprice',
    applicationsKeys: [
      'billing.plans.community.applications.0',
      'billing.plans.community.applications.1',
      'billing.plans.community.applications.2',
    ],
    featuresKeys: [
      'billing.plans.community.features.0',
      'billing.plans.community.features.1',
    ],
    recommended: false,
  },
  {
    id: Plan.PREMIUM,
    basePrice: 19,
    nameKey: 'billing.plans.premium.name',
    descriptionKey: 'billing.plans.premium.description',
    usersKey: 'billing.plans.premium.users',
    subpriceKey: 'billing.plans.premium.subprice',
    applicationsKeys: [
      'billing.plans.premium.applications.0',
      'billing.plans.premium.applications.1',
      'billing.plans.premium.applications.2',
      'billing.plans.premium.applications.3',
      'billing.plans.premium.applications.4',
      'billing.plans.premium.applications.5',
      'billing.plans.premium.applications.6',
    ],
    featuresLabelKey: 'billing.plans.premium.featuresLabel',
    featuresKeys: [
      'billing.plans.premium.features.0',
      'billing.plans.premium.features.1',
    ],
    recommended: true,
  },
  {
    id: Plan.ULTIMATE,
    basePrice: 49,
    nameKey: 'billing.plans.ultimate.name',
    descriptionKey: 'billing.plans.ultimate.description',
    usersKey: 'billing.plans.ultimate.users',
    subpriceKey: 'billing.plans.ultimate.subprice',
    applicationsKeys: [
      'billing.plans.ultimate.applications.0',
      'billing.plans.ultimate.applications.1',
      'billing.plans.ultimate.applications.2',
      'billing.plans.ultimate.applications.3',
      'billing.plans.ultimate.applications.4',
      'billing.plans.ultimate.applications.5',
    ],
    featuresLabelKey: 'billing.plans.ultimate.featuresLabel',
    featuresKeys: [
      'billing.plans.ultimate.features.0',
      'billing.plans.ultimate.features.1',
    ],
    recommended: false,
  },
];

const Billing: NextPageWithLayout<inferSSRProps<typeof getServerSideProps>> = ({
  teamFeatures,
  error,
  requestLicenseByEmail,
}) => {
  const { t } = useTranslation('common');
  const { isLoading, isError, team } = useTeam();
  if (isLoading) return <Loading />;
  if (isError || error)
    return <Error message={isError?.message || error?.message} />;
  if (!team) return <Error message={t('errors.teamNotFound')} />;
  return (
    <TeamBilling
      key={team.id}
      team={team}
      teamFeatures={teamFeatures}
      requestLicenseByEmail={requestLicenseByEmail}
    />
  );
};

const TeamBilling = ({
  team,
  teamFeatures,
  requestLicenseByEmail,
}: {
  team: TeamWithSubscriptionDto;
  teamFeatures: TeamFeature;
  requestLicenseByEmail: boolean;
}) => {
  const { t } = useTranslation('common');
  const entitlement = useTeamEntitlement(team.id, team.slug);
  const canRequest = useCanAccess(team.slug).canAccess('team_billing', [
    'create',
  ]);
  const licensedPlan =
    entitlement.isLoading || entitlement.error ? null : entitlement.tier;
  const [visible, setVisible] = useState(false);
  const [selectedSubscription, setSelectedSubscription] = useState('');
  const [billingPeriod, setBillingPeriod] = useState<BillingPeriod>('monthly');
  const localizedPlans = plans.map((plan) => ({
    id: plan.id,
    basePrice: plan.basePrice,
    name: t(plan.nameKey),
    description: t(plan.descriptionKey),
    users: t(plan.usersKey),
    subprice: t(plan.subpriceKey),
    applications: plan.applicationsKeys.map((key) => t(key)),
    features: plan.featuresKeys.map((key) => t(key)),
    ...(plan.featuresLabelKey
      ? { featuresLabel: t(plan.featuresLabelKey) }
      : {}),
    recommended: plan.recommended,
  }));

  return (
    <>
      <TeamTab activeTab="billing" team={team} teamFeatures={teamFeatures} />
      <div className="mb-4 space-y-2 rounded-lg border p-4 text-sm">
        <p>
          <strong>{t('licensed-plan')}: </strong>
          {licensedPlan ??
            t(entitlement.isLoading ? 'loading' : 'entitlement-unavailable')}
        </p>
        <p>
          <strong>{t('billing-record-plan')}: </strong>
          {team.subscription?.plan ?? t('billing.no-record')}
        </p>
        {team.subscription?.status === 'PENDING' && (
          <p role="status">{t('billing.requested-plan-badge')}</p>
        )}
        <p className="text-muted-foreground">
          {t('billing.license-access-explanation')}
        </p>
      </div>
      <Pricing
        licensedPlan={licensedPlan}
        canRequest={canRequest}
        plans={localizedPlans}
        team={team}
        requestLicenseByEmail={requestLicenseByEmail}
        onPlanSelect={(planId, period) => {
          setSelectedSubscription(planId);
          setBillingPeriod(period);
          setVisible(true);
          trackEvent(
            MatomoEvent.TierUpgradeClick,
            `${licensedPlan ?? Plan.COMMUNITY}-to-${planId}`
          );
        }}
      />
      {requestLicenseByEmail ? (
        <LicenseRequestDialog
          open={visible}
          onOpenChange={setVisible}
          teamId={team.id}
          subscription={selectedSubscription}
          billingPeriod={billingPeriod}
        />
      ) : (
        <DetailsModal
          visible={visible}
          setVisible={setVisible}
          team={team}
          selectedSubscription={selectedSubscription}
          billingPeriod={billingPeriod}
        />
      )}
      {team.subscription && <WisePaymentCard team={team} />}
    </>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  const { locale, req, res, query } = context;

  const access = await getTeamAccess(req, res, query);

  if (!access) {
    return {
      notFound: true,
    };
  }

  const { teamMember, teamFeatures } = access;
  const baseProps = {
    ...(locale
      ? await serverSideTranslations(locale, [
          'documentation',
          'common',
          'license',
        ])
      : {}),
    teamFeatures,
    requestLicenseByEmail:
      readLicenseHostingType() === 'selfhosted' && !env.billingEmail,
  };

  if (!isAllowed(teamMember.role, 'team_billing', 'read')) {
    return {
      props: {
        ...baseProps,
        error: {
          message: 'You are not allowed to perform read on team_billing',
        },
      },
    };
  }

  return {
    props: {
      ...baseProps,
      error: null,
    },
  };
}

export default Billing;
