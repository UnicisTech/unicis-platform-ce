import { Lexer, type Token, type Tokens } from 'marked';

export type Inline = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  href?: string;
};

export type Block =
  | { type: 'heading'; level: number; runs: Inline[] }
  | { type: 'paragraph'; runs: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'code'; text: string }
  | { type: 'quote'; runs: Inline[] }
  | { type: 'table'; header: Inline[][]; rows: Inline[][][] }
  | { type: 'hr' };

type Style = Omit<Inline, 'text'>;

const inlineRuns = (
  tokens: Token[] | undefined,
  style: Style = {}
): Inline[] => {
  const runs: Inline[] = [];
  for (const token of tokens ?? []) {
    switch (token.type) {
      case 'strong':
        runs.push(
          ...inlineRuns((token as Tokens.Strong).tokens, {
            ...style,
            bold: true,
          })
        );
        break;
      case 'em':
        runs.push(
          ...inlineRuns((token as Tokens.Em).tokens, { ...style, italic: true })
        );
        break;
      case 'del':
        runs.push(
          ...inlineRuns((token as Tokens.Del).tokens, {
            ...style,
            strike: true,
          })
        );
        break;
      case 'codespan':
        runs.push({
          ...style,
          text: (token as Tokens.Codespan).text,
          code: true,
        });
        break;
      case 'link':
        runs.push(
          ...inlineRuns((token as Tokens.Link).tokens, {
            ...style,
            href: (token as Tokens.Link).href,
          })
        );
        break;
      case 'image':
        runs.push({ ...style, text: (token as Tokens.Image).text || 'image' });
        break;
      case 'br':
        runs.push({ ...style, text: '\n' });
        break;
      case 'html':
        break; // raw HTML is dropped from non-HTML exports
      default: {
        const t = token as Tokens.Text;
        if (t.tokens?.length) runs.push(...inlineRuns(t.tokens, style));
        else if (typeof t.text === 'string')
          runs.push({ ...style, text: t.text });
      }
    }
  }
  return runs;
};

const plain = (runs: Inline[]) => runs.map((r) => r.text).join('');

/** Markdown to a small block model shared by the PDF, DOCX and ODT writers. */
export const parseMarkdownBlocks = (markdown: string): Block[] => {
  const tokens = new Lexer({ gfm: true }).lex(markdown ?? '');
  const blocks: Block[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case 'heading': {
        const t = token as Tokens.Heading;
        blocks.push({
          type: 'heading',
          level: Math.min(t.depth, 6),
          runs: inlineRuns(t.tokens),
        });
        break;
      }
      case 'paragraph':
        blocks.push({
          type: 'paragraph',
          runs: inlineRuns((token as Tokens.Paragraph).tokens),
        });
        break;
      case 'text':
        blocks.push({
          type: 'paragraph',
          runs: inlineRuns((token as Tokens.Text).tokens ?? [token]),
        });
        break;
      case 'list': {
        const t = token as Tokens.List;
        blocks.push({
          type: 'list',
          ordered: t.ordered,
          items: t.items.map((item) =>
            inlineRuns(
              item.tokens.flatMap((child) =>
                child.type === 'text' || child.type === 'paragraph'
                  ? (child as Tokens.Text).tokens ?? [child]
                  : []
              )
            )
          ),
        });
        break;
      }
      case 'code':
        blocks.push({ type: 'code', text: (token as Tokens.Code).text });
        break;
      case 'blockquote': {
        const runs = (token as Tokens.Blockquote).tokens.flatMap((c) =>
          c.type === 'paragraph'
            ? inlineRuns((c as Tokens.Paragraph).tokens)
            : []
        );
        blocks.push({ type: 'quote', runs });
        break;
      }
      case 'table': {
        const t = token as Tokens.Table;
        blocks.push({
          type: 'table',
          header: t.header.map((c) => inlineRuns(c.tokens)),
          rows: t.rows.map((r) => r.map((c) => inlineRuns(c.tokens))),
        });
        break;
      }
      case 'hr':
        blocks.push({ type: 'hr' });
        break;
      default:
        break;
    }
  }
  return blocks;
};

export const blockPlainText = (block: Block) =>
  block.type === 'heading' ||
  block.type === 'paragraph' ||
  block.type === 'quote'
    ? plain(block.runs)
    : '';
