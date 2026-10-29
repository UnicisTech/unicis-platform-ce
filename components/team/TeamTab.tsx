import useHasPlan from '@/hooks/useHasPlan';
import {
  Cog6ToothIcon,
  DocumentMagnifyingGlassIcon,
  KeyIcon,
  PaperAirplaneIcon,
  ShieldExclamationIcon,
  UserPlusIcon,
  TagIcon,
  GlobeAltIcon,
} from '@heroicons/react/24/outline';
import type { Team } from 'types';
import classNames from 'classnames';
import useCanAccess from 'hooks/useCanAccess';
import Link from 'next/link';
import { useTranslation } from 'next-i18next';
import { useEffect } from 'react';
import { TeamFeature } from 'types';

interface TeamTabProps {
  activeTab: string;
  team: Team;
  teamFeatures: TeamFeature;
}

const TeamTab = ({ activeTab, team, teamFeatures }: TeamTabProps) => {
  const { canAccess } = useCanAccess(team.slug);
  const { t } = useTranslation(['common', 'fleet', 'compliance-portal']);
  const { hasPlan, checkedHasPlan, checkedPlanSlug } = useHasPlan();

  useEffect(() => {
    hasPlan(team.slug);
  }, [hasPlan, team.slug]);

  const hasCurrentTeamPlan =
    checkedPlanSlug === team.slug && checkedHasPlan === true;

  const navigations = [
    {
      name: t('settings-tabs.settings'),
      href: `/teams/${team.slug}/settings`,
      active: activeTab === 'settings',
      icon: Cog6ToothIcon,
    },
  ];

  if (canAccess('team_billing', ['read', 'update'])) {
    navigations.push({
      name: t('settings-tabs.billing'),
      href: `/teams/${team.slug}/billing`,
      active: activeTab === 'billing',
      icon: Cog6ToothIcon,
    });
  }

  if (canAccess('team_member', ['create', 'update', 'read', 'delete'])) {
    navigations.push({
      name: t('settings-tabs.members'),
      href: `/teams/${team.slug}/members`,
      active: activeTab === 'members',
      icon: UserPlusIcon,
    });
  }

  if (canAccess('iap_course', ['read']) && canAccess('iap_reports', ['read'])) {
    navigations.push({
      name: t('settings-tabs.training'),
      href: `/teams/${team.slug}/iap/admin`,
      active: activeTab === 'iap/admin',
      icon: UserPlusIcon,
    });
  }

  if (
    teamFeatures?.sso &&
    canAccess('team_sso', ['create', 'update', 'read', 'delete'])
  ) {
    navigations.push({
      name: t('settings-tabs.single-sign-on'),
      href: `/teams/${team.slug}/saml`,
      active: activeTab === 'saml',
      icon: ShieldExclamationIcon,
    });
  }

  if (
    teamFeatures?.dsync &&
    canAccess('team_dsync', ['create', 'update', 'read', 'delete'])
  ) {
    navigations.push({
      name: t('settings-tabs.directory-sync'),
      href: `/teams/${team.slug}/directory-sync`,
      active: activeTab === 'directory-sync',
      icon: UserPlusIcon,
    });
  }

  if (
    teamFeatures?.auditLog &&
    canAccess('team_audit_log', ['create', 'update', 'read', 'delete'])
  ) {
    navigations.push({
      name: t('settings-tabs.audit-logs'),
      href: `/teams/${team.slug}/audit-logs`,
      active: activeTab === 'audit-logs',
      icon: DocumentMagnifyingGlassIcon,
    });
  }

  if (
    teamFeatures?.webhook &&
    canAccess('team_webhook', ['create', 'update', 'read', 'delete'])
  ) {
    navigations.push({
      name: t('settings-tabs.webhooks'),
      href: `/teams/${team.slug}/webhooks`,
      active: activeTab === 'webhooks',
      icon: PaperAirplaneIcon,
    });
  }

  if (
    teamFeatures?.apiKey &&
    canAccess('team_api_key', ['create', 'update', 'read', 'delete'])
  ) {
    navigations.push({
      name: t('settings-tabs.api-keys'),
      href: `/teams/${team.slug}/api-keys`,
      active: activeTab === 'api-keys',
      icon: KeyIcon,
    });
  }

  if (canAccess('compliance_portal', ['read'])) {
    navigations.push({
      name: t('compliance-portal:tab', { defaultValue: 'Compliance Portal' }),
      href: `/teams/${team.slug}/compliance-portal`,
      active: activeTab === 'compliance-portal',
      icon: GlobeAltIcon,
    });
  }

  if (
    canAccess('asset_settings', ['create', 'update', 'read', 'delete']) &&
    hasCurrentTeamPlan
  ) {
    navigations.push({
      name: t('fleet:asset-management', { defaultValue: 'Asset Management' }),
      href: `/teams/${team.slug}/asset-management`,
      active: activeTab === 'asset-management',
      icon: TagIcon,
    });
  }

  return (
    <div className="flex flex-col pb-6">
      <nav
        className="flex space-x-5 border-b border-slate-200 dark:border-slate-700 overflow-x-auto no-scrollbar"
        aria-label="Tabs"
      >
        {navigations.map((menu) => (
          <Link
            key={menu.href}
            href={menu.href}
            className={classNames(
              'inline-flex items-center border-b-2 py-4 text-sm font-medium whitespace-nowrap',
              menu.active
                ? 'border-slate-900 dark:border-slate-200 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 hover:text-slate-700 dark:hover:text-slate-200'
            )}
          >
            {menu.name}
          </Link>
        ))}
      </nav>
    </div>
  );
};

export default TeamTab;
