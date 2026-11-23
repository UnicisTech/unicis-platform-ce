import { useState, useEffect } from 'react';
import { useTranslation } from 'next-i18next';
import { Loading } from '@/components/shared';
import { useSession } from 'next-auth/react';
import Header from './Header';
import Drawer from './Drawer';
import useTeam from 'hooks/useTeam';
import { setCustomDimension, setUserId } from '@/lib/matomo/client';
import { getTeamCscIso } from '@/lib/properties';

import AiChat from './AiChat';
import useTeamEntitlement from '@/hooks/useTeamEntitlement';

export default function AppShell({ children }) {
  const { t } = useTranslation('common');
  const { data: session, status } = useSession();
  const { team } = useTeam();
  const { tier } = useTeamEntitlement(team?.id, team?.slug);

  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Custom Dimensions 1 (Licensed Tier) and 2 (Frameworks Enabled) must
  // be created in Matomo Admin > Manage Custom Dimensions before this does
  // anything — Matomo silently ignores unset dimension slots.
  // Custom Dimension 3 (Logged-in State) and the Matomo User ID.
  const userId = session?.user?.id;
  useEffect(() => {
    if (status !== 'authenticated') return;
    setCustomDimension(3, 'logged-in');
    if (userId) setUserId(userId);
  }, [status, userId]);

  useEffect(() => {
    if (!team) return;
    setCustomDimension(1, tier);
    const csc_iso = getTeamCscIso(team.properties);
    if (csc_iso?.length) {
      setCustomDimension(2, csc_iso.join(','));
    }
  }, [team, tier]);

  if (status === 'loading') {
    return <Loading />;
  }

  if (status === 'unauthenticated') {
    return <p>{t('errors.accessDenied')}</p>;
  }

  return (
    <>
      <Drawer sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
      <AiChat />
      <div className="lg:pl-64 dark:border-gray-200">
        <Header setSidebarOpen={setSidebarOpen} />
        <main className="py-6 dark:bg-black">
          <div className="mx-auto px-4 sm:px-6 lg:px-6">{children}</div>
        </main>
      </div>
    </>
  );
}
