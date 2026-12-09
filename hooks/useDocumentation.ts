import useSWR, { mutate } from 'swr';
import fetcher from '@/lib/fetcher';
import type {
  AcknowledgementSummary,
  DocumentationDetails,
  DocumentationListResponse,
  DocumentationRevisionDetails,
  DocumentationRevisionSummary,
  LinkedDocumentInfo,
  LinkedTaskInfo,
  RecipientInfo,
  ShareLinkInfo,
} from 'types/documentation';
import type { ApiResponse } from 'types';

const base = (slug: string) => `/api/teams/${slug}/documentation`;

export const useDocumentationList = (
  slug?: string,
  params: Record<string, string | number | boolean | undefined> = {}
) => {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '' && v !== false) qs.set(k, String(v));
  });
  const url = slug ? `${base(slug)}?${qs.toString()}` : null;
  const {
    data,
    error,
    isLoading,
    mutate: revalidate,
  } = useSWR<ApiResponse<DocumentationListResponse>>(url, fetcher);
  return { list: data?.data, error, isLoading, mutate: revalidate };
};

export const useDocumentationCounts = (slug?: string, enabled = true) => {
  const { data } = useSWR<
    ApiResponse<{
      total: number;
      overdue: number;
      byTask: Record<string, number>;
    }>
  >(slug && enabled ? `${base(slug)}/counts` : null, fetcher);
  return {
    total: data?.data?.total ?? 0,
    overdue: data?.data?.overdue ?? 0,
    byTask: data?.data?.byTask ?? {},
  };
};

export const useDocumentationDetails = (slug?: string, docId?: string) => {
  const url = slug && docId ? `${base(slug)}/${docId}` : null;
  const {
    data,
    error,
    isLoading,
    mutate: revalidate,
  } = useSWR<ApiResponse<DocumentationDetails>>(url, fetcher, {
    refreshInterval: 30_000,
  });
  return { doc: data?.data, error, isLoading, mutate: revalidate };
};

export const useRevisions = (slug?: string, docId?: string) => {
  const url = slug && docId ? `${base(slug)}/${docId}/revisions` : null;
  const { data, mutate: revalidate } = useSWR<
    ApiResponse<DocumentationRevisionSummary[]>
  >(url, fetcher);
  return { revisions: data?.data ?? [], mutate: revalidate };
};

export const useRevision = (
  slug?: string,
  docId?: string,
  revisionId?: string
) => {
  const url =
    slug && docId && revisionId
      ? `${base(slug)}/${docId}/revisions/${revisionId}`
      : null;
  const { data, isLoading } = useSWR<ApiResponse<DocumentationRevisionDetails>>(
    url,
    fetcher
  );
  return { revision: data?.data, isLoading };
};

/** Linked tasks of a document (document side). */
export const useDocumentTasks = (slug?: string, docId?: string) => {
  const url = slug && docId ? `${base(slug)}/${docId}/tasks` : null;
  const {
    data,
    isLoading,
    mutate: revalidate,
  } = useSWR<ApiResponse<LinkedTaskInfo[]>>(url, fetcher);
  return { links: data?.data ?? [], isLoading, mutate: revalidate };
};

/** Linked documents of a task (task side). */
export const useTaskDocuments = (
  slug?: string,
  taskNumber?: number | string
) => {
  const url =
    slug && taskNumber
      ? `/api/teams/${slug}/tasks/${taskNumber}/documentation`
      : null;
  const {
    data,
    isLoading,
    mutate: revalidate,
  } = useSWR<ApiResponse<LinkedDocumentInfo[]>>(url, fetcher);
  return { links: data?.data ?? [], isLoading, mutate: revalidate };
};

export const useShareLinks = (
  slug?: string,
  docId?: string,
  enabled = true
) => {
  const url =
    slug && docId && enabled ? `${base(slug)}/${docId}/share-links` : null;
  const { data, mutate: revalidate } = useSWR<ApiResponse<ShareLinkInfo[]>>(
    url,
    fetcher
  );
  return { links: data?.data ?? [], mutate: revalidate };
};

export const useRecipients = (
  slug?: string,
  docId?: string,
  shareLinkId?: string
) => {
  const url =
    slug && docId && shareLinkId
      ? `${base(slug)}/${docId}/recipients?shareLinkId=${shareLinkId}`
      : null;
  const { data, mutate: revalidate } = useSWR<ApiResponse<RecipientInfo[]>>(
    url,
    fetcher
  );
  return { recipients: data?.data ?? [], mutate: revalidate };
};

export const useAcknowledgements = (
  slug?: string,
  docId?: string,
  enabled = true,
  params: Record<string, string> = {}
) => {
  const qs = new URLSearchParams(params).toString();
  const url =
    slug && docId && enabled
      ? `${base(slug)}/${docId}/acknowledgements?${qs}`
      : null;
  const { data, mutate: revalidate } = useSWR<
    ApiResponse<AcknowledgementSummary>
  >(url, fetcher);
  return { summary: data?.data, mutate: revalidate };
};

export const usePendingAcknowledgements = (slug?: string) => {
  const { data } = useSWR<
    ApiResponse<{ pending: { id: string; title: string; version: number }[] }>
  >(slug ? `${base(slug)}/pending-acknowledgements` : null, fetcher);
  return { pending: data?.data?.pending ?? [] };
};

/** Revalidate everything that shows document data for a team. */
export const mutateDocumentation = (slug: string, docId?: string) =>
  mutate(
    (key) =>
      typeof key === 'string' &&
      (key.startsWith(base(slug)) ||
        (key.startsWith(`/api/teams/${slug}/tasks/`) &&
          key.endsWith('/documentation'))),
    undefined,
    { revalidate: true }
  ).then(() => docId);

/** POST/PUT/DELETE helper that unwraps the API envelope or throws. */
export const docRequest = async <T = unknown>(
  slug: string,
  path: string,
  method: 'POST' | 'PUT' | 'DELETE' | 'GET',
  body?: unknown
): Promise<T> => {
  const response = await fetch(`${base(slug)}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      json?.error?.message ?? 'Request failed'
    ) as Error & { code?: string };
    error.code = json?.error?.code;
    throw error;
  }
  return json.data as T;
};

/** Published policies per control id for a framework (SoA export, control detail). */
export const usePolicyReferences = (
  slug?: string,
  framework?: string,
  enabled = true
) => {
  const { data } = useSWR<ApiResponse<Record<string, string[]>>>(
    slug && framework && enabled
      ? `${base(slug)}/policies-by-control?framework=${encodeURIComponent(framework)}`
      : null,
    fetcher
  );
  return data?.data ?? {};
};

export const usePoliciesForControl = (
  slug?: string,
  framework?: string,
  controlId?: string
) => {
  const { data } = useSWR<
    ApiResponse<{ id: string; title: string; version: number; type: string }[]>
  >(
    slug && framework && controlId
      ? `${base(slug)}/policies-by-control?framework=${encodeURIComponent(framework)}&controlId=${encodeURIComponent(controlId)}`
      : null,
    fetcher
  );
  return data?.data ?? [];
};

export const useDocumentationDashboard = (slug?: string) => {
  const { data } = useSWR<
    ApiResponse<{
      total: number;
      published: number;
      inReview: number;
      overdueReviews: number;
      dueSoonReviews: number;
      coverage: {
        acknowledged: number;
        expected: number;
        percent: number;
      } | null;
    }>
  >(slug ? `${base(slug)}/dashboard` : null, fetcher);
  return data?.data;
};
