/* eslint-disable i18next/no-literal-string */

import { Head, Html, Preview, Text } from '@react-email/components';
import EmailLayout from './EmailLayout';
import type { Team } from '@/generated/browser';
import type { HostingType } from '@/lib/licensing/policy';

interface SubscriptionRequestProps {
  companyName: string;
  address: string;
  zipCode: string;
  country: string;
  vatId: string;
  email: string;
  team: Pick<Team, 'id' | 'name'>;
  hostingType: HostingType | undefined;
  subscription: string;
}

const SubscriptionRequest = ({
  companyName,
  address,
  zipCode,
  country,
  vatId,
  email,
  team,
  hostingType,
  subscription,
}: SubscriptionRequestProps) => {
  return (
    <Html>
      <Head />
      <Preview>Subscription Request</Preview>
      <EmailLayout>
        <Text>Company name: {companyName}</Text>
        <Text>Address: {address}</Text>
        <Text>ZIP Code: {zipCode}</Text>
        <Text>Country: {country}</Text>
        <Text>VAT ID: {vatId}</Text>
        <Text>Email: {email}</Text>
        <Text>Team name: {team.name}</Text>
        <Text>Team ID: {team.id}</Text>
        <Text>
          Hosting type: {hostingType ?? 'Unconfigured (check DEPLOYMENT_MODE)'}
        </Text>
        <Text>Subscription plan: {subscription}</Text>
      </EmailLayout>
    </Html>
  );
};

export default SubscriptionRequest;
