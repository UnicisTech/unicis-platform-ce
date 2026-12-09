import json from '@/components/defaultLanding/data/availableExtensions.json';
import { prisma } from '@/lib/prisma';
import formidable from 'formidable';
import fs from 'fs';
import { NextApiRequest } from 'next';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'crypto';
import { logError } from '@/lib/logger';

const availableExtensions = json['availableExtensions'] as any;

export const findAttachmentById = async (id: string) => {
  const attachment = await prisma.attachment.findUnique({
    where: { id },
  });
  return attachment;
};

export const readFile = (
  req: NextApiRequest
): Promise<{ fields: formidable.Fields; files: formidable.Files }> => {
  const options: formidable.Options = {};
  options.maxFileSize = 10 * 1024 * 1024;
  const form = formidable(options);
  return new Promise((resolve, reject) => {
    form.parse(req, (err, fields, files) => {
      if (err) reject(err);
      resolve({ fields, files });
    });
  });
};

const fileSignatures: Record<string, number[][]> = {
  png: [[0x89, 0x50, 0x4e, 0x47]],
  jpg: [[0xff, 0xd8, 0xff]],
  jpeg: [[0xff, 0xd8, 0xff]],
  pdf: [[0x25, 0x50, 0x44, 0x46]],
};

const matchesSignature = (buffer: Buffer, signature: number[]) =>
  signature.every((byte, index) => buffer[index] === byte);

export const isValidFileSignature = (fileData: Buffer, extension: string) => {
  const signatures = fileSignatures[extension];
  if (!signatures) return true;
  return signatures.some((signature) => matchesSignature(fileData, signature));
};

export const saveFileAsAttachment = async (
  task: { id: number; teamId: string; taskNumber: number },
  file: formidable.File
) => {
  const { filepath, originalFilename } = file;

  try {
    const filename = originalFilename ?? file.newFilename;
    const fileData = await fs.promises.readFile(filepath);
    const extension = getFileExtensionFromFileName(filename);
    if (extension && !isValidFileSignature(fileData, extension)) {
      throw new Error('fileContentMismatch');
    }

    const attachmentId = uuidv4();
    const url = `/attachments/${attachmentId}`;
    // Lock the scoped task while inserting, in case it changes during upload.
    const count = await prisma.$executeRaw`
      INSERT INTO "Attachment" ("id", "taskId", "filename", "fileData", "url")
      SELECT ${attachmentId}, "id", ${filename}, ${fileData}, ${url}
      FROM "Task"
      WHERE "id" = ${task.id} AND "teamId" = ${task.teamId}
        AND "taskNumber" = ${task.taskNumber}
      FOR SHARE
    `;
    return count === 1 ? url : null;
  } finally {
    await fs.promises.unlink(filepath).catch((error) => {
      logError('Failed to remove temporary upload:', error);
    });
  }
};

export const deleteAttachment = async (id: string) => {
  await prisma.attachment.delete({
    where: {
      id,
    },
  });
};

const getFileExtensionFromFileName = (fileName: string) => {
  const lastDotIndex = fileName.lastIndexOf('.');
  if (lastDotIndex !== -1 && lastDotIndex < fileName.length - 1) {
    return fileName.substr(lastDotIndex + 1).toLowerCase();
  }
  return null;
};

export const checkExtensionAndMIMEType = (file: formidable.File) => {
  if (file.originalFilename) {
    const extension = getFileExtensionFromFileName(file.originalFilename);
    if (extension) {
      const isAllowedExtension = availableExtensions[extension];
      if (!isAllowedExtension) return false;
      if (!file.mimetype) return true;
      const isAllowedType = isAllowedExtension === file.mimetype;
      if (isAllowedType) return true;
    }
  }
  return false;
};

/** Stores an uploaded file against a documentation revision (spec 4.1, 10.2). */
export const saveFileAsRevisionAttachment = async (
  revisionId: string,
  file: formidable.File
) => {
  const { filepath: tempPath, originalFilename: filename } = file;
  const fileData = await fs.promises.readFile(tempPath);
  const extension = filename ? getFileExtensionFromFileName(filename) : null;
  if (extension && !isValidFileSignature(fileData, extension)) {
    await fs.promises.unlink(tempPath);
    throw new Error('fileContentMismatch');
  }
  const id = uuidv4();
  const sha256 = createHash('sha256').update(fileData).digest('hex');
  const created = await prisma.attachment.create({
    data: {
      id,
      documentationRevisionId: revisionId,
      filename: filename as string,
      fileData,
      url: `/attachments/${id}`,
      sha256,
    },
    select: { id: true, filename: true, url: true, sha256: true },
  });
  await fs.promises.unlink(tempPath);
  return created;
};
