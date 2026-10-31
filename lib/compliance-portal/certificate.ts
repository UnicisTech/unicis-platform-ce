import { ApiError } from '@/lib/errors';
import { createHash } from 'crypto';

export const CERTIFICATE_MAX_BYTES = 10 * 1024 * 1024;
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46]; // %PDF

const MESSAGES = {
  FILE_REQUIRED: 'Choose a PDF file to upload',
  EMPTY: 'The file is empty',
  TOO_LARGE: 'The certificate must be 10 MB or smaller',
  NOT_PDF: 'Only PDF files are accepted',
} as const;

export class CertificateError extends ApiError {
  constructor(
    public code: keyof typeof MESSAGES,
    status: number
  ) {
    super(status, MESSAGES[code]);
  }
}

/** Keeps the name readable, drops any path and control characters. */
export const sanitizeCertificateName = (name: string | null | undefined) => {
  const base = (name ?? '').split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, '').trim();
  const withExt = /\.pdf$/i.test(cleaned)
    ? cleaned
    : `${cleaned || 'certificate'}.pdf`;
  return withExt.length > 200 ? `${withExt.slice(0, 196)}.pdf` : withExt;
};

/** PDF only: extension, declared type (when sent), size and the %PDF signature. */
export const validateCertificate = (file: {
  filename: string | null | undefined;
  mimetype?: string | null;
  data: Buffer;
}) => {
  if (!file.data || file.data.length === 0)
    throw new CertificateError('EMPTY', 400);
  if (file.data.length > CERTIFICATE_MAX_BYTES) {
    throw new CertificateError('TOO_LARGE', 413);
  }
  const extensionOk = /\.pdf$/i.test(file.filename ?? '');
  const typeOk = !file.mimetype || file.mimetype === 'application/pdf';
  const signatureOk = PDF_MAGIC.every((byte, i) => file.data[i] === byte);
  if (!extensionOk || !typeOk || !signatureOk) {
    throw new CertificateError('NOT_PDF', 415);
  }
  return {
    filename: sanitizeCertificateName(file.filename),
    size: file.data.length,
    sha256: createHash('sha256').update(file.data).digest('hex'),
  };
};
