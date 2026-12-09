import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'next-i18next';
import useSWR, { useSWRConfig } from 'swr';
import { useDisplayedEntitlement } from '@/hooks/useTeamEntitlement';
import { Loader2 } from 'lucide-react';
import { Copy } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { copyToClipboard } from '@/lib/common';
import {
  ManagementCard,
  ManagementCardContent,
  ManagementCardHeader,
} from '@/components/shared/ManagementCard';
import { Button } from '@/components/shadcn/ui/button';
import { Input } from '@/components/shadcn/ui/input';
import { Label } from '@/components/shadcn/ui/label';
import type {
  LicenseManagementErrorCode,
  LicenseManagementResponse,
} from '@/types/license';

const fetchStatus = async (url: string): Promise<LicenseManagementResponse> => {
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'same-origin',
  });
  const json = (await response.json()) as LicenseManagementResponse;
  if (!response.ok) throw new Error(json.error?.code);
  return json;
};

/** Rendered only for a session ADMIN by the settings page. The API repeats
 * authorization against current membership; this component grants no access.
 */
const TeamLicenseSettings = ({
  teamId,
  teamSlug,
}: {
  teamId: string;
  teamSlug: string;
}) => {
  const { t, i18n } = useTranslation('license');
  const { t: tc } = useTranslation('common');
  const { mutate: refreshAccess } = useSWRConfig();
  const url = `/api/teams/${encodeURIComponent(teamSlug)}/license`;
  const {
    data: response,
    error,
    isLoading,
    mutate,
  } = useSWR(url, fetchStatus, {
    shouldRetryOnError: false,
    refreshInterval: 30000,
  });
  const data = response?.data?.teamId === teamId ? response.data : null;
  const display = useDisplayedEntitlement(
    !error && data
      ? {
          teamId: data.teamId,
          tier: data.effectiveTier,
          status: data.status,
          expiresAt: data.expiresAt,
          graceUntil: data.graceUntil,
        }
      : undefined,
    teamId
  );
  const [licenseKey, setLicenseKey] = useState('');
  const [offlineFile, setOfflineFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const requestPending = useRef(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{
    error: boolean;
    text: string;
  } | null>(null);
  const errors: Record<LicenseManagementErrorCode, string> = {
    UNAUTHENTICATED: t('errors.session'),
    FORBIDDEN: t('errors.forbidden'),
    INVALID_REQUEST: t('errors.request'),
    INVALID_ORIGIN: t('errors.request'),
    UNSUPPORTED_MEDIA_TYPE: t('errors.request'),
    PAYLOAD_TOO_LARGE: t('errors.request'),
    RATE_LIMITED: t('errors.rate-limit'),
    METHOD_NOT_ALLOWED: t('errors.request'),
    LICENSE_INVALID: t('errors.invalid'),
    LICENSE_VERIFICATION_UNAVAILABLE: t('errors.verification'),
    LICENSE_MANAGEMENT_UNAVAILABLE: t('errors.unavailable'),
    LICENSE_KEY_STORAGE_UNAVAILABLE: t('errors.key-storage'),
    LICENSE_ONLINE_DISABLED: t('online-disabled'),
    LICENSE_NOT_ONLINE: t('errors.not-online'),
    LICENSE_OFFLINE_UNSUPPORTED: t('errors.offline-unsupported'),
    LICENSE_CLOCK_ERROR: t('errors.clock'),
    LICENSE_BUSY: t('errors.busy'),
    LICENSE_CONFLICT: t('errors.conflict'),
  };
  const tiers = {
    COMMUNITY: t('tiers.community'),
    PREMIUM: t('tiers.premium'),
    ULTIMATE: t('tiers.ultimate'),
  };
  const statuses = {
    unverified: t('statuses.unverified'),
    verified: t('statuses.verified'),
    invalid: t('statuses.invalid'),
    revoked: t('statuses.revoked'),
    expired: t('statuses.expired'),
    'clock-error': t('statuses.clock-error'),
    grace: t('statuses.grace'),
    'grace-exhausted': t('statuses.grace-exhausted'),
  };
  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(i18n.language, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(value))
      : t('none');

  const submit = async (action: 'activate' | 'recheck' | 'offline') => {
    if (requestPending.current) return;
    requestPending.current = true;
    const recheck = action === 'recheck';
    const offline = action === 'offline';
    setPending(true);
    setMessage(null);
    const candidateFile = offlineFile;
    let body: BodyInit = JSON.stringify(
      recheck ? {} : { licenseKey: licenseKey.trim() }
    );
    // Clear the input on submission, including failed candidates. Never put the
    // credential in SWR, storage, navigation, analytics or error messages.
    setLicenseKey('');
    if (offline) {
      setOfflineFile(null);
      if (fileInput.current) fileInput.current.value = '';
    }
    try {
      if (offline) {
        if (
          !candidateFile ||
          !candidateFile.size ||
          candidateFile.size > 32768
        ) {
          setMessage({ error: true, text: t('errors.file') });
          return;
        }
        // Send the original bytes, so the authenticated server can reject bad
        // UTF-8/duplicate fields. No token is parsed into UI state or SWR.
        body = await candidateFile.arrayBuffer();
      }
      const result = await fetch(
        offline ? `${url}/offline` : recheck ? `${url}/recheck` : url,
        {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            'X-Unicis-License-Request': '1',
          },
          body,
        }
      );
      const json = (await result.json()) as LicenseManagementResponse;
      if (result.ok && json.data?.teamId === teamId && !json.error) {
        await mutate(json, { revalidate: false });
        setMessage({
          error: false,
          text: offline
            ? t('success-imported')
            : recheck
              ? t('success-rechecked')
              : t('success-activated'),
        });
      } else {
        // A recheck may have persisted an authoritative rejection or outage.
        await mutate();
        const code = json.error?.code;
        setMessage({
          error: true,
          text:
            code && Object.hasOwn(errors, code)
              ? errors[code]
              : t('errors.unavailable'),
        });
      }
    } catch {
      setMessage({ error: true, text: t('errors.unavailable') });
      await mutate().catch(() => undefined);
    } finally {
      requestPending.current = false;
      setPending(false);
      // Only revalidate already-mounted current-cache consumers. No credential
      // or proof is copied into their public display/feature metadata.
      const prefix = `/api/teams/${encodeURIComponent(teamSlug)}`;
      const keys = new Set([
        '/api/teams',
        `${prefix}/entitlement`,
        `${prefix}/asset-access`,
        `${prefix}/ai-access`,
        `${prefix}/framework-access`,
        `${prefix}/audit-access`,
        `${prefix}/api-keys`,
      ]);
      void refreshAccess(
        (key) => typeof key === 'string' && keys.has(key)
      ).catch(() => undefined);
    }
  };

  const activate = (event: FormEvent) => {
    event.preventDefault();
    void submit('activate');
  };

  return (
    <ManagementCard>
      <ManagementCardHeader title={t('title')} description={t('description')} />
      <ManagementCardContent className="space-y-4 p-4">
        <div className="space-y-1 text-sm">
          <Label>{t('team-id')}</Label>
          <div className="flex items-center gap-2">
            <p className="break-all font-mono">{teamId}</p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              title={tc('copy-to-clipboard')}
              aria-label={tc('copy-to-clipboard')}
              onClick={() => {
                copyToClipboard(teamId);
                toast.success(tc('copied-to-clipboard'));
              }}
            >
              <Copy className="h-4 w-4 text-muted-foreground" />
            </Button>
          </div>
          <p className="text-muted-foreground">{t('issuance-hint')}</p>
        </div>
        {isLoading && <p role="status">{t('loading')}</p>}
        {error && (
          <div role="alert" className="space-y-2">
            <p>
              {error.message === 'LICENSE_KEY_STORAGE_UNAVAILABLE'
                ? errors.LICENSE_KEY_STORAGE_UNAVAILABLE
                : t('errors.unavailable')}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => void mutate().catch(() => undefined)}
            >
              {t('retry')}
            </Button>
          </div>
        )}
        {data && (
          <>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">{t('hosting-type')}</dt>
                <dd>
                  {data.hostingType === 'saas'
                    ? t('hosting-saas')
                    : t('hosting-selfhosted')}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t('source')}</dt>
                <dd>
                  {data.source === 'OFFLINE'
                    ? t('source-offline')
                    : data.source === 'ONLINE'
                      ? t('source-online')
                      : t('none')}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t('status')}</dt>
                <dd>{statuses[display.status]}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t('effective-tier')}</dt>
                <dd>{tiers[display.tier]}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t('licensed-tier')}</dt>
                <dd>
                  {data.licensedTier ? tiers[data.licensedTier] : t('none')}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t('expiry')}</dt>
                <dd>{date(data.licenseExpiresAt)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">
                  {data.source === 'OFFLINE'
                    ? t('imported-at')
                    : t('last-check')}
                </dt>
                <dd>{date(data.verifiedAt)}</dd>
              </div>
              {data.source === 'OFFLINE' && (
                <div>
                  <dt className="text-muted-foreground">{t('file-expiry')}</dt>
                  <dd>{date(data.expiresAt)}</dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">{t('key')}</dt>
                <dd>{data.keyLast4 ? `••••${data.keyLast4}` : t('none')}</dd>
              </div>
            </dl>
            {display.status === 'grace' && (
              <p role="status">{t('grace-notice')}</p>
            )}
            {display.status === 'clock-error' && (
              <p role="alert">{t('clock-notice')}</p>
            )}
            {!data.onlineEnabled && <p role="status">{t('online-disabled')}</p>}
          </>
        )}
        <form onSubmit={activate} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor={`license-key-${teamId}`}>
              {t('activation-label')}
            </Label>
            <Input
              id={`license-key-${teamId}`}
              type="password"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={1024}
              value={licenseKey}
              onChange={(event) => setLicenseKey(event.target.value)}
              disabled={pending || !data?.onlineEnabled}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={pending || !data?.onlineEnabled || !licenseKey.trim()}
            >
              {pending && (
                <Loader2 aria-hidden="true" className="animate-spin" />
              )}
              {data?.source ? t('replace') : t('activate')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={
                pending || !data?.onlineEnabled || data.source !== 'ONLINE'
              }
              onClick={() => void submit('recheck')}
            >
              {t('recheck')}
            </Button>
          </div>
        </form>
        {data?.hostingType === 'selfhosted' && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit('offline');
            }}
            className="space-y-3 border-t pt-4"
          >
            <Label htmlFor={`license-file-${teamId}`}>
              {t('offline-label')}
            </Label>
            <p className="text-sm text-muted-foreground">{t('offline-hint')}</p>
            <Input
              ref={fileInput}
              id={`license-file-${teamId}`}
              type="file"
              accept=".license.json,.json,application/json"
              disabled={pending}
              onChange={(event) => {
                setOfflineFile(event.target.files?.[0] ?? null);
                setMessage(null);
              }}
            />
            <Button type="submit" disabled={pending || !offlineFile}>
              {t('import')}
            </Button>
          </form>
        )}
        {message && (
          <p role={message.error ? 'alert' : 'status'}>{message.text}</p>
        )}
      </ManagementCardContent>
    </ManagementCard>
  );
};

export default TeamLicenseSettings;
