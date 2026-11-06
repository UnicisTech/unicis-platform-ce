import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';
import classNames from 'classnames';
import { useTranslation } from 'next-i18next';
import { Separator } from '@/components/shadcn/ui/separator';
import React from 'react';

export interface MenuItem {
  name: string;
  href: string;
  icon?: React.ElementType<{ className?: string }>;
  className?: string;
  openInNewTab?: boolean;
  active?: boolean;
  items?: Omit<MenuItem, 'icon' | 'items'>[];
  /** Optional count badge shown on the nav item (only rendered when count > 0) */
  badge?: { count: number; variant: 'red' | 'amber' | 'neutral' | 'orange' };
}

export interface NavigationProps {
  activePathname?: string | null;
}

interface NavigationItemsProps {
  menus: (MenuItem | null)[];
}

interface NavigationItemProps {
  menu: MenuItem;
  className?: string;
}

export const NavigationItems: React.FC<NavigationItemsProps> = ({ menus }) => (
  <ul role="list" className="flex flex-1 flex-col gap-1">
    {menus.map((menu) =>
      menu ? (
        <li key={menu.name}>
          {menu.name === 'line-break' ? (
            <Separator className="my-1" />
          ) : (
            <>
              <NavigationItem menu={menu} className={menu.className} />
              {menu.items && menu.items.length > 0 && (
                <ul className="mt-1 flex flex-col gap-1">
                  {menu.items.map((sub) => (
                    <li key={sub.name}>
                      <NavigationItem menu={sub} className="pl-9" />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </li>
      ) : null
    )}
  </ul>
);

const NavigationItem: React.FC<NavigationItemProps> = ({ menu }) => {
  const { t } = useTranslation('common');
  const isExternal = menu.href.startsWith('http');
  const newTab = isExternal || menu.openInNewTab;

  return (
    <Link
      href={menu.href}
      target={newTab ? '_blank' : undefined}
      rel={newTab ? 'noopener noreferrer' : undefined}
      className={classNames(
        'flex items-center rounded-md text-[13px] px-2 p-2 gap-2 transition-colors',
        menu.active
          ? 'bg-ub-blue-bg text-ub-blue-text font-medium'
          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 hover:text-slate-700 dark:text-slate-200'
      )}
    >
      {menu.icon && (
        // Wrap in a span so CSS filter can grey out PNG image icons when inactive.
        // Heroicon/Lucide SVG icons also receive a text-colour class (uses currentColor).
        <span
          className="flex-none shrink-0 flex items-center justify-center h-5 w-5"
          style={
            menu.active ? undefined : { filter: 'grayscale(1)', opacity: 0.45 }
          }
        >
          <menu.icon
            className={classNames(
              'h-5 w-5 min-h-5 min-w-5',
              menu.active
                ? 'text-ub-blue'
                : 'text-slate-500 dark:text-slate-400'
            )}
            aria-hidden="true"
          />
        </span>
      )}
      <span className="min-w-0 flex-1">{menu.name}</span>
      {menu.badge && menu.badge.count > 0 && (
        <span
          className={classNames(
            'ml-auto flex-shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-md min-w-[20px] text-center leading-none',
            menu.badge.variant === 'orange'
              ? 'bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-400'
              : menu.badge.variant === 'red'
                ? 'bg-red-100 text-red-700 dark:text-red-400'
                : menu.badge.variant === 'amber'
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400'
          )}
        >
          {menu.badge.count > 99 ? '99+' : menu.badge.count}
        </span>
      )}
      {newTab && (
        <>
          <ArrowTopRightOnSquareIcon
            className="h-3 w-3 shrink-0 text-slate-300"
            aria-hidden="true"
          />
          <span className="sr-only">
            {t('opens-in-new-tab', { defaultValue: '(opens in new tab)' })}
          </span>
        </>
      )}
    </Link>
  );
};

export default NavigationItems;
