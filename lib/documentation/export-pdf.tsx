import React from 'react';
import {
  Document,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from '@react-pdf/renderer';
import { parseMarkdownBlocks, type Inline } from './markdown-model';

const styles = StyleSheet.create({
  page: {
    paddingTop: 48,
    paddingBottom: 64,
    paddingHorizontal: 48,
    fontSize: 11,
    fontFamily: 'Helvetica',
    color: '#0f172a',
  },
  title: { fontSize: 22, fontFamily: 'Helvetica-Bold', marginBottom: 16 },
  h: { fontFamily: 'Helvetica-Bold', marginTop: 12, marginBottom: 6 },
  p: { marginBottom: 6, lineHeight: 1.4 },
  code: {
    fontFamily: 'Courier',
    fontSize: 9.5,
    backgroundColor: '#f1f5f9',
    padding: 6,
    marginBottom: 6,
  },
  li: { flexDirection: 'row', marginBottom: 3 },
  cell: { flex: 1, borderWidth: 0.5, borderColor: '#94a3b8', padding: 4 },
  row: { flexDirection: 'row' },
  footer: {
    position: 'absolute',
    bottom: 28,
    left: 48,
    right: 48,
    textAlign: 'center',
    fontSize: 9,
    color: '#475569',
  },
});

const fontFor = (r: Inline) =>
  r.code
    ? 'Courier'
    : r.bold && r.italic
      ? 'Helvetica-BoldOblique'
      : r.bold
        ? 'Helvetica-Bold'
        : r.italic
          ? 'Helvetica-Oblique'
          : 'Helvetica';

const Runs = ({ runs }: { runs: Inline[] }) => (
  <>
    {runs.map((r, i) =>
      r.href ? (
        <Link
          key={i}
          src={r.href}
          style={{ fontFamily: fontFor(r), color: '#1d4ed8' }}
        >
          {r.text}
        </Link>
      ) : (
        <Text
          key={i}
          style={{
            fontFamily: fontFor(r),
            textDecoration: r.strike ? 'line-through' : 'none',
          }}
        >
          {r.text}
        </Text>
      )
    )}
  </>
);

export const buildPdf = async (
  title: string,
  markdown: string,
  footer: string
) => {
  const blocks = parseMarkdownBlocks(markdown);
  const doc = (
    <Document title={title}>
      <Page size="A4" style={styles.page} wrap>
        <Text style={styles.title}>{title}</Text>
        {blocks.map((b, i) => {
          switch (b.type) {
            case 'heading':
              return (
                <Text
                  key={i}
                  style={[
                    styles.h,
                    { fontSize: Math.max(18 - b.level * 2, 11) },
                  ]}
                >
                  <Runs runs={b.runs} />
                </Text>
              );
            case 'paragraph':
              return (
                <Text key={i} style={styles.p}>
                  <Runs runs={b.runs} />
                </Text>
              );
            case 'quote':
              return (
                <Text
                  key={i}
                  style={[styles.p, { marginLeft: 14, color: '#475569' }]}
                >
                  <Runs runs={b.runs} />
                </Text>
              );
            case 'code':
              return (
                <Text key={i} style={styles.code}>
                  {b.text}
                </Text>
              );
            case 'list':
              return (
                <View key={i}>
                  {b.items.map((item, n) => (
                    <View key={n} style={styles.li}>
                      <Text style={{ width: 16 }}>
                        {b.ordered ? `${n + 1}.` : '•'}
                      </Text>
                      <Text style={{ flex: 1 }}>
                        <Runs runs={item} />
                      </Text>
                    </View>
                  ))}
                </View>
              );
            case 'table':
              return (
                <View key={i} style={{ marginBottom: 8 }}>
                  {[b.header, ...b.rows].map((row, r) => (
                    <View key={r} style={styles.row} wrap={false}>
                      {row.map((cell, c) => (
                        <Text
                          key={c}
                          style={[
                            styles.cell,
                            r === 0 ? { fontFamily: 'Helvetica-Bold' } : {},
                          ]}
                        >
                          <Runs runs={cell} />
                        </Text>
                      ))}
                    </View>
                  ))}
                </View>
              );
            case 'hr':
              return (
                <View
                  key={i}
                  style={{
                    borderBottomWidth: 0.5,
                    borderBottomColor: '#94a3b8',
                    marginVertical: 8,
                  }}
                />
              );
            default:
              return null;
          }
        })}
        <Text style={styles.footer} fixed>
          {footer}
        </Text>
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
};
