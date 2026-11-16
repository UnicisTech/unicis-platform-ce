import type { GetServerSidePropsContext } from 'next';
import { assetPageProps } from '@/lib/asset-management';
import { Assets } from '@/components/interfaces/AssetManagement/AssetDashboard';

const TeamAssetDashboard = ({
  slug: _slug,
  user,
  team,
  teamFeatures: _teamFeatures,
}) => {
  return (
    <div className="space-y-6">
      <Assets user={user} team={team} />
    </div>
  );
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  return assetPageProps(false)(context);
}

export default TeamAssetDashboard;
