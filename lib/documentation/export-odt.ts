import JSZip from 'jszip';
import { parseMarkdownBlocks, type Inline } from './markdown-model';
import type { ExportBranding } from './branding';

const esc = (value: string) =>
  // Escapes plain text for output; HTML bodies are sanitised separately.
  // bearer:disable javascript_lang_manual_html_sanitization
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const span = (r: Inline) => {
  const style = r.code
    ? 'Code'
    : r.bold && r.italic
      ? 'BoldItalic'
      : r.bold
        ? 'Bold'
        : r.italic
          ? 'Italic'
          : null;
  const text = esc(r.text).replace(/\n/g, '<text:line-break/>');
  const inner = style
    ? `<text:span text:style-name="${style}">${text}</text:span>`
    : text;
  return r.href
    ? `<text:a xlink:type="simple" xlink:href="${esc(r.href)}">${inner}</text:a>`
    : inner;
};
const inline = (runs: Inline[]) => runs.map(span).join('');

/** Minimal OpenDocument text writer: headings, paragraphs, lists, tables, code. */
export const buildOdt = async (
  title: string,
  markdown: string,
  footer: string,
  branding?: ExportBranding
) => {
  const body: string[] = [
    `<text:h text:style-name="Title" text:outline-level="1">${esc(title)}</text:h>`,
  ];
  for (const block of parseMarkdownBlocks(markdown)) {
    switch (block.type) {
      case 'heading':
        body.push(
          `<text:h text:outline-level="${Math.min(block.level + 1, 6)}">${inline(block.runs)}</text:h>`
        );
        break;
      case 'paragraph':
        body.push(`<text:p>${inline(block.runs)}</text:p>`);
        break;
      case 'quote':
        body.push(
          `<text:p text:style-name="Quote">${inline(block.runs)}</text:p>`
        );
        break;
      case 'code':
        body.push(
          ...block.text
            .split('\n')
            .map(
              (l) => `<text:p text:style-name="CodeBlock">${esc(l)}</text:p>`
            )
        );
        break;
      case 'list':
        body.push(
          `<text:list>${block.items.map((i) => `<text:list-item><text:p>${block.ordered ? '' : ''}${inline(i)}</text:p></text:list-item>`).join('')}</text:list>`
        );
        break;
      case 'table': {
        const cols = block.header.length;
        const row = (cells: Inline[][], head: boolean) =>
          `<table:table-row>${cells.map((c) => `<table:table-cell office:value-type="string"><text:p>${inline(head ? c.map((r) => ({ ...r, bold: true })) : c)}</text:p></table:table-cell>`).join('')}</table:table-row>`;
        body.push(
          `<table:table table:name="T${body.length}"><table:table-column table:number-columns-repeated="${cols}"/>${row(block.header, true)}${block.rows.map((r) => row(r, false)).join('')}</table:table>`
        );
        break;
      }
      case 'hr':
        body.push(
          '<text:p text:style-name="Rule">________________________________</text:p>'
        );
        break;
    }
  }

  const ns =
    'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"';

  const styles = `<style:style style:name="Bold" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="Italic" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
<style:style style:name="BoldItalic" style:family="text"><style:text-properties fo:font-weight="bold" fo:font-style="italic"/></style:style>
<style:style style:name="Code" style:family="text"><style:text-properties style:font-name="Courier New"/></style:style>
<style:style style:name="CodeBlock" style:family="paragraph"><style:text-properties style:font-name="Courier New"/></style:style>
<style:style style:name="Quote" style:family="paragraph"><style:paragraph-properties fo:margin-left="1cm"/></style:style>
<style:style style:name="Title" style:family="paragraph"><style:text-properties fo:font-size="22pt" fo:font-weight="bold"/></style:style>
<style:style style:name="Rule" style:family="paragraph"/>`;

  const content = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content ${ns} office:version="1.2"><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:text>${body.join('\n')}</office:text></office:body></office:document-content>`;

  const heightCm = 0.6;
  const widthCm = branding
    ? (heightCm * branding.logoSize.width) / branding.logoSize.height
    : 0;
  const brandingXml = branding
    ? `<text:p text:style-name="FooterCentered">${esc(branding.poweredBy)} ${
        branding.logo
          ? `<text:a xlink:type="simple" xlink:href="${esc(branding.siteUrl)}"><draw:frame draw:name="logo" text:anchor-type="as-char" svg:width="${widthCm.toFixed(2)}cm" svg:height="${heightCm}cm"><draw:image xlink:href="Pictures/logo.png" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame></text:a>`
          : `<text:a xlink:type="simple" xlink:href="${esc(branding.siteUrl)}">${esc(branding.brand)}</text:a>`
      } | ${esc(branding.tagline)} <text:a xlink:type="simple" xlink:href="${esc(branding.platformUrl)}">${esc(branding.learnMore)}</text:a></text:p>`
    : '';

  const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles ${ns} office:version="1.2"><office:styles/><office:automatic-styles><style:page-layout style:name="pm1"/><style:style style:name="FooterCentered" style:family="paragraph"><style:paragraph-properties fo:text-align="center"/></style:style></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"><style:footer><text:p text:style-name="FooterCentered">${esc(footer)}</text:p>${brandingXml}</style:footer></style:master-page></office:master-styles></office:document-styles>`;

  const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>${branding?.logo ? '<manifest:file-entry manifest:full-path="Pictures/logo.png" manifest:media-type="image/png"/>' : ''}</manifest:manifest>`;

  const zip = new JSZip();
  // The mimetype entry must be first and stored uncompressed
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', {
    compression: 'STORE',
  });
  zip.file('content.xml', content);
  zip.file('styles.xml', stylesXml);
  zip.file('META-INF/manifest.xml', manifest);
  if (branding?.logo) zip.file('Pictures/logo.png', branding.logo);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};
