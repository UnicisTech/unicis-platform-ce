import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import { useState } from 'react';
import { useRouter } from 'next/router';
import { Card } from '@/components/shared';
import PackTab from '@/components/interfaces/AssetManagement/Pack/PackTab';
import PackDetails from '@/components/interfaces/AssetManagement/Pack/PackDetails';
import PackResults from '@/components/interfaces/AssetManagement/Pack/PackResults';
import AssetTab from '@/components/interfaces/AssetManagement/AssetTab';
import { TeamTab } from '@/components/team';
import FleetConnectRequired from '@/components/interfaces/AssetManagement/FleetConnectRequired';

const PackContent = ({ fleetTeamId, packId, user }) => {
  const [activeTab, setActiveTab] = useState('Overview');

  return (
    <>
      <PackTab activeTab={activeTab} setActiveTab={setActiveTab} />

      {activeTab === 'Overview' && (
        <Card heading="Details">
          <Card.Body>
            <PackDetails
              user={user}
              fleetTeamId={fleetTeamId}
              packID={packId}
            />
          </Card.Body>
        </Card>
      )}

      {activeTab === 'Results' && (
        <Card heading="Pack Query Results">
          <Card.Body>
            <PackResults teamId={fleetTeamId} packId={packId} />
          </Card.Body>
        </Card>
      )}
    </>
  );
};

const PackById = ({ teamFeatures, team: pageTeam, user }) => {
  const router = useRouter();
  const { packId } = router.query;

  return (
    <>
      <TeamTab
        activeTab="asset-management"
        team={pageTeam}
        teamFeatures={teamFeatures}
      />
      <AssetTab activeTab="packs" team={pageTeam} teamFeatures={teamFeatures} />
      <FleetConnectRequired user={user} teamId={pageTeam.id}>
        {() => (
          <PackContent
            fleetTeamId={pageTeam.id}
            packId={packId as string}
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

export default PackById;
