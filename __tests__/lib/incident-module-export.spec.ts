/** @jest-environment node */
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { JSDOM } from 'jsdom';
import {
  exportIncidentsCsv,
  exportIncidentsHtml,
  exportIncidentsOds,
  exportIncidentsPdf,
  exportIncidentsXlsx,
  getIncidentExportData,
} from '@/lib/incident/export';
import { triggerDownload } from '@/lib/modules/exportHelpers';
import common from '@/locales/en/common.json';
import incident from '@/locales/en/incident.json';
import {
  incidentReportFixture as report,
  incidentTaskFixture as baseTask,
} from '../helpers/incident';

jest.mock('lib/modules/exportHelpers', () => ({
  ...jest.requireActual('lib/modules/exportHelpers'),
  triggerDownload: jest.fn(),
}));

const task = { ...baseTask, properties: { incident_report: report } };
const download = triggerDownload as jest.Mock;
const names = new Map([['user-1', 'Current reporter']]);
const t = (key: string): string => {
  if (!key.startsWith('incident:'))
    return (common as Record<string, unknown>)[key] as string;
  return key
    .slice('incident:'.length)
    .split('.')
    .reduce(
      (value, part) => (value as Record<string, unknown>)[part],
      incident as unknown
    ) as string;
};
const originalDocument = global.document;
beforeAll(() => {
  global.document = new JSDOM('<!DOCTYPE html>').window.document;
});
afterAll(() => {
  global.document = originalDocument;
});
beforeEach(() => download.mockClear());
const blob = (): Blob => download.mock.calls.at(-1)![0];

it('exports the nine table columns with localized enums, reporter names and ISO dates', () => {
  expect(getIncidentExportData([task], t, names)).toEqual({
    headers: [
      'ID',
      'Incident name',
      'Status',
      'Classification',
      'Attack type',
      'Severity',
      'Asset',
      'Reporter',
      'Detected',
    ],
    rows: [
      [
        'INC-5',
        'Incident name',
        'Pending',
        'Confidentiality',
        'Unauthorised access',
        'High',
        'Customer portal',
        'Current reporter',
        '2026-01-15',
      ],
    ],
  });
  expect(
    getIncidentExportData(
      [
        {
          ...task,
          properties: { incident_report: { ...report, AssetName: undefined } },
        },
      ],
      t,
      new Map()
    ).rows[0]
  ).toEqual(expect.arrayContaining(['user-1', '']));
});

it('creates a readable XLSX with text cells, shared branding and frozen headers', async () => {
  const title = '=HYPERLINK("https://example.test")';
  await exportIncidentsXlsx([{ ...task, title }], 'Team', t, names);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await blob().arrayBuffer()));
  const sheet = workbook.getWorksheet('Incidents')!;
  expect(sheet.getCell('A1').text).toBe('Incident Management — Team');
  expect(sheet.getCell('A5').text).toBe('INC-5');
  expect(sheet.getCell('B5').value).toBe(title);
  expect(sheet.getCell('B5').type).toBe(ExcelJS.ValueType.String);
  expect(sheet.getCell('H5').text).toBe('Current reporter');
  expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 4 });
  expect(download.mock.calls[0][1]).toMatch(
    /^INCIDENTS_Team_\d{4}-\d{2}-\d{2}\.xlsx$/
  );
});

it.each([
  '=HYPERLINK("https://example.test")',
  '+1',
  '-1',
  '@SUM(A1)',
  '\t=1',
  '  =1',
])('escapes CSV formulas and CSV syntax in %j', async (value) => {
  exportIncidentsCsv(
    [
      {
        ...task,
        title: value,
        properties: {
          incident_report: { ...report, AssetName: '東京, "DB"\nportal' },
        },
      },
    ],
    'Team',
    t,
    new Map([['user-1', value]])
  );
  const text = await blob().text();
  expect(text).toContain(`"'${value.replace(/"/g, '""')}"`);
  expect(text).toContain('"東京, ""DB""\nportal"');
  expect(text).toContain('"INC-5"');
  expect(blob().type).toBe('text/csv;charset=utf-8');
});

it('escapes HTML data and preserves multiline values without introducing active markup', async () => {
  const title = '<script>alert("title")</script>';
  const team = '<img src=x onerror="alert(1)">';
  exportIncidentsHtml([{ ...task, title }], team, t, names);
  const html = new JSDOM(await blob().text()).window.document;
  expect(html.querySelector('script')).toBeNull();
  expect(html.querySelector('img')).toBeNull();
  expect(html.querySelectorAll('tbody td')[1].textContent).toBe(title);
  expect(html.querySelector('h1')?.textContent).toBe(
    `Incident Management — ${team}`
  );
  expect(html.querySelectorAll('thead th')).toHaveLength(9);
});

it('creates an ODS spreadsheet with Unicode and formula-like values stored as text', async () => {
  const title = '=SUM(1,2)';
  exportIncidentsOds(
    [{ ...task, title }],
    'Team',
    t,
    new Map([['user-1', 'François 東京']])
  );
  const workbook = XLSX.read(new Uint8Array(await blob().arrayBuffer()), {
    type: 'array',
  });
  const sheet = workbook.Sheets.Incidents;
  expect(sheet.B2).toMatchObject({ t: 's', v: title });
  expect(sheet.B2.f).toBeUndefined();
  expect(sheet.H2.v).toBe('François 東京');
  expect(XLSX.utils.sheet_to_json(sheet, { header: 1 })).toHaveLength(2);
});

it('generates a PDF file containing the incident table', async () => {
  exportIncidentsPdf([task], 'Team', t, names);
  const pdf = await blob().text();
  expect(pdf.startsWith('%PDF-')).toBe(true);
  expect(pdf).toContain('(INC-5)');
  expect(pdf).toContain('(Incident name)');
  expect(blob().type).toBe('application/pdf');
  expect(download.mock.calls[0][1]).toMatch(/\.pdf$/);
});
