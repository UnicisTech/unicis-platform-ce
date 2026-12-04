import { exportTasksCsv } from '@/lib/tasks/exportTasks';
import {
  incidentTaskFixture as task,
  incidentReportFixture as report,
} from '../../helpers/incident';
import type { Task } from 'types';

jest.mock('exceljs', () => ({ __esModule: true, default: {} }));
jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('xlsx', () => ({}));

let download: Blob;
let click: jest.SpyInstance;
const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;
beforeAll(() => {
  URL.createObjectURL = jest.fn((blob: Blob) => {
    download = blob;
    return 'blob:incident-test';
  });
  URL.revokeObjectURL = jest.fn();
  click = jest
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => {});
});
afterAll(() => {
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
  click.mockRestore();
});
const csv = async (tasks: Task[], names?: Map<string, string>) => {
  exportTasksCsv(tasks, 'Test team', names);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsText(download);
  });
};

it('appends eight incident columns while retaining the existing six task columns and downloading CSV', async () => {
  const text = await csv([task], new Map([['user-1', 'François Müller']]));
  const [header, row] = text.split('\r\n');
  expect(header.split(',')).toEqual([
    'Task ID',
    'Title',
    'Modules',
    'Status',
    'Priority',
    'Due Date',
    'Incident ID',
    'Incident Status',
    'Incident Severity',
    'Incident Classification',
    'Incident Attack Type',
    'Incident Asset Name',
    'Incident Reporter',
    'Incident Date of Detection',
  ]);
  expect(row).toContain('5,"Incident name","INC",todo,medium,""');
  expect(row).toContain(
    '"INC-5","pending","high","confidentiality","unauthorised_access","Customer portal","François Müller","2026-01-15"'
  );
  expect(download.type).toBe('text/csv;charset=utf-8');
  expect(click).toHaveBeenCalled();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:incident-test');
});

it('leaves incident columns empty for missing, deleted or malformed reports', async () => {
  for (const properties of [
    {},
    { incident_audit_logs: [] },
    { incident_report: {} },
  ]) {
    const text = await csv([{ ...task, properties }]);
    expect(text.split('\r\n')[1]).toMatch(/,"","","","","","","",""$/);
  }
});

it('retains the reporter ID when the current name is unavailable', async () => {
  expect(await csv([task])).toContain('"user-1"');
  expect(await csv([task], new Map([['user-1', '']]))).toContain('"user-1"');
});

it('escapes commas, quotes, line breaks and non-Latin incident text', async () => {
  const text = await csv([
    {
      ...task,
      title: 'Portal, "incident"',
      properties: {
        incident_report: { ...report, AssetName: '東京, "主系"\nportal' },
      },
    },
  ]);
  expect(text).toContain('"Portal, ""incident"""');
  expect(text).toContain('"東京, ""主系""\nportal"');
});

it.each([
  '=HYPERLINK("https://example.test")',
  '+1',
  '-1',
  '@SUM(A1)',
  '\t=1',
  '\n=1',
  '  =1',
])('exports untrusted spreadsheet formula %j as text', async (value) => {
  const text = await csv(
    [
      {
        ...task,
        title: value,
        properties: { incident_report: { ...report, AssetName: value } },
      },
    ],
    new Map([['user-1', value]])
  );
  const safeCell = `"'${value.replace(/"/g, '""')}"`;
  expect(text.split(safeCell)).toHaveLength(value === value.trim() ? 4 : 3);
  // Stored incident text is trimmed by the shared parser; task/name text is not.
  expect(text).toContain(`"'${value.trim().replace(/"/g, '""')}"`);
});

it('lists PLM in the Modules column for tasks with a linked document', async () => {
  exportTasksCsv([task], 'Test team', new Map(), { [task.id]: 1 });
  const text = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsText(download);
  });
  expect(text).toContain('PLM');
});
