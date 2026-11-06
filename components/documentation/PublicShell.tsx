import Head from 'next/head';
import { useEffect } from 'react';
import { useTranslation } from 'next-i18next';
import UnicisFooter from '@/components/shared/UnicisFooter';

/** Own component so only branded pages need the documentation namespace. */
const BrandedFooter = () => {
  const { t } = useTranslation('documentation');
  return (
    <UnicisFooter
      className="mt-6 rounded-xl"
      labels={{
        poweredBy: t('branding.powered-by'),
        tagline: t('branding.tagline'),
        learnMore: t('branding.learn-more'),
      }}
    />
  );
};

/**
 * Standalone page chrome for signers and public readers: not the app shell.
 * `<html lang>` follows the page locale (WCAG 3.1.1).
 */
const PublicShell = ({
  lang,
  title,
  noindex,
  wide,
  branded,
  children,
}: {
  lang: string;
  title: string;
  noindex?: boolean;
  wide?: boolean;
  /** Adds the "Powered by Unicis Platform" footer (needs the documentation namespace). */
  branded?: boolean;
  children: React.ReactNode;
}) => {
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <>
      <Head>
        <title>{title}</title>
        {noindex && <meta name="robots" content="noindex, nofollow" />}
        {noindex && <meta name="referrer" content="no-referrer" />}
      </Head>
      <main className="min-h-screen bg-slate-50 dark:bg-slate-900 px-4 sm:px-6 py-8">
        <div className={`mx-auto w-full ${wide ? 'max-w-4xl' : 'max-w-3xl'}`}>
          {children}
          {branded && <BrandedFooter />}
        </div>
      </main>
    </>
  );
};

export const PublicCard = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label?: string;
}) => (
  <section
    aria-label={label}
    className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden"
  >
    {children}
  </section>
);

export const SafeHtml = ({ html }: { html: string }) => (
  <div
    className="prose prose-slate dark:prose-invert max-w-none text-[14px] [&_table]:block [&_table]:overflow-x-auto"
    // Sanitized with DOMPurify on the server (lib/documentation/render.ts)
    // bearer:disable javascript_react_dangerously_set_inner_html
    dangerouslySetInnerHTML={{ __html: html }}
  />
);

export default PublicShell;
