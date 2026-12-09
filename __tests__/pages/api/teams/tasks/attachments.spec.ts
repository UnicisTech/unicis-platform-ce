/** @jest-environment node */

import { Readable } from 'stream';
import fs from 'fs/promises';
import type { NextApiRequest } from 'next';
import handler from '../../../../../pages/api/teams/[slug]/tasks/[taskNumber]/attachments';
import {
  createMockReq,
  createMockRes,
  mockTeamMember,
} from '../../../../helpers/mockReqRes';
import { prisma } from 'lib/prisma';
import { notificationService } from 'lib/notifications/notification-service';
import { saveFileAsAttachment } from 'models/attachment';

jest.mock('models/team', () => ({
  throwIfNoTeamAccess: jest.fn(async () => mockTeamMember),
}));
jest.mock('models/user', () => ({ throwIfNotAllowed: jest.fn() }));
jest.mock('lib/prisma', () => ({
  prisma: {
    task: { findFirst: jest.fn() },
    attachment: { findUnique: jest.fn(), deleteMany: jest.fn() },
    team: { findUnique: jest.fn() },
  },
}));
jest.mock('lib/notifications/notification-service', () => ({
  notificationService: { sendBulk: jest.fn() },
}));
jest.mock('models/attachment', () => ({
  ...jest.requireActual('models/attachment'),
  saveFileAsAttachment: jest.fn(async () => '/attachments/test-file'),
}));

const taskScope = { teamId: mockTeamMember.teamId, taskNumber: 1 };
const task = { id: 21, title: 'Test task' };
const attachmentTask = { ...taskScope, id: task.id };
const findTask = prisma.task.findFirst as jest.Mock;
const findAttachment = prisma.attachment.findUnique as jest.Mock;
const deleteAttachments = prisma.attachment.deleteMany as jest.Mock;
const findTeam = prisma.team.findUnique as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  findTask.mockResolvedValue(task);
  findTeam.mockResolvedValue({
    slug: mockTeamMember.team.slug,
    members: [{ user: mockTeamMember.user }],
  });
});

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
      attachmentTask,
      expect.objectContaining({ size: 10 * 1024 * 1024 })
    );
  });

  it('accepts a nonempty text file and preserves its contents', async () => {
    const res = createMockRes();
    await handler(uploadRequest(Buffer.from('Evidence')), res);

    expect(res._getStatusCode()).toBe(200);
    expect(res._getBody()).toEqual({ url: '/attachments/test-file' });
    expect(saveFileAsAttachment).toHaveBeenCalledWith(
      attachmentTask,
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

  it('uses the task in the authorized team for both storage and notifications', async () => {
    const res = createMockRes();
    await handler(uploadRequest(Buffer.from('Evidence')), res);

    expect(res._getStatusCode()).toBe(200);
    expect(findTask).toHaveBeenCalledWith(
      expect.objectContaining({ where: taskScope })
    );
    expect(saveFileAsAttachment).toHaveBeenCalledWith(
      attachmentTask,
      expect.anything()
    );
    expect(findTeam).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: taskScope.teamId } })
    );
    expect(notificationService.sendBulk).toHaveBeenCalledWith([
      expect.objectContaining({
        teamId: taskScope.teamId,
        link: '/teams/test-team/tasks/1',
        metadata: {
          source: expect.objectContaining({
            taskId: task.id,
            taskNumber: taskScope.taskNumber,
          }),
        },
      }),
    ]);
  });

  it('returns 404 when there is no task in the authorized scope', async () => {
    findTask.mockResolvedValueOnce(null);
    const res = createMockRes();
    await handler(uploadRequest(Buffer.from('Evidence')), res);

    expect(res._getStatusCode()).toBe(404);
    expect(saveFileAsAttachment).not.toHaveBeenCalled();
    expect(notificationService.sendBulk).not.toHaveBeenCalled();
  });

  it('returns 404 without notifying when the scoped task disappears before storage', async () => {
    jest.mocked(saveFileAsAttachment).mockResolvedValueOnce(null);
    const res = createMockRes();
    await handler(uploadRequest(Buffer.from('Evidence')), res);

    expect(res._getStatusCode()).toBe(404);
    expect(notificationService.sendBulk).not.toHaveBeenCalled();
  });
});

describe('task attachment access', () => {
  const id = 'test-attachment';
  const query = { slug: 'test-team', taskNumber: '1', id };
  const where = { id, task: taskScope };

  it('downloads only from the authorized task and returns the stored bytes', async () => {
    const fileData = Uint8Array.from([0, 255, 64]);
    findAttachment.mockResolvedValueOnce({ filename: 'test.txt', fileData });
    const res = createMockRes();
    await handler(createMockReq({ query }), res);

    expect(findAttachment).toHaveBeenCalledWith(
      expect.objectContaining({ where })
    );
    expect(res._getStatusCode()).toBe(200);
    expect(res._getHeaders()['Content-Type']).toBe('application/octet-stream');
    expect(res._getBody()).toEqual(Buffer.from(fileData));
  });

  it('returns 404 when a download has no attachment in the authorized scope', async () => {
    findAttachment.mockResolvedValueOnce(null);
    const res = createMockRes();
    await handler(createMockReq({ query }), res);

    expect(res._getStatusCode()).toBe(404);
  });

  it('applies the authorized task scope to the delete operation', async () => {
    deleteAttachments.mockResolvedValueOnce({ count: 1 });
    const res = createMockRes();
    await handler(createMockReq({ method: 'DELETE', query }), res);

    expect(deleteAttachments).toHaveBeenCalledWith({ where });
    expect(res._getStatusCode()).toBe(200);
  });

  it('returns 404 when deletion finds no attachment in the authorized scope', async () => {
    deleteAttachments.mockResolvedValueOnce({ count: 0 });
    const res = createMockRes();
    await handler(createMockReq({ method: 'DELETE', query }), res);

    expect(res._getStatusCode()).toBe(404);
  });
});
