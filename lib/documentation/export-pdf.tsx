import React from 'react';
import {
  Document,
  Image,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from '@react-pdf/renderer';
import { parseMarkdownBlocks, type Inline } from './markdown-model';
import type { ExportBranding } from './branding';

const styles = StyleSheet.create({
  page: {
    paddingTop: 48,
    paddingBottom: 84,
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
    bottom: 22,
    left: 48,
    right: 48,
    textAlign: 'center',
    fontSize: 9,
    color: '#475569',
  },
  powered: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 0.5,
    borderTopColor: '#cbd5e1',
  },
  poweredText: { fontSize: 9, color: '#334155' },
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
  footer: string,
  branding?: ExportBranding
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
        <View style={styles.footer} fixed>
          <Text>{footer}</Text>
          {branding && (
            <View style={styles.powered}>
              <Text style={styles.poweredText}>{branding.poweredBy} </Text>
              {branding.logo ? (
                <Link src={branding.siteUrl}>
                  {/* react-pdf's Image has no alt prop; the link carries the brand */}
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <Image
                    src={{ data: branding.logo, format: 'png' }}
                    style={{
                      height: 18,
                      width:
                        (16 * branding.logoSize.width) /
                        branding.logoSize.height,
                    }}
                  />
                </Link>
              ) : (
                <Link src={branding.siteUrl} style={styles.poweredText}>
                  {branding.brand}
                </Link>
              )}
              <Text style={[styles.poweredText, { marginLeft: 6 }]}>
                | {branding.tagline}{' '}
              </Text>
              <Link
                src={branding.platformUrl}
                style={[styles.poweredText, { color: '#1d4ed8' }]}
              >
                {branding.learnMore}
              </Link>
            </View>
          )}
        </View>
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
};
