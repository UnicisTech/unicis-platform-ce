import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import type { NextPageWithLayout } from 'types';
import type { InferGetServerSidePropsType } from 'next';
import AssetTab from '@/components/interfaces/AssetManagement/AssetTab';
import Distributors from '@/components/interfaces/AssetManagement/Distributor/Distributors';
import { TeamTab } from '@/components/team';
import FleetConnectRequired from '@/components/interfaces/AssetManagement/FleetConnectRequired';

const AllDistributor: NextPageWithLayout<
  InferGetServerSidePropsType<typeof getServerSideProps>
> = ({ team, slug: _slug, teamFeatures, user }) => {
  return (
    <>
      <TeamTab
        activeTab="asset-management"
        team={team}
        teamFeatures={teamFeatures}
      />
      <AssetTab
        activeTab="distributors"
        team={team}
        teamFeatures={teamFeatures}
      />
      <FleetConnectRequired user={user} teamId={team.id}>
        {() => <Distributors user={user} team={team} />}
      </FleetConnectRequired>
    </>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  return assetPageProps(true)(context);
}

export default AllDistributor;
