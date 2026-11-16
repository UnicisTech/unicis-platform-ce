import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import type { NextPageWithLayout } from 'types';
import type { InferGetServerSidePropsType } from 'next';
import { Packs } from '@/components/interfaces/AssetManagement/Pack';
import AssetTab from '@/components/interfaces/AssetManagement/AssetTab';
import { TeamTab } from '@/components/team';
import FleetConnectRequired from '@/components/interfaces/AssetManagement/FleetConnectRequired';

const AllPacks: NextPageWithLayout<
  InferGetServerSidePropsType<typeof getServerSideProps>
> = ({ user, team, teamFeatures }) => {
  return (
    <>
      <TeamTab
        activeTab="asset-management"
        team={team}
        teamFeatures={teamFeatures}
      />
      <AssetTab activeTab="packs" team={team} teamFeatures={teamFeatures} />
      <FleetConnectRequired user={user} teamId={team.id}>
        {() => <Packs team={team} user={user} />}
      </FleetConnectRequired>
    </>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  return assetPageProps(true)(context);
}

export default AllPacks;
