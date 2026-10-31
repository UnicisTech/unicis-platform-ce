import { useState } from 'react';
import type { GetServerSidePropsContext } from 'next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { useTranslation } from 'next-i18next';
import { Button } from '@/components/shadcn/ui/button';
import { Checkbox } from '@/components/shadcn/ui/checkbox';
import { Input } from '@/components/shadcn/ui/input';
import { Label } from '@/components/shadcn/ui/label';
import PublicShell, {
  PublicCard,
  SafeHtml,
} from '@/components/documentation/PublicShell';
import { setTokenPageHeaders } from '@/lib/documentation/public-api';
import {
  buildConsentText,
  getPrivacyNotice,
  resolveLocale,
} from '@/lib/documentation/consent';
import { renderMarkdownSafe } from '@/lib/documentation/render';
import { resolvePublicToken } from 'models/documentation-share';

type Props =
  | { state: 'unavailable'; lang: string }
  | {
      state: 'ok';
      lang: string;
      token: string;
      mode: 'OPEN' | 'ROSTER';
      title: string;
      teamName: string;
      version: number;
      classification: string;
      html: string;
      recipientName: string | null;
      alreadyConfirmed: boolean;
      acknowledgeable: boolean;
      attachments: { id: string; filename: string }[];
      consentText: string;
      privacy: string;
    };

