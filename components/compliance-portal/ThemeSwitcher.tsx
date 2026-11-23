import { useTranslation } from 'next-i18next';
import useTheme from 'hooks/useTheme';
import { applyTheme, type Theme } from '@/lib/theme';

/** System / light / dark, sharing the app's `theme` preference in localStorage. */
const ThemeSwitcher = () => {
  const { t } = useTranslation('common');
  const { selectedTheme, themes, setTheme } = useTheme();

  const choose = (id: Theme) => {
    try {
      localStorage.setItem('theme', id);
    } catch {
      // storage can be blocked: the choice then only lasts for this view
    }
    applyTheme(id);
    setTheme(id);
  };

  return (
    <div
      role="group"
      aria-label={t('theme', { defaultValue: 'Theme' })}
      className="inline-flex overflow-hidden rounded-md border border-slate-300 dark:border-slate-600"
    >
      {themes.map(({ id, name, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={selectedTheme.id === id}
          aria-label={name}
          title={name}
          onClick={() => choose(id as Theme)}
          className={`min-h-[40px] min-w-[40px] px-2.5 py-1 transition-colors ${
            selectedTheme.id === id
              ? 'bg-blue-600 text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
          }`}
        >
          <Icon className="h-4 w-4" aria-hidden />
        </button>
      ))}
    </div>
  );
};

export default ThemeSwitcher;
