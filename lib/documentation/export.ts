import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';
import { marked } from 'marked';
import { translateDoc } from './messages';
import { resolveLocale } from './consent';
import { buildDocx } from './export-docx';
import { buildOdt } from './export-odt';

export type ExportFormat = 'pdf' | 'docx' | 'odt' | 'md' | 'html';

export type ExportInput = {
  title: string;
  content: string;
  versionNumber: number;
  language: string;
  slug: string;
  format: ExportFormat;
  now?: Date;
};

export type ExportFile = {
  buffer: Buffer;
  contentType: string;
  filename: string;
};

const LOCALE_TAG: Record<string, string> = {
  en: 'en-GB',
  fr: 'fr-FR',
  de: 'de-DE',
  es: 'es-ES',
  it: 'it-IT',
  ja: 'ja-JP',
  pt: 'pt-PT',
};

/** Only the export date and version appear; never a watermark (spec 9). */
export const exportFooter = (
  language: string,
  versionNumber: number,
  now = new Date()
) => {
  const locale = resolveLocale(language);
  const date = new Intl.DateTimeFormat(LOCALE_TAG[locale], {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(now);
  return `${date} · ${translateDoc(locale, 'export.version')} ${versionNumber}`;
};

const sanitizeHtml = (html: string) => {
  const { window } = new JSDOM('');
  return createDOMPurify(window as never).sanitize(html);
};

export const renderHtmlDocument = (input: ExportInput) => {
  const body = sanitizeHtml(
    marked.parse(input.content ?? '', { async: false }) as string
  );
  const footer = exportFooter(input.language, input.versionNumber, input.now);
  const esc = (v: string) =>
    v
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  return `<!doctype html>
<html lang="${resolveLocale(input.language)}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(input.title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#0f172a}table{border-collapse:collapse}td,th{border:1px solid #cbd5e1;padding:.35rem .6rem}footer{margin-top:3rem;color:#475569;font-size:.85rem}</style></head>
<body><h1>${esc(input.title)}</h1>
${body}
<footer>${esc(footer)}</footer></body></html>
`;
};

export const exportRevision = async (
  input: ExportInput
): Promise<ExportFile> => {
  const base = `${input.slug}-v${input.versionNumber}`;
  const footer = exportFooter(input.language, input.versionNumber, input.now);

  switch (input.format) {
    case 'md':
      return {
        buffer: Buffer.from(
          `# ${input.title}\n\n${input.content}\n\n---\n\n${footer}\n`,
          'utf8'
        ),
        contentType: 'text/markdown; charset=utf-8',
        filename: `${base}.md`,
      };
    case 'html':
      return {
        buffer: Buffer.from(renderHtmlDocument(input), 'utf8'),
        contentType: 'text/html; charset=utf-8',
        filename: `${base}.html`,
      };
    case 'pdf': {
      // Loaded on demand: @react-pdf/renderer is heavy and ESM-only
      const { buildPdf } = await import('./export-pdf');
      return {
        buffer: await buildPdf(input.title, input.content, footer),
        contentType: 'application/pdf',
        filename: `${base}.pdf`,
      };
    }
    case 'docx':
      return {
        buffer: await buildDocx(input.title, input.content, footer),
        contentType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        filename: `${base}.docx`,
      };
    case 'odt':
      return {
        buffer: await buildOdt(input.title, input.content, footer),
        contentType: 'application/vnd.oasis.opendocument.text',
        filename: `${base}.odt`,
      };
    default:
      throw new Error('Unsupported export format');
  }
};
