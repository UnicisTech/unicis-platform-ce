import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import FleetContainer from '@/components/interfaces/AssetManagement/Fleet/FleetContainer';
import AssetTab from '@/components/interfaces/AssetManagement/AssetTab';
import { TeamTab } from '@/components/team';
import FleetConnectRequired from '@/components/interfaces/AssetManagement/FleetConnectRequired';

const AssetManagement = ({
  teamFeatures,
  team,
  user,
  enrollmentToken,
  isTeamAdmin,
}) => {
  return (
    <>
      <TeamTab
        activeTab="asset-management"
        team={team}
        teamFeatures={teamFeatures}
      />
      <AssetTab activeTab="fleet" team={team} teamFeatures={teamFeatures} />
      <FleetConnectRequired
        user={user}
        teamId={team.id}
        enrollmentToken={enrollmentToken}
        isTeamAdmin={isTeamAdmin}
      >
        {() => (
          <div className="space-y-6">
            <FleetContainer user={user} team={team} />
          </div>
        )}
      </FleetConnectRequired>
    </>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  return assetPageProps(true)(context);
}

export default AssetManagement;
