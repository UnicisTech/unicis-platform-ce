import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';
import { marked } from 'marked';

let purifier: ReturnType<typeof createDOMPurify> | null = null;

const getPurifier = () => {
  if (purifier) return purifier;
  const { window } = new JSDOM('');
  purifier = createDOMPurify(window as never);
  purifier.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('rel', 'noopener noreferrer');
      node.setAttribute('target', '_blank');
    }
  });
  return purifier;
};

/** Markdown to sanitized HTML, server side (spec 7.5: DOMPurify on rendered content). */
export const renderMarkdownSafe = (markdown: string) => {
  const safe = getPurifier().sanitize(
    marked.parse(markdown ?? '', { async: false }) as string,
    {
      USE_PROFILES: { html: true },
      FORBID_TAGS: [
        'style',
        'form',
        'input',
        'button',
        'iframe',
        'object',
        'embed',
      ],
    }
  );
  // The page title is the only <h1>: headings inside the document move down one level
  return safe.replace(
    /<(\/?)h([1-5])(?=[\s>])/g,
    (_match, slash: string, level: string) => `<${slash}h${Number(level) + 1}`
  );
};
