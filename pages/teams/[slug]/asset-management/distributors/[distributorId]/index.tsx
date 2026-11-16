import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import { useState } from 'react';
import { useRouter } from 'next/router';
import QueryTab from '@/components/interfaces/AssetManagement/Query/QueryTab';
import DistributorsDetails from '@/components/interfaces/AssetManagement/Distributor/DistributorDetails';
import DistributorsResults from '@/components/interfaces/AssetManagement/Distributor/DistributorResults';
import AssetTab from '@/components/interfaces/AssetManagement/AssetTab';
import { TeamTab } from '@/components/team';
import FleetConnectRequired from '@/components/interfaces/AssetManagement/FleetConnectRequired';

const DistributorContent = ({ fleetTeamId, distributorId, user }) => {
  const [activeTab, setActiveTab] = useState('Overview');

  return (
    <>
      <QueryTab activeTab={activeTab} setActiveTab={setActiveTab} />

      {activeTab === 'Overview' && (
        <DistributorsDetails
          user={user}
          fleetTeamId={fleetTeamId}
          distributorId={distributorId}
        />
      )}
      {activeTab === 'Results' && (
        <DistributorsResults
          fleetTeamId={fleetTeamId}
          distributorId={distributorId}
        />
      )}
    </>
  );
};

const DistributorById = ({ teamFeatures, team: pageTeam, user }) => {
  const router = useRouter();
  const { distributorId } = router.query;

  return (
    <>
      <TeamTab
        activeTab="asset-management"
        team={pageTeam}
        teamFeatures={teamFeatures}
      />
      <AssetTab
        activeTab="distributors"
        team={pageTeam}
        teamFeatures={teamFeatures}
      />
      <FleetConnectRequired user={user} teamId={pageTeam.id}>
        {() => (
          <DistributorContent
            fleetTeamId={pageTeam.id}
            distributorId={distributorId as string}
            user={user}
          />
        )}
      </FleetConnectRequired>
    </>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  return assetPageProps(true)(context);
}

export default DistributorById;
