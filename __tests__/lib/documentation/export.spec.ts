/** @jest-environment node */
import JSZip from 'jszip';
import { exportFooter, exportRevision } from '@/lib/documentation/export';
import { getExportBranding } from '@/lib/documentation/branding';
import { buildPdf } from 'lib/documentation/export-pdf';

// @react-pdf/renderer is ESM-only and cannot load in Jest; its output was
// verified with a real render (see the Playwright export scenario).
jest.mock('lib/documentation/export-pdf', () => ({
  buildPdf: jest.fn(async (title: string, _c: string, footer: string) =>
    Buffer.from(`%PDF-1.4 ${title} ${footer}`)
  ),
}));

const content =
  '# Heading\n\nHello **bold** and *it* with `code` and [link](https://example.org).\n\n- a\n- b\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```\ncode\n```\n\n<script>alert(1)</script>\n';
const now = new Date('2026-10-28T10:00:00Z');
const base = {
  title: 'Security Policy',
  content,
  versionNumber: 4,
  language: 'en',
  slug: 'security-policy',
  now,
};

describe('export (spec 9)', () => {
  it('footer carries only the date and the version', () => {
    expect(exportFooter('en', 4, now)).toBe('28 October 2026 · Version 4');
    expect(exportFooter('de', 4, now)).toBe('28. Oktober 2026 · Version 4');
    expect(exportFooter('fr', 4, now)).toContain('Version 4');
  });

  it('markdown keeps the stored content', async () => {
    const f = await exportRevision({ ...base, format: 'md' });
    const text = f.buffer.toString('utf8');
    expect(text).toContain('Hello **bold**');
    expect(text).toContain('Version 4');
    expect(f.filename).toBe('security-policy-v4.md');
  });

  it('html is sanitized and carries the footer', async () => {
    const f = await exportRevision({ ...base, format: 'html' });
    const html = f.buffer.toString('utf8');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).not.toContain('<script');
    expect(html).toContain('Version 4');
    expect(html).toContain('lang="en"');
  });

  it('pdf is built with the footer and sent as application/pdf', async () => {
    const f = await exportRevision({ ...base, format: 'pdf' });
    expect(f.buffer.subarray(0, 4).toString()).toBe('%PDF');
    expect(f.buffer.toString()).toContain('Version 4');
    expect(f.contentType).toBe('application/pdf');
  });

  it('docx is a valid package with the footer text', async () => {
    const f = await exportRevision({ ...base, format: 'docx' });
    const zip = await JSZip.loadAsync(f.buffer);
    expect(Object.keys(zip.files)).toContain('word/document.xml');
    const footer = Object.keys(zip.files).find((n) =>
      n.startsWith('word/footer')
    );
    expect(footer).toBeDefined();
    expect(await zip.file(footer!)!.async('string')).toContain('Version 4');
    expect(await zip.file('word/document.xml')!.async('string')).toContain(
      'Security Policy'
    );
  });

  it('odt is a valid package: mimetype first, footer in styles', async () => {
    const f = await exportRevision({ ...base, format: 'odt' });
    const zip = await JSZip.loadAsync(f.buffer);
    expect(Object.keys(zip.files)[0]).toBe('mimetype');
    expect(await zip.file('mimetype')!.async('string')).toBe(
      'application/vnd.oasis.opendocument.text'
    );
    expect(await zip.file('styles.xml')!.async('string')).toContain(
      'Version 4'
    );
    expect(await zip.file('content.xml')!.async('string')).toContain(
      '<table:table'
    );
  });

  it('never adds a watermark', async () => {
    for (const format of ['md', 'html'] as const) {
      const text = (await exportRevision({ ...base, format })).buffer
        .toString('utf8')
        .toLowerCase();
      expect(text).not.toContain('watermark');
      expect(text).not.toContain('confidential');
    }
  });
});

describe('Unicis branding in the footer of every export', () => {
  const PLATFORM = 'https://www.unicis.tech/platform/';

  it('is translated and carries the logo bytes', () => {
    const en = getExportBranding('en');
    expect(en.poweredBy).toBe('Powered by');
    expect(en.tagline).toContain('Open-Source GRC for Startups & SMEs');
    expect(en.learnMore).toBe('Learn more');
    expect(en.platformUrl).toBe(PLATFORM);
    expect(en.logo!.subarray(1, 4).toString()).toBe('PNG');
    expect(getExportBranding('de').learnMore).toBe('Mehr erfahren');
  });

  it('markdown ends with a Powered by line and both links', async () => {
    const text = (
      await exportRevision({ ...base, format: 'md' })
    ).buffer.toString('utf8');
    expect(text).toContain(
      'Powered by [Unicis.Tech](https://www.unicis.tech/)'
    );
    expect(text).toContain(`[Learn more](${PLATFORM})`);
  });

  it('html embeds the logo and opens Learn more in a new tab', async () => {
    const html = (
      await exportRevision({ ...base, format: 'html' })
    ).buffer.toString('utf8');
    expect(html).toContain('src="data:image/png;base64,');
    expect(html).toContain(
      `href="${PLATFORM}" target="_blank" rel="noopener noreferrer"`
    );
    expect(html).toContain('Open-Source GRC for Startups &amp; SMEs');
    const de = (
      await exportRevision({ ...base, language: 'de', format: 'html' })
    ).buffer.toString('utf8');
    expect(de).toContain('Mehr erfahren');
  });

  it('pdf receives the branding to draw in its footer', async () => {
    await exportRevision({ ...base, format: 'pdf' });
    expect(buildPdf).toHaveBeenLastCalledWith(
      'Security Policy',
      expect.any(String),
      expect.any(String),
      expect.objectContaining({ platformUrl: PLATFORM, brand: 'Unicis.Tech' })
    );
  });

  it('docx footer has the logo image and both hyperlinks', async () => {
    const zip = await JSZip.loadAsync(
      (await exportRevision({ ...base, format: 'docx' })).buffer
    );
    const names = Object.keys(zip.files);
    expect(names.some((n) => /^word\/media\/.+\.png$/.test(n))).toBe(true);
    const footerName = names.find((n) => /^word\/footer\d*\.xml$/.test(n))!;
    const footer = await zip.file(footerName)!.async('string');
    expect(footer).toContain('Powered by');
    expect(footer).toContain('Learn more');
    const rels = await zip
      .file(footerName.replace('word/', 'word/_rels/') + '.rels')!
      .async('string');
    expect(rels).toContain('https://www.unicis.tech/platform/');
    expect(rels).toContain('https://www.unicis.tech/');
  });

  it('odt footer has the picture, its manifest entry and both links', async () => {
    const zip = await JSZip.loadAsync(
      (await exportRevision({ ...base, format: 'odt' })).buffer
    );
    expect(Object.keys(zip.files)).toContain('Pictures/logo.png');
    expect(await zip.file('META-INF/manifest.xml')!.async('string')).toContain(
      'Pictures/logo.png'
    );
    const styles = await zip.file('styles.xml')!.async('string');
    expect(styles).toContain('Pictures/logo.png');
    expect(styles).toContain('xlink:href="https://www.unicis.tech/platform/"');
    expect(styles).toContain('Powered by');
  });
});
