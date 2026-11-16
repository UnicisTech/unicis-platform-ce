import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import { useState } from 'react';
import { useRouter } from 'next/router';
import TagsTab from '@/components/interfaces/AssetManagement/Tag/TagsTab';
import TagDetails from '@/components/interfaces/AssetManagement/Tag/TagDetails';
import AssetTab from '@/components/interfaces/AssetManagement/AssetTab';
import { TeamTab } from '@/components/team';
import FleetConnectRequired from '@/components/interfaces/AssetManagement/FleetConnectRequired';

const TagContent = ({ fleetTeamId, tagId, user }) => {
  const [activeTab, setActiveTab] = useState('Overview');

  return (
    <>
      <TagsTab activeTab={activeTab} setActiveTab={setActiveTab} />
      <TagDetails user={user} fleetTeamId={fleetTeamId} tagID={tagId} />
    </>
  );
};

const TagById = ({ teamFeatures, team: pageTeam, user }) => {
  const router = useRouter();
  const { tagId } = router.query;

  return (
    <>
      <TeamTab
        activeTab="asset-management"
        team={pageTeam}
        teamFeatures={teamFeatures}
      />
      <AssetTab activeTab="tags" team={pageTeam} teamFeatures={teamFeatures} />
      <FleetConnectRequired user={user} teamId={pageTeam.id}>
        {() => (
          <TagContent
            fleetTeamId={pageTeam.id}
            tagId={tagId as string}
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

export default TagById;
