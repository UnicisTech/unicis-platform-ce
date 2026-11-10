import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createServer,
  request,
  globalAgent,
  type RequestOptions,
} from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { before, after, it } from 'node:test';
import {
  createLicensePost,
  LicenseTransportError,
} from '@/lib/licensing/transport';

const cert = readFileSync('__tests__/fixtures/licensing/tls-cert.pem');
const key = readFileSync('__tests__/fixtures/licensing/tls-key.pem');
let handle: (req: IncomingMessage, res: ServerResponse) => void;
const server = createServer({ cert, key }, (req, res) => handle(req, res));
let origin: string;
before(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  origin = `https://127.0.0.1:${address.port}`;
});
after(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
const trusted = (timeout = 1000) =>
  createLicensePost(origin, timeout, (options, callback) => {
    assert.equal(options.rejectUnauthorized, true);
    assert.equal(options.agent, false);
    return request({ ...options, ca: cert }, callback);
  });

it('sends the credential only in the JSON body over verified HTTPS', async () => {
  let path = '';
  let body = '';
  handle = (req, res) => {
    path = req.url ?? '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      res.end('{"token":"signed-placeholder"}');
    });
  };
  const data = JSON.stringify({ licenseKey: 'test-key-not-a-real-key' });
  assert.equal(await trusted()(data), 'signed-placeholder');
  assert.equal(path, '/v1/unicis/licenses/verify');
  assert.equal(body, data);
});
it('rejects an untrusted certificate even with Fleet-style global TLS overrides', async () => {
  const previous = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  const options = globalAgent.options as RequestOptions;
  const previousAgent = options.rejectUnauthorized;
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  options.rejectUnauthorized = false;
  let contacted = false;
  handle = (_req, res) => {
    contacted = true;
    res.end('{}');
  };
  try {
    await assert.rejects(
      createLicensePost(origin, 1000)('{}'),
      LicenseTransportError
    );
    assert.equal(contacted, false);
  } finally {
    if (previous === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    else process.env.NODE_TLS_REJECT_UNAUTHORIZED = previous;
    options.rejectUnauthorized = previousAgent;
  }
});
it('bounds response size and refuses redirects, ambiguous JSON, and compressed responses', async () => {
  for (const kind of ['redirect', 'size', 'duplicate', 'gzip', 'html']) {
    handle = (_req, res) => {
      res.setHeader(
        'Content-Type',
        kind === 'html' ? 'text/html' : 'application/json'
      );
      if (kind === 'redirect') {
        res.statusCode = 302;
        res.setHeader('Location', origin + '/must-not-follow');
        res.end();
      } else if (kind === 'size') res.end('x'.repeat(32769));
      else if (kind === 'duplicate') res.end('{"token":"a","token":"b"}');
      else {
        if (kind === 'gzip') res.setHeader('Content-Encoding', 'gzip');
        res.end('{}');
      }
    };
    await assert.rejects(
      trusted()('{}'),
      (error: unknown) =>
        error instanceof LicenseTransportError && !error.retryable
    );
  }
});
it('distinguishes retryable HTTP failures and enforces a total request deadline', async () => {
  for (const [status, retryable] of [
    [429, true],
    [503, true],
    [400, false],
    [404, false],
  ] as const) {
    handle = (_req, res) => {
      res.statusCode = status;
      res.end();
    };
    await assert.rejects(
      trusted()('{}'),
      (error: unknown) =>
        error instanceof LicenseTransportError && error.retryable === retryable
    );
  }
  handle = (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.write('{');
  };
  await assert.rejects(trusted(100)('{}'), LicenseTransportError);
});
