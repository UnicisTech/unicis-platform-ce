import { throwIfNoTeamAccess } from 'models/team';
import { throwIfNotAllowed } from 'models/user';
import type { NextApiRequest, NextApiResponse } from 'next';
import { Plan, SubscriptionStatus } from '@/generated/browser';
import { sendSubscriptionRequest } from '@/lib/email/sendSubscriptionRequest';
import {
  addInitialPayment,
  addSubscription,
  changeSubscription,
  isTeamHasSubscription,
} from 'models/subscription';
import { trackServerEvent } from '@/lib/matomo/server';
import { MatomoEvent } from '@/lib/matomo/events';
import { ApiError } from '@/lib/errors';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { method } = req;

  try {
    switch (method) {
      case 'POST':
        await handlePOST(req, res);
        break;
      default:
        res.setHeader('Allow', 'GET, POST, PUT, DELETE');
        res.status(405).json({
          error: { message: `Method ${method} Not Allowed` },
        });
    }
  } catch (error: any) {
    const message = error.message || 'Something went wrong';
    const status = error.status || 500;

    res.status(status).json({ error: { message } });
  }
}

// Send a client subscription request to billing email
const handlePOST = async (req: NextApiRequest, res: NextApiResponse) => {
  const teamMember = await throwIfNoTeamAccess(req, res);
  throwIfNotAllowed(teamMember, 'team_billing', 'create');

  const {
    companyName,
    address,
    zipCode,
    country,
    vatId,
    email,
    subscription,
    billingPeriod,
  } = req.body ?? {};
  if (
    typeof subscription !== 'string' ||
    !Object.hasOwn(Plan, subscription) ||
    (billingPeriod !== undefined &&
      billingPeriod !== 'monthly' &&
      billingPeriod !== 'annual')
  ) {
    throw new ApiError(400, 'Invalid billing plan or period.');
  }
  const isAnnual = billingPeriod === 'annual';
  const team = teamMember.team;
  const response = await sendSubscriptionRequest({
    team,
    companyName,
    address,
    zipCode,
    country,
    vatId,
    email,
    subscription,
  });
  if (response?.data?.id) {
    const teamSubscription = await isTeamHasSubscription(team.id);
    if (teamSubscription) {
      const createdSubscription = await changeSubscription(
        team.id,
        Plan[subscription],
        SubscriptionStatus.PENDING,
        isAnnual
      );
      await addInitialPayment(team, createdSubscription);
    } else {
      await addSubscription(team.id, email);
      const createdSubscription = await changeSubscription(
        team.id,
        Plan[subscription],
        SubscriptionStatus.PENDING,
        isAnnual
      );
      await addInitialPayment(team, createdSubscription);
    }
  }
  trackServerEvent(MatomoEvent.TierUpgradeComplete, subscription);
  res.status(200).json({ data: response });
};
