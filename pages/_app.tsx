import app from '@/lib/app';
import { SessionProvider } from 'next-auth/react';
import { appWithTranslation } from 'next-i18next';
import Head from 'next/head';
import { Toaster } from 'react-hot-toast';
import type { AppPropsWithLayout } from 'types';
import { init } from '@socialgouv/matomo-next';

import '../styles/globals.css';
import 'quill/dist/quill.snow.css';
import { useEffect } from 'react';
import env from '@/lib/env';
import { Theme, applyTheme } from '@/lib/theme';
import { AccountLayout } from '@/components/layouts';

function MyApp({ Component, pageProps }: AppPropsWithLayout) {
  const { session, ...props } = pageProps;

  useEffect(() => {
    // Add Matomo
    // Signer pages carry bearer tokens in the URL: never load analytics there
    const isTokenPage =
      window.location.pathname.includes('/d/') ||
      window.location.pathname.startsWith('/compliance/');
    if (
      !isTokenPage &&
      env.matomo.enabled &&
      env.matomo.url &&
      env.matomo.siteId
    ) {
      init({
        url: env.matomo.url,
        siteId: env.matomo.siteId,
        disableCookies: true, // cookieless tracking — no consent banner needed
      });
    }

    if (env.darkModeEnabled) {
      applyTheme(localStorage.getItem('theme') as Theme);
    }
  }, []);

  const getLayout =
    Component.getLayout || ((page) => <AccountLayout>{page}</AccountLayout>);

  return (
    <>
      <Head>
        <title>{app.name}</title>
        <link rel="icon" href="/favicon.ico" />
      </Head>
      <SessionProvider session={session}>
        <Toaster toastOptions={{ duration: 4000 }} />
        {getLayout(<Component {...props} />)}
      </SessionProvider>
    </>
  );
}

export default appWithTranslation<never>(MyApp);
