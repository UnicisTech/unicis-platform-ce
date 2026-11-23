import axios, { AxiosInstance, AxiosError } from 'axios';
export type {
  IncidentReport,
  IncidentReportChanges,
} from '../incident-schema.js';

export interface ApiResponse<T> {
  data: T;
  error: null | {
    message: string;
    code?: string;
    requiredTier?: string;
  };
}

/** Preserve actionable licensing failures without returning Axios/config data. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly requiredTier?: string
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export interface Task {
  [key: string]: unknown;
  id: number;
  taskNumber: number;
  teamId: string;
  authorId: string;
  title: string;
  status: string;
  priority: 'low' | 'medium' | 'high';
  kanbanOrder: number;
  duedate: string | null;
  description: string;
  properties: Record<string, unknown>;
  recurrenceScheduleId: string | null;
  recurrenceOccurrenceDate: string | null;
  attachments?: Attachment[];
}

export interface Comment {
  [key: string]: unknown;
  id: number;
  text: string;
  createdAt: string;
  updatedAt: string;
  taskId: number;
  createdById: string;
  createdBy: { id: string; name: string | null };
  reactions?: Array<{
    id: number;
    emoji: string;
    commentId: number;
    userId: string;
    createdAt: string;
    user: { id: string; name: string | null };
  }>;
}

export interface CommentsPage {
  items: Comment[];
  totalCount: number;
  pageInfo: {
    hasMore: boolean;
    nextCursor: number | null;
  };
}

export interface Attachment {
  [key: string]: unknown;
  id: string;
  taskId: number;
  filename: string;
  mimeType?: string;
  size?: number;
  url: string;
  createdAt?: string;
}

export interface RpaProcedure {
  [key: string]: unknown;
}

export interface TiaProcedure {
  [key: string]: unknown;
}

export interface PiaProcedure {
  [key: string]: unknown;
}

export interface RmRisk {
  [key: string]: unknown;
  Risk?: string;
  AssetOwner?: string;
  Impact?: string;
  RawProbability?: number;
  RawImpact?: number;
  RiskTreatment?: string;
  TreatmentCost?: string;
  TreatmentStatus?: number;
  TreatedProbability?: number;
  TreatedImpact?: number;
}

export interface CreateTaskInput {
  title: string;
  status?: string;
  priority?: 'low' | 'medium' | 'high';
  description?: string;
  duedate?: string;
}

export interface UpdateTaskInput {
  title?: string;
  status?: string;
  priority?: 'low' | 'medium' | 'high';
  description?: string;
  duedate?: string;
}

export interface CscStatus {
  [key: string]: unknown;
  controlId: string;
  status: string;
  note?: string;
}

export interface ApiKey {
  [key: string]: unknown;
  id: string;
  name: string;
  createdAt: string;
}

let client: AxiosInstance | null = null;

export function getClient(): AxiosInstance {
  if (!client) {
    const baseURL = process.env.API_BASE_URL;
    const token = process.env.API_BEARER_TOKEN;

    if (!baseURL)
      throw new Error('API_BASE_URL environment variable is required');
    if (!token)
      throw new Error('API_BEARER_TOKEN environment variable is required');

    client = axios.create({
      baseURL,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        // Identifies MCP calls in the platform audit log (actor and client)
        'X-Unicis-Client': 'unicis-mcp',
      },
      timeout: 15000,
      maxRedirects: 0,
    });
  }
  return client;
}

export async function apiGet<T>(path: string): Promise<T> {
  try {
    const res = await getClient().get<ApiResponse<T>>(path);
    if (res.data.error) throw new Error(res.data.error.message);
    return res.data.data;
  } catch (err) {
    throw formatError(err);
  }
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  try {
    const res = await getClient().post<ApiResponse<T>>(path, body);
    if (res.data.error) throw new Error(res.data.error.message);
    return res.data.data;
  } catch (err) {
    throw formatError(err);
  }
}

export async function apiPut<T>(path: string, body: unknown): Promise<T> {
  try {
    const res = await getClient().put<ApiResponse<T>>(path, body);
    if (res.data.error) throw new Error(res.data.error.message);
    return res.data.data;
  } catch (err) {
    throw formatError(err);
  }
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  try {
    const res = await getClient().patch<ApiResponse<T>>(path, body);
    if (res.data.error) throw new Error(res.data.error.message);
    return res.data.data;
  } catch (err) {
    throw formatError(err);
  }
}

export async function apiPostMultipart<T>(
  path: string,
  formData: FormData
): Promise<T> {
  try {
    const res = await getClient().post<ApiResponse<T>>(path, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    if (res.data.error) throw new Error(res.data.error.message);
    return res.data.data;
  } catch (err) {
    throw formatError(err);
  }
}

export async function apiDelete<T>(path: string): Promise<T> {
  try {
    const res = await getClient().delete<ApiResponse<T>>(path);
    if (res.data.error) throw new Error(res.data.error.message);
    return res.data.data;
  } catch (err) {
    throw formatError(err);
  }
}

export async function apiDeleteWithBody<T>(
  path: string,
  body: unknown
): Promise<T> {
  try {
    const res = await getClient().delete<ApiResponse<T>>(path, { data: body });
    if (res.data.error) throw new Error(res.data.error.message);
    return res.data.data;
  } catch (err) {
    throw formatError(err);
  }
}

/** Raw text download (CSV / exports) with the same auth and error mapping. */
export async function apiGetText(path: string): Promise<string> {
  try {
    const res = await getClient().get<string>(path, {
      responseType: 'text',
      transformResponse: (d) => d,
    });
    return res.data;
  } catch (err) {
    throw formatError(err);
  }
}

function formatError(err: unknown): Error {
  if (err instanceof AxiosError) {
    const status = err.response?.status;
    const details = (err.response?.data as ApiResponse<unknown>)?.error;
    const requiredTier = ['PREMIUM', 'ULTIMATE'].includes(
      details?.requiredTier ?? ''
    )
      ? details!.requiredTier
      : undefined;
    if (status === 403 && details?.code === 'LICENSE_REQUIRED')
      return new ApiRequestError(
        `LICENSE_REQUIRED: A valid ${requiredTier ?? 'paid'} team license is required for this action. Activate or renew it in the platform, then retry.`,
        status,
        details.code,
        requiredTier
      );
    if (status === 401)
      return new ApiRequestError(
        'Unauthorized: Check your API_BEARER_TOKEN',
        status
      );
    if (status === 403)
      return new ApiRequestError(
        'Forbidden: Insufficient permissions for this action',
        status
      );
    if (status === 404)
      return new ApiRequestError(
        'Not found: The requested resource does not exist',
        status
      );
    // Network/5xx failures must not include request headers, URLs or upstream
    // exception strings. Do not automatically retry non-idempotent mutations.
    if (!status || status >= 500 || (status >= 300 && status < 400))
      return new ApiRequestError(
        'Platform API unavailable. Retry later.',
        status
      );
    const message =
      typeof details?.message === 'string'
        ? details.message
        : 'Request rejected';
    return new ApiRequestError(`API error ${status}: ${message}`, status);
  }
  if (err instanceof Error) return err;
  return new Error(String(err));
}

export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

export function formatDate(dateStr: string | null): string {
  if (!dateStr) return 'No due date';
  return new Date(dateStr).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