const SignerPage = (props: Props) => {
  const { t } = useTranslation(['common', 'documentation']);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [touched, setTouched] = useState(false);
  const [result, setResult] = useState<'idle' | 'sent' | 'confirmed' | 'error'>(
    'idle'
  );

  if (props.state === 'unavailable') {
    return (
      <PublicShell
        branded
        lang={props.lang}
        title={t('documentation:public.unavailable-title')}
        noindex
      >
        <PublicCard>
          <div className="p-6" role="status">
            <h1 className="text-[18px] font-semibold text-slate-900 dark:text-slate-100">
              {t('documentation:public.unavailable-title')}
            </h1>
            <p className="mt-2 text-[14px] text-slate-600 dark:text-slate-300">
              {t('documentation:public.unavailable-body')}
            </p>
          </div>
        </PublicCard>
      </PublicShell>
    );
  }

  const emailInvalid = touched && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const nameInvalid = touched && !name.trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!consent) return;
    try {
      if (props.mode === 'ROSTER') {
        const r = await fetch('/api/public/documentation/roster-confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: props.token,
            consent: true,
            locale: props.lang,
          }),
        });
        setResult(r.ok ? 'confirmed' : 'error');
        return;
      }
      if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
      const r = await fetch('/api/public/documentation/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: props.token,
          name,
          email,
          consent: true,
          locale: props.lang,
        }),
      });
      setResult(r.ok ? 'sent' : 'error');
    } catch {
      setResult('error');
    }
  };

  return (
    <PublicShell
      branded
      lang={props.lang}
      title={`${props.title} v${props.version}`}
      noindex
    >
      <div className="space-y-4">
        <PublicCard label={props.title}>
          <header className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
            <p className="text-[12px] text-slate-500 dark:text-slate-400">
              {props.teamName}
            </p>
            <h1 className="text-[20px] font-semibold text-slate-900 dark:text-slate-100 break-words">
              {props.title}
            </h1>
            <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
              {t('documentation:public.version', { version: props.version })} ·{' '}
              {t(`documentation:classification.${props.classification}`)}
            </p>
          </header>
          <div className="px-4 sm:px-6 py-4">
            <SafeHtml html={props.html} />
            {props.attachments.length > 0 && (
              <ul className="mt-4 space-y-1 text-[13px]">
                {props.attachments.map((a) => (
                  <li key={a.id}>
                    <a
                      className="underline text-blue-700 dark:text-blue-400"
                      href={`/api/public/documentation/file/${props.token}/${a.id}`}
                    >
                      {a.filename}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </PublicCard>

        {props.acknowledgeable && (
          <PublicCard label={t('documentation:public.acknowledge')}>
            <div className="px-4 sm:px-6 py-4 space-y-4">
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                {t('documentation:public.acknowledge')}
              </h2>
              {props.alreadyConfirmed || result === 'confirmed' ? (
                <p
                  role="status"
                  className="text-[14px] text-green-800 dark:text-green-300"
                >
                  {t('documentation:public.already-confirmed')}
                </p>
              ) : result === 'sent' ? (
                <p
                  role="status"
                  className="text-[14px] text-slate-800 dark:text-slate-100"
                >
                  {t('documentation:public.check-email')}
                </p>
              ) : (
                <form onSubmit={submit} noValidate className="space-y-4">
                  {props.mode === 'OPEN' ? (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="sg-name">
                          {t('documentation:public.name')}
                        </Label>
                        <Input
                          id="sg-name"
                          value={name}
                          autoComplete="name"
                          aria-invalid={nameInvalid}
                          aria-describedby={
                            nameInvalid ? 'sg-name-err' : undefined
                          }
                          onChange={(e) => setName(e.target.value)}
                        />
                        {nameInvalid && (
                          <p
                            id="sg-name-err"
                            role="alert"
                            className="text-[12px] text-red-600 dark:text-red-400"
                          >
                            {t('documentation:public.name-required')}
                          </p>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="sg-email">
                          {t('documentation:public.email')}
                        </Label>
                        <Input
                          id="sg-email"
                          type="email"
                          value={email}
                          autoComplete="email"
                          aria-invalid={emailInvalid}
                          aria-describedby={
                            emailInvalid ? 'sg-email-err' : undefined
                          }
                          onChange={(e) => setEmail(e.target.value)}
                        />
                        {emailInvalid && (
                          <p
                            id="sg-email-err"
                            role="alert"
                            className="text-[12px] text-red-600 dark:text-red-400"
                          >
                            {t('documentation:roster.error-INVALID_EMAIL')}
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="text-[14px] text-slate-700 dark:text-slate-200">
                      {t('documentation:public.hello', {
                        name: props.recipientName ?? '',
                      })}
                    </p>
                  )}
                  <div className="flex items-start gap-2">
                    <Checkbox
                      id="sg-consent"
                      checked={consent}
                      onCheckedChange={(v) => setConsent(v === true)}
                    />
                    <Label
                      htmlFor="sg-consent"
                      className="font-normal leading-snug text-slate-700 dark:text-slate-200"
                    >
                      {props.consentText}
                    </Label>
                  </div>
                  {touched && !consent && (
                    <p
                      role="alert"
                      className="text-[12px] text-red-600 dark:text-red-400"
                    >
                      {t('documentation:public.consent-required')}
                    </p>
                  )}
                  <Button type="submit">
                    {props.mode === 'ROSTER'
                      ? t('documentation:public.confirm')
                      : t('documentation:public.send-link')}
                  </Button>
                  {result === 'error' && (
                    <p
                      role="alert"
                      className="text-[13px] text-red-600 dark:text-red-400"
                    >
                      {t('documentation:public.error')}
                    </p>
                  )}
                </form>
              )}
              <p className="text-[12px] text-slate-500 dark:text-slate-400">
                {props.privacy}
              </p>
            </div>
          </PublicCard>
        )}
      </div>
    </PublicShell>
  );
};

export const getServerSideProps = async (
  context: GetServerSidePropsContext
) => {
  setTokenPageHeaders(context.res);
  const token = String(context.params?.token ?? '');
  const view = await resolvePublicToken(token);
  const requested =
    typeof context.query.lang === 'string' ? context.query.lang : undefined;
  const lang = resolveLocale(requested ?? view?.language ?? context.locale);

  // Page locale follows the document language, with a ?lang= override (spec 13)
  if (context.locale !== lang) {
    return {
      redirect: { destination: `/${lang}/d/${token}`, permanent: false },
      props: {},
    };
  }
  const translations = await serverSideTranslations(lang, [
    'common',
    'documentation',
  ]);

  if (!view) {
    return { props: { state: 'unavailable', lang, ...translations } };
  }
  return {
    props: {
      state: 'ok',
      lang,
      token,
      mode: view.mode,
      title: view.title,
      teamName: view.teamName,
      version: view.version,
      classification: view.classification,
      html: renderMarkdownSafe(view.content),
      recipientName: view.recipientName,
      alreadyConfirmed: view.alreadyConfirmed,
      acknowledgeable: view.acknowledgeable,
      attachments: view.attachments,
      consentText: buildConsentText(lang, view.title, view.version),
      privacy: getPrivacyNotice(lang),
      ...translations,
    },
  };
};

SignerPage.getLayout = (page: React.ReactElement) => page;

export default SignerPage;
