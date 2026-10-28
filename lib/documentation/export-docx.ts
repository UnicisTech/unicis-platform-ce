import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { parseMarkdownBlocks, type Inline } from './markdown-model';

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];

const runs = (items: Inline[]) =>
  items.map((r) => {
    const run = new TextRun({
      text: r.text,
      bold: r.bold,
      italics: r.italic,
      strike: r.strike,
      font: r.code ? 'Courier New' : undefined,
    });
    return r.href
      ? new ExternalHyperlink({ link: r.href, children: [run] })
      : run;
  });

export const buildDocx = async (
  title: string,
  markdown: string,
  footer: string
) => {
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      children: [new TextRun({ text: title })],
    }),
  ];

  for (const block of parseMarkdownBlocks(markdown)) {
    switch (block.type) {
      case 'heading':
        children.push(
          new Paragraph({
            heading: HEADINGS[block.level],
            children: runs(block.runs),
          })
        );
        break;
      case 'paragraph':
        children.push(
          new Paragraph({ children: runs(block.runs), spacing: { after: 120 } })
        );
        break;
      case 'quote':
        children.push(
          new Paragraph({ children: runs(block.runs), indent: { left: 540 } })
        );
        break;
      case 'code':
        children.push(
          ...block.text.split('\n').map(
            (line) =>
              new Paragraph({
                children: [new TextRun({ text: line, font: 'Courier New' })],
              })
          )
        );
        break;
      case 'list':
        block.items.forEach((item, index) =>
          children.push(
            new Paragraph({
              children: [
                new TextRun({ text: block.ordered ? `${index + 1}. ` : '• ' }),
                ...runs(item),
              ],
              indent: { left: 540, hanging: 270 },
            })
          )
        );
        break;
      case 'table':
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [block.header, ...block.rows].map(
              (row, rowIndex) =>
                new TableRow({
                  tableHeader: rowIndex === 0,
                  children: row.map(
                    (cell) =>
                      new TableCell({
                        children: [
                          new Paragraph({
                            children: runs(
                              rowIndex === 0
                                ? cell.map((c) => ({ ...c, bold: true }))
                                : cell
                            ),
                          }),
                        ],
                      })
                  ),
                })
            ),
          })
        );
        break;
      case 'hr':
        children.push(
          new Paragraph({
            border: {
              bottom: { style: 'single', size: 6, color: 'AAAAAA', space: 1 },
            },
          })
        );
        break;
    }
  }

  const doc = new Document({
    title,
    sections: [
      {
        children,
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: footer, size: 18 })],
              }),
            ],
          }),
        },
      },
    ],
  });
  return Packer.toBuffer(doc);
};
