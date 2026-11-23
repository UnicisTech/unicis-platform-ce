import { useState } from 'react';
import type { GetServerSidePropsContext } from 'next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { useTranslation } from 'next-i18next';
import { Button } from '@/components/shadcn/ui/button';
import PublicShell, {
  PublicCard,
} from '@/components/documentation/PublicShell';
import { setTokenPageHeaders } from '@/lib/documentation/public-api';
import { resolveLocale } from '@/lib/documentation/consent';
import { getConfirmView, type ConfirmView } from 'models/documentation-share';

type Props = { view: ConfirmView; lang: string; confirmToken: string };

/**
 * Opening this link only shows a Confirm button. Confirmation is a POST, so
 * email scanners that fetch links never create a false confirmation.
 */
const ConfirmPage = ({ view, lang, confirmToken }: Props) => {
  const { t } = useTranslation(['common', 'documentation']);
  const [state, setState] = useState<
    'idle' | 'confirmed' | 'expired' | 'error'
  >(view.state === 'confirmed' ? 'confirmed' : 'idle');
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/public/documentation/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmToken }),
      });
      setState(r.ok ? 'confirmed' : r.status === 410 ? 'expired' : 'error');
    } catch {
      setState('error');
    } finally {
      setBusy(false);
    }
  };

  const unavailable =
    view.state === 'invalid' || view.state === 'expired' || state === 'expired';

  return (
    <PublicShell
      lang={lang}
      title={t('documentation:public.confirm-title')}
      noindex
    >
      <PublicCard>
        <div className="p-6 space-y-3">
          <h1 className="text-[18px] font-semibold text-slate-900 dark:text-slate-100">
            {t('documentation:public.confirm-title')}
          </h1>
          {unavailable ? (
            <p
              role="status"
              className="text-[14px] text-slate-600 dark:text-slate-300"
            >
              {view.state === 'expired' || state === 'expired'
                ? t('documentation:public.link-expired')
                : t('documentation:public.unavailable-body')}
            </p>
          ) : state === 'confirmed' ? (
            <p
              role="status"
              className="text-[14px] text-green-800 dark:text-green-300"
            >
              {t('documentation:public.confirmed')}
            </p>
          ) : (
            view.state === 'pending' && (
              <>
                <p className="text-[14px] text-slate-700 dark:text-slate-200">
                  {t('documentation:public.confirm-body', {
                    name: view.name,
                    title: view.title,
                    version: view.version,
                  })}
                </p>
                <Button onClick={confirm} disabled={busy}>
                  {t('documentation:public.confirm')}
                </Button>
                {state === 'error' && (
                  <p
                    role="alert"
                    className="text-[13px] text-red-600 dark:text-red-400"
                  >
                    {t('documentation:public.error')}
                  </p>
                )}
              </>
            )
          )}
        </div>
      </PublicCard>
    </PublicShell>
  );
};

export const getServerSideProps = async (
  context: GetServerSidePropsContext
) => {
  setTokenPageHeaders(context.res);
  const confirmToken = String(context.params?.confirmToken ?? '');
  const view = await getConfirmView(confirmToken);
  const requested =
    typeof context.query.lang === 'string' ? context.query.lang : undefined;
  const lang = resolveLocale(
    requested ??
      (view.state === 'pending' || view.state === 'confirmed'
        ? view.language
        : context.locale)
  );
  if (context.locale !== lang) {
    return {
      redirect: {
        destination: `/${lang}/d/confirm/${confirmToken}`,
        permanent: false,
      },
      props: {},
    };
  }
  return {
    props: {
      view,
      lang,
      confirmToken,
      ...(await serverSideTranslations(lang, ['common', 'documentation'])),
    },
  };
};

ConfirmPage.getLayout = (page: React.ReactElement) => page;

export default ConfirmPage;
