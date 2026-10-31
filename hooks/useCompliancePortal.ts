import useSWR from 'swr';
import fetcher from '@/lib/fetcher';
import type { ApiResponse } from 'types';

export type AssuranceStatus =
  | 'CERTIFIED'
  | 'AUDITED'
  | 'SELF_ASSESSED'
  | 'IN_PROGRESS';

export type PortalSettings = {
  entitled: boolean;
  appUrl: string;
  activatedFrameworks: string[];
  portal: {
    enabled: boolean;
    portalSlug: string;
    enabledAt: string | null;
    showSubprocessors: boolean;
    showControlStatus: boolean;
    showPolicies: boolean;
    showPrivacy: boolean;
    contactEmail: string | null;
    introText: string | null;
    frameworkKeys: string[];
    frameworks: {
      frameworkKey: string;
      status: AssuranceStatus;
      body: string | null;
      scope: string | null;
      validUntil: string | null;
      certificate: {
        filename: string;
        size: number;
        uploadedAt: string;
      } | null;
    }[];
    exclusions: {
      id: string;
      kind: 'SUBPROCESSOR' | 'POLICY';
      sourceId: string;
    }[];
  } | null;
  candidates: {
    subprocessors: { sourceId: string; name: string }[];
    incomplete: { taskId: string; taskNumber?: number }[];
    policies: { id: string; title: string; reviewOverdue: boolean }[];
  };
};

const base = (slug: string) => `/api/teams/${slug}/compliance-portal`;

export const useCompliancePortal = (slug?: string) => {
  const { data, error, isLoading, mutate } = useSWR<
    ApiResponse<PortalSettings>
  >(slug ? base(slug) : null, fetcher);
  return { settings: data?.data, error, isLoading, mutate };
};

export const portalRequest = async <T = unknown>(
  slug: string,
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  payload?: unknown
): Promise<T> => {
  const res = await fetch(`${base(slug)}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || 'Request failed');
  }
  return json.data as T;
};
