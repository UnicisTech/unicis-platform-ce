import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import { useState } from 'react';
import { useRouter } from 'next/router';
import { Loading, Card } from '@/components/shared';
import QueryTab from '@/components/interfaces/AssetManagement/Query/QueryTab';
import QueryDetails from '@/components/interfaces/AssetManagement/Query/QueryDetails';
import QueryResults from '@/components/interfaces/AssetManagement/Query/QueryResults';
import { useGetQueryId } from '@/hooks/fleets/queries/useGetQueryId';
import AssetTab from '@/components/interfaces/AssetManagement/AssetTab';
import { TeamTab } from '@/components/team';
import FleetConnectRequired from '@/components/interfaces/AssetManagement/FleetConnectRequired';

const QueryResultsContent = ({ fleetTeamId, queryId }) => {
  const { query, isLoading: isQueryLoading } = useGetQueryId(
    fleetTeamId,
    queryId
  );

  if (isQueryLoading) {
    return <Loading />;
  }

  if (!query) return null;

  return (
    <QueryResults
      teamId={fleetTeamId}
      queryId={queryId}
      queryName={query.name}
    />
  );
};

const QueryContent = ({ fleetTeamId, queryId, user }) => {
  const [activeTab, setActiveTab] = useState('Overview');

  return (
    <>
      <QueryTab activeTab={activeTab} setActiveTab={setActiveTab} />

      {activeTab === 'Overview' && (
        <Card heading="Details">
          <Card.Body>
            <QueryDetails
              user={user}
              fleetTeamId={fleetTeamId}
              queryID={queryId}
            />
          </Card.Body>
        </Card>
      )}

      {activeTab === 'Results' && (
        <QueryResultsContent fleetTeamId={fleetTeamId} queryId={queryId} />
      )}
    </>
  );
};

const QueryById = ({ teamFeatures, team: pageTeam, user }) => {
  const router = useRouter();
  const { queryId } = router.query;

  return (
    <>
      <TeamTab
        activeTab="asset-management"
        team={pageTeam}
        teamFeatures={teamFeatures}
      />
      <AssetTab
        activeTab="queries"
        team={pageTeam}
        teamFeatures={teamFeatures}
      />
      <FleetConnectRequired user={user} teamId={pageTeam.id}>
        {() => (
          <QueryContent
            fleetTeamId={pageTeam.id}
            queryId={queryId as string}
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

export default QueryById;
