/** @jest-environment node */
import {
  CERTIFICATE_MAX_BYTES,
  sanitizeCertificateName,
  validateCertificate,
} from '@/lib/compliance-portal/certificate';
import { applyAssurance } from '@/lib/compliance-portal/assurance';
import { assertPortalView } from '@/lib/compliance-portal/dto';

const pdf = (extra = 10) =>
  Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(extra)]);

describe('validateCertificate', () => {
  it('accepts a PDF and returns size and sha256', () => {
    const meta = validateCertificate({
      filename: 'ISO 27001.pdf',
      mimetype: 'application/pdf',
      data: pdf(),
    });
    expect(meta.filename).toBe('ISO 27001.pdf');
    expect(meta.size).toBeGreaterThan(0);
    expect(meta.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects wrong extension, declared type, signature, empty and oversize files', () => {
    const reject = (file: Parameters<typeof validateCertificate>[0]) =>
      expect(() => validateCertificate(file)).toThrow();
    reject({ filename: 'a.png', data: pdf() });
    reject({ filename: 'a.pdf', mimetype: 'image/png', data: pdf() });
    reject({ filename: 'a.pdf', data: Buffer.from('<html>not a pdf</html>') });
    reject({ filename: 'a.pdf', data: Buffer.alloc(0) });
    reject({ filename: 'a.pdf', data: pdf(CERTIFICATE_MAX_BYTES) });
  });

  it('uses 415 for the wrong type and 413 for too large', () => {
    expect(() =>
      validateCertificate({ filename: 'a.exe', data: pdf() })
    ).toThrow(expect.objectContaining({ status: 415 }));
    expect(() =>
      validateCertificate({
        filename: 'a.pdf',
        data: pdf(CERTIFICATE_MAX_BYTES),
      })
    ).toThrow(expect.objectContaining({ status: 413 }));
  });
});

describe('sanitizeCertificateName', () => {
  it('drops paths and control characters and keeps a .pdf name', () => {
    expect(sanitizeCertificateName('../../etc/passwd')).toBe('passwd.pdf');
    expect(sanitizeCertificateName('C:\\x\\cert.PDF')).toBe('cert.PDF');
    expect(sanitizeCertificateName('a"b\u0000c.pdf')).toBe('abc.pdf');
    expect(sanitizeCertificateName('')).toBe('certificate.pdf');
    expect(sanitizeCertificateName('x'.repeat(400) + '.pdf').length).toBe(200);
  });
});

describe('certificate in the public assurance', () => {
  const fw = [
    {
      frameworkKey: 'iso-2022',
      frameworkName: 'ISO',
      totals: { ok: 0, notOk: 0, notApplicable: 0 },
      controls: [],
    },
  ];
  const row = (over = {}) => ({
    frameworkKey: 'iso-2022',
    status: 'CERTIFIED' as const,
    body: null,
    scope: null,
    validUntil: null,
    certificate: { filename: 'c.pdf', size: 2048 },
    ...over,
  });
  const cert = (rows: ReturnType<typeof row>[]) =>
    applyAssurance(fw, rows as never)[0].assurance?.certificate;

  it('is offered only while Certified or Audited and not expired', () => {
    expect(cert([row()])).toEqual({ filename: 'c.pdf', size: 2048 });
    expect(cert([row({ status: 'AUDITED' })])).toEqual({
      filename: 'c.pdf',
      size: 2048,
    });
    expect(cert([row({ status: 'IN_PROGRESS' })])).toBeUndefined();
    expect(cert([row({ status: 'SELF_ASSESSED' })])).toBeUndefined();
    expect(cert([row({ validUntil: new Date('2000-01-01') })])).toBeUndefined();
    expect(cert([row({ certificate: null })])).toBeUndefined();
  });

  it('carries only filename and size, never the file or its hash', () => {
    const [f] = applyAssurance(fw, [
      {
        ...row(),
        certificate: { filename: 'c.pdf', size: 1, data: 'x', sha256: 'y' },
      },
    ] as never);
    expect(Object.keys(f.assurance!.certificate!).sort()).toEqual([
      'filename',
      'size',
    ]);
    expect(() =>
      assertPortalView({
        team: { name: 'T' },
        generatedAt: 'now',
        controlStatus: [
          {
            ...fw[0],
            assurance: {
              status: 'CERTIFIED',
              expired: false,
              certificate: { filename: 'c.pdf', size: 1, sha256: 'y' },
            },
          },
        ],
      })
    ).toThrow();
  });
});
