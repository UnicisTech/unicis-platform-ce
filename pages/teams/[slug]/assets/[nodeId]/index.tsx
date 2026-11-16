import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import { useState } from 'react';
import { useRouter } from 'next/router';
import NodeDetails from '@/components/interfaces/AssetManagement/AssetDashboard/Asset/NodeDetails';
import NodeTab from '@/components/interfaces/AssetManagement/AssetDashboard/Asset/NodeTab';
import AssetLogs from '@/components/interfaces/AssetManagement/AssetDashboard/Asset/AssetLogs';
import ResultLogs from '@/components/interfaces/AssetManagement/AssetDashboard/Asset/ResultLogs';
import AssetConfig from '@/components/interfaces/AssetManagement/AssetDashboard/Asset/AssetConfig';
import FleetConnectRequired from '@/components/interfaces/AssetManagement/FleetConnectRequired';

const NodeContent = ({ fleetTeamId, nodeId, user }) => {
  const [activeTab, setActiveTab] = useState('Overview');

  return (
    <>
      <NodeTab activeTab={activeTab} setActiveTab={setActiveTab} />
      {
        activeTab === 'Overview' && (
          <NodeDetails user={user} fleetTeamId={fleetTeamId} nodeID={nodeId} />
        )
        // <Card heading={activeTab}>
        //   <Card.Body>
        //   </Card.Body>
        // </Card>
      }
      {
        activeTab === 'Status Logs' && (
          <AssetLogs user={user} fleetTeamId={fleetTeamId} nodeID={nodeId} />
        )
        // <Card heading={activeTab}>
        //   <Card.Body>
        //   </Card.Body>
        // </Card>
      }
      {
        activeTab === 'Result Logs' && (
          <ResultLogs user={user} fleetTeamId={fleetTeamId} nodeID={nodeId} />
        )
        // <Card heading={activeTab}>
        //   <Card.Body>
        //   </Card.Body>
        // </Card>
      }
      {
        activeTab === 'Asset Configurations' && (
          <AssetConfig user={user} fleetTeamId={fleetTeamId} nodeID={nodeId} />
        )
        // <Card heading={activeTab}>
        //   <Card.Body>
        //   </Card.Body>
        // </Card>
      }
    </>
  );
};

const NodeById = ({ teamFeatures: _teamFeatures, team, user }) => {
  const router = useRouter();
  const { nodeId } = router.query;
  const nodeIdStr = Array.isArray(nodeId) ? nodeId[0] : nodeId || '';

  return (
    <FleetConnectRequired user={user} teamId={team.id}>
      {() => (
        <NodeContent fleetTeamId={team.id} nodeId={nodeIdStr} user={user} />
      )}
    </FleetConnectRequired>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  return assetPageProps(false)(context);
}

export default NodeById;
