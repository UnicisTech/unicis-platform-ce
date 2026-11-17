import type { NextApiRequest, NextApiResponse } from 'next';

interface FleetServerRequest {
  body?: NextApiRequest['body'];
  endpoint: string;
  method: string;
  query?: NextApiRequest['query'];
  token: string;
  version: 'v1';
}

const getFleetApiBase = () => {
  const fleetApiUrl = process.env.FLEET_API_URL?.trim();

  if (!fleetApiUrl) {
    throw Object.assign(new Error('FLEET_NOT_CONFIGURED'), { status: 503 });
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(fleetApiUrl);
  } catch {
    throw Object.assign(new Error('Invalid Fleet API configuration'), {
      status: 503,
    });
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw Object.assign(new Error('Invalid Fleet API protocol'), {
      status: 503,
    });
  }

  return fleetApiUrl.replace(/\/+$/, '');
};

const appendQuery = (url: URL, query: NextApiRequest['query'] | undefined) => {
  if (!query) return;

  Object.entries(query).forEach(([key, value]) => {
    if (key === 'path' || value === undefined) return;

    const values = Array.isArray(value) ? value : [value];
    values.forEach((entry) => url.searchParams.append(key, entry));
  });
};

const serializeBody = (method: string, body: NextApiRequest['body']) => {
  if (method === 'GET' || method === 'HEAD' || body === undefined) {
    return undefined;
  }

  if (typeof body === 'string' || Buffer.isBuffer(body)) return body;

  return JSON.stringify(body);
};

export const requestFleetServer = async ({
  body,
  endpoint,
  method,
  query,
  token,
  version,
}: FleetServerRequest) => {
  const url = new URL(`${getFleetApiBase()}/api/${version}${endpoint}`);
  appendQuery(url, query);

  return fetch(url.toString(), {
    method,
    redirect: 'manual',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Unicis-Fleet-API-Authorization': `UnicisBearer ${token}`,
    },
    body: serializeBody(method, body),
  });
};

const forwardedResponseHeaders = ['content-disposition', 'content-type'];

export const sendFleetResponse = async (
  upstream: Response,
  res: NextApiResponse
) => {
  res.status(upstream.status);
  res.setHeader('Cache-Control', 'no-store');

  forwardedResponseHeaders.forEach((header) => {
    const value = upstream.headers.get(header);
    if (value) res.setHeader(header, value);
  });

  if (!upstream.body || upstream.status === 204 || upstream.status === 304) {
    res.end();
    return;
  }

  const reader = upstream.body.getReader();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(Buffer.from(value));
  }

  res.end();
};
