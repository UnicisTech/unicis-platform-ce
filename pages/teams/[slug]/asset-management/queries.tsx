import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import type { NextPageWithLayout } from 'types';
import type { InferGetServerSidePropsType } from 'next';
import { Querys } from '@/components/interfaces/AssetManagement/Query';
import AssetTab from '@/components/interfaces/AssetManagement/AssetTab';
import { TeamTab } from '@/components/team';
import FleetConnectRequired from '@/components/interfaces/AssetManagement/FleetConnectRequired';

const AllQueries: NextPageWithLayout<
  InferGetServerSidePropsType<typeof getServerSideProps>
> = ({ team, teamFeatures, user }) => {
  return (
    <>
      <TeamTab
        activeTab="asset-management"
        team={team}
        teamFeatures={teamFeatures}
      />
      <AssetTab activeTab="queries" team={team} teamFeatures={teamFeatures} />
      <FleetConnectRequired user={user} teamId={team.id}>
        {() => <Querys user={user} team={team} />}
      </FleetConnectRequired>
    </>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  return assetPageProps(true)(context);
}

export default AllQueries;
