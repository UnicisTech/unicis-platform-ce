import { errors as formidableErrors, type Files } from 'formidable';
import {
  checkExtensionAndMIMEType,
  readFile,
  saveFileAsAttachment,
} from 'models/attachment';
import type { NextApiRequest, NextApiResponse } from 'next';
import { throwIfNoTeamAccess } from 'models/team';
import { throwIfNotAllowed } from 'models/user';
import { notificationService } from '@/lib/notifications/notification-service';
import { NotificationType } from '@/generated/enums';
import { prisma } from '@/lib/prisma';
import { logError } from '@/lib/logger';

// Formidable 3 exports this code, but @types/formidable omits it.
const uploadErrors = formidableErrors as typeof formidableErrors & {
  biggerThanTotalMaxFileSize: number;
};

export const config = {
  api: {
    bodyParser: false,
  },
};

type TaskScope = { teamId: string; taskNumber: number };

const attachmentNotFound = (res: NextApiResponse) =>
  res.status(404).json({
    data: null,
    error: { message: 'Attachment not found.' },
  });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { method } = req;

  if (method !== 'GET' && method !== 'POST' && method !== 'DELETE') {
    res.setHeader('Allow', ['GET', 'DELETE', 'POST']);
    return res.status(405).json({
      data: null,
      error: { message: `Method ${method} Not Allowed` },
    });
  }

  const teamMember = await throwIfNoTeamAccess(req, res);
  throwIfNotAllowed(teamMember, 'task', method === 'GET' ? 'read' : 'update');

  const { taskNumber: routeTaskNumber, id } = req.query;
  const taskNumber = Number(routeTaskNumber);
  if (
    typeof routeTaskNumber !== 'string' ||
    !/^\d+$/.test(routeTaskNumber) ||
    taskNumber > 2_147_483_647
  ) {
    return res.status(400).json({ error: { message: 'Invalid task number' } });
  }

  const taskScope = { teamId: teamMember.teamId, taskNumber };
  if (method === 'POST') {
    return handlePOST(req, res, taskScope, teamMember.user.name);
  }

  if (typeof id !== 'string' || !id) {
    return res
      .status(400)
      .json({ error: { message: 'Invalid attachment ID' } });
  }

  const where = { id, task: taskScope };
  try {
    if (method === 'DELETE') {
      const { count } = await prisma.attachment.deleteMany({ where });
      if (count === 0) return attachmentNotFound(res);
      return res.status(200).json({ data: {}, error: null });
    }

    const attachment = await prisma.attachment.findUnique({
      where,
      select: { filename: true, fileData: true },
    });
    if (!attachment) return attachmentNotFound(res);

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`
    );
    return res.status(200).send(Buffer.from(attachment.fileData));
  } catch (error) {
    logError('Unexpected error', error);
    return res.status(500).send({
      data: null,
      error: { message: 'Internal server error.' },
    });
  }
}

const handlePOST = async (
  req: NextApiRequest,
  res: NextApiResponse,
  taskScope: TaskScope,
  uploaderName: string | null | undefined
) => {
  const task = await prisma.task.findFirst({
    where: taskScope,
    select: { id: true, title: true },
  });
  if (!task) {
    return res.status(404).json({ error: { message: 'Task not found' } });
  }

  let files: Files;
  try {
    ({ files } = await readFile(req));
  } catch (error) {
    const code = (error as { code?: number })?.code;
    if (
      code === uploadErrors.noEmptyFiles ||
      code === uploadErrors.smallerThanMinFileSize
    ) {
      return res.status(400).json({ error: { key: 'fileEmpty' } });
    }
    if (
      code === uploadErrors.biggerThanMaxFileSize ||
      code === uploadErrors.biggerThanTotalMaxFileSize
    ) {
      return res.status(413).json({ error: { key: 'fileTooLarge' } });
    }
    return res.status(400).json({ error: { key: 'requestFailed' } });
  }

  const file = Object.values(files)[0]?.[0];
  if (!file) {
    return res.status(400).json({ error: { key: 'requestFailed' } });
  }
  if (!checkExtensionAndMIMEType(file)) {
    return res.status(200).json({ error: { key: 'unsupportedFileType' } });
  }

  let url: string | null;
  try {
    url = await saveFileAsAttachment({ ...taskScope, id: task.id }, file);
  } catch (error) {
    logError('Failed to save file as attachment:', error);
    if (error instanceof Error && error.message === 'fileContentMismatch') {
      return res.status(500).json({ error: { key: 'fileContentMismatch' } });
    }
    return res
      .status(500)
      .json({ error: { message: 'Failed to save file as attachment.' } });
  }
  if (!url) {
    return res.status(404).json({ error: { message: 'Task not found' } });
  }

  try {
    const { taskNumber, teamId } = taskScope;
    const team = await prisma.team.findUnique({
      where: { id: teamId },
      select: {
        slug: true,
        members: { select: { user: { select: { id: true, email: true } } } },
      },
    });
    if (!team) return res.status(200).json({ url });
    const filename = file.originalFilename ?? file.newFilename;

    await notificationService.sendBulk(
      team.members.map(({ user }) => ({
        type: NotificationType.FILE_UPLOADED,
        title: `File uploaded: "${task.title}"`,
        body: `${uploaderName ?? 'Someone'} uploaded ${filename}.`,
        link: `/teams/${team.slug}/tasks/${taskNumber}`,
        recipientId: user.id,
        recipientEmail: user.email,
        teamId,
        metadata: {
          source: {
            taskId: task.id,
            taskNumber,
            event: 'file.uploaded',
            filename,
          },
        },
      }))
    );
  } catch (error) {
    logError('Failed to send file upload notification:', error);
  }

  return res.status(200).json({ url });
};
