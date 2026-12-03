/** @jest-environment node */

import { Readable } from 'stream';
import fs from 'fs/promises';
import type { NextApiRequest } from 'next';
import handler from '../../../../../pages/api/teams/[slug]/tasks/[taskNumber]/attachments';
import { createMockRes, mockTeamMember } from '../../../../helpers/mockReqRes';
import { saveFileAsAttachment } from 'models/attachment';

jest.mock('models/team', () => ({
  throwIfNoTeamAccess: jest.fn(async () => mockTeamMember),
}));
jest.mock('models/user', () => ({ throwIfNotAllowed: jest.fn() }));
jest.mock('lib/prisma', () => ({
  prisma: { task: { findUnique: jest.fn(async () => null) } },
}));
jest.mock('lib/notifications/notification-service', () => ({
  notificationService: { sendBulk: jest.fn() },
}));
jest.mock('lib/notifications/recipients', () => ({
  getTeamRecipientsBySlug: jest.fn(),
}));
jest.mock('models/attachment', () => ({
  ...jest.requireActual('models/attachment'),
  saveFileAsAttachment: jest.fn(async () => '/attachments/test-file'),
}));

const uploadRequest = (content: Buffer) => {
  const boundary = 'attachment-test-boundary';
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="taskId"\r\n\r\n7\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="test.txt"\r\nContent-Type: text/plain\r\n\r\n`
    ),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return Object.assign(Readable.from([body]), {
    method: 'POST',
    query: { slug: 'test-team', taskNumber: '1' },
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`,
      'content-length': String(body.length),
    },
  }) as unknown as NextApiRequest;
};

describe('task attachment upload validation', () => {
  beforeEach(() => jest.clearAllMocks());

  afterEach(async () => {
    for (const [, file] of (saveFileAsAttachment as jest.Mock).mock.calls) {
      await fs.unlink(file.filepath);
    }
  });

  it('reports a zero-byte text file as empty, not oversized', async () => {
    const res = createMockRes();
    await handler(uploadRequest(Buffer.alloc(0)), res);

    expect(res._getStatusCode()).toBe(400);
    expect(res._getBody()).toEqual({ error: { key: 'fileEmpty' } });
    expect(saveFileAsAttachment).not.toHaveBeenCalled();
  });

  it('reports a file larger than 10 MiB as oversized', async () => {
    const res = createMockRes();
    await handler(uploadRequest(Buffer.alloc(10 * 1024 * 1024 + 1)), res);

    expect(res._getStatusCode()).toBe(413);
    expect(res._getBody()).toEqual({ error: { key: 'fileTooLarge' } });
    expect(saveFileAsAttachment).not.toHaveBeenCalled();
  });

  it('accepts a file exactly at the 10 MiB limit', async () => {
    const res = createMockRes();
    await handler(uploadRequest(Buffer.alloc(10 * 1024 * 1024)), res);

    expect(res._getStatusCode()).toBe(200);
    expect(res._getBody()).toEqual({ url: '/attachments/test-file' });
    expect(saveFileAsAttachment).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ size: 10 * 1024 * 1024 })
    );
  });

  it('accepts a nonempty text file and preserves its contents', async () => {
    const res = createMockRes();
    await handler(uploadRequest(Buffer.from('Evidence')), res);

    expect(res._getStatusCode()).toBe(200);
    expect(res._getBody()).toEqual({ url: '/attachments/test-file' });
    expect(saveFileAsAttachment).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ originalFilename: 'test.txt', size: 8 })
    );
    const file = (saveFileAsAttachment as jest.Mock).mock.calls[0][1];
    expect(await fs.readFile(file.filepath, 'utf8')).toBe('Evidence');
  });

  it('does not label malformed multipart requests as oversized', async () => {
    const req = uploadRequest(Buffer.from('Evidence'));
    req.headers['content-type'] = 'multipart/form-data';
    const res = createMockRes();
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(res._getBody()).toEqual({ error: { key: 'requestFailed' } });
    expect(saveFileAsAttachment).not.toHaveBeenCalled();
  });
});
