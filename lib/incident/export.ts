import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { TaskWithIncidentReport } from 'types/incident';
import {
  triggerDownload,
  datestamp,
  timestamp,
  escHtml,
  csvEsc,
  fill,
  buildXlsxHeader,
  buildXlsxFooter,
} from '@/lib/modules/exportHelpers';

type Translate = (key: string) => string;
const columnWidths = [12, 36, 16, 22, 24, 14, 28, 24, 16];

// Match the table's nine data columns. Export all reports, as the RM module does.
export function getIncidentExportData(
  tasks: TaskWithIncidentReport[],
  t: Translate,
  membersById: Map<string, string>
) {
  return {
    headers: [
      'id',
      'name',
      'status',
      'classification',
      'attack-type',
      'severity',
      'asset-name',
      'reporter',
      'date-of-detection',
    ].map((key) => t(`incident:table.${key}`)),
    rows: tasks.map((task) => {
      const report = task.properties.incident_report;
      return [
        `INC-${task.taskNumber}`,
        task.title,
        t(`incident:status.${report.Status}`),
        t(`incident:classification.${report.Classification}`),
        t(`incident:attack-type.${report.AttackType}`),
        t(`incident:severity.${report.Severity}`),
        report.AssetName ?? '',
        membersById.get(report.ReporterId) || report.ReporterId,
        report.DateOfDetection,
      ];
    }),
  };
}

const filename = (teamName: string, extension: string) =>
  `INCIDENTS_${teamName}_${datestamp()}.${extension}`;
const title = (teamName: string, t: Translate) =>
  `${t('incident-management')} — ${teamName}`;

export async function exportIncidentsXlsx(
  tasks: TaskWithIncidentReport[],
  teamName: string,
  t: Translate,
  membersById: Map<string, string>
) {
  const { headers, rows } = getIncidentExportData(tasks, t, membersById);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Unicis Platform';
  const sheet = workbook.addWorksheet('Incidents', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true },
  });
  buildXlsxHeader(sheet, title(teamName, t), headers, columnWidths);
  rows.forEach((values, index) =>
    values.forEach((value, column) => {
      const cell = sheet.getCell(index + 5, column + 1);
      cell.value = value;
      cell.font = { size: 9 };
      cell.alignment = { wrapText: true, vertical: 'top' };
      cell.fill = fill(index % 2 ? 'F5F8FA' : 'FFFFFF');
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFD0D7DE' } },
        right: { style: 'thin', color: { argb: 'FFD0D7DE' } },
      };
    })
  );
  buildXlsxFooter(sheet, rows.length, headers.length, t('record-count'));
  const buffer = await workbook.xlsx.writeBuffer();
  triggerDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename(teamName, 'xlsx')
  );
}

export function exportIncidentsCsv(
  tasks: TaskWithIncidentReport[],
  teamName: string,
  t: Translate,
  membersById: Map<string, string>
) {
  const { headers, rows } = getIncidentExportData(tasks, t, membersById);
  // Quoting alone does not stop spreadsheet formula execution in CSV readers.
  const cell = (value: string) =>
    csvEsc(/^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value);
  const csv =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
  triggerDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    filename(teamName, 'csv')
  );
}

export function exportIncidentsHtml(
  tasks: TaskWithIncidentReport[],
  teamName: string,
  t: Translate,
  membersById: Map<string, string>
) {
  const { headers, rows } = getIncidentExportData(tasks, t, membersById);
  const heading = escHtml(title(teamName, t));
  const html = `<!DOCTYPE html><html lang="${escHtml(document.documentElement.lang || 'en')}"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${heading}</title><style>
body{font-family:Arial,sans-serif;font-size:12px;color:#1a1a2e;padding:24px}h1{background:#0052cc;color:#fff;padding:14px 20px;font-size:17px;border-radius:6px}table{width:100%;border-collapse:collapse;font-size:11px}th{background:#00398f;color:#fff;text-align:left;padding:9px 10px}td{padding:8px 10px;border-bottom:1px solid #d0d7de;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}tbody tr:nth-child(even){background:#f5f8fa}footer{margin-top:20px;color:#555;font-size:11px}@media print{body{padding:8px}th,td{padding:4px 6px}}
</style></head><body><h1>${heading}</h1><table><thead><tr>${headers.map((value) => `<th scope="col">${escHtml(value)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((value) => `<td>${escHtml(value)}</td>`).join('')}</tr>`).join('')}</tbody></table><footer>Unicis Platform · ${timestamp()} · ${rows.length} ${escHtml(t('record-count'))}</footer></body></html>`;
  triggerDownload(
    new Blob([html], { type: 'text/html;charset=utf-8' }),
    filename(teamName, 'html')
  );
}

export function exportIncidentsPdf(
  tasks: TaskWithIncidentReport[],
  teamName: string,
  t: Translate,
  membersById: Map<string, string>
) {
  const { headers, rows } = getIncidentExportData(tasks, t, membersById);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(0, 82, 204);
  const heading = doc.splitTextToSize(title(teamName, t), pageWidth - 60);
  doc.text(heading, 30, 42);
  autoTable(doc, {
    startY: 55 + (heading.length - 1) * 16,
    margin: { left: 30, right: 30, bottom: 30 },
    head: [headers],
    body: rows,
    styles: {
      fontSize: 7,
      cellPadding: 4,
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: { fillColor: [0, 57, 143], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 248, 250] },
    columnStyles: { 0: { cellWidth: 50 }, 8: { cellWidth: 64 } },
    didDrawPage() {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(80, 80, 100);
      doc.text(
        `Unicis Platform · ${timestamp()} · ${rows.length} ${t('record-count')}`,
        pageWidth / 2,
        doc.internal.pageSize.getHeight() - 15,
        { align: 'center' }
      );
    },
  });
  triggerDownload(doc.output('blob'), filename(teamName, 'pdf'));
}

export function exportIncidentsOds(
  tasks: TaskWithIncidentReport[],
  teamName: string,
  t: Translate,
  membersById: Map<string, string>
) {
  const { headers, rows } = getIncidentExportData(tasks, t, membersById);
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  sheet['!cols'] = columnWidths.map((width) => ({ wch: width }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Incidents');
  const buffer = XLSX.write(workbook, { bookType: 'ods', type: 'array' });
  triggerDownload(
    new Blob([buffer], {
      type: 'application/vnd.oasis.opendocument.spreadsheet',
    }),
    filename(teamName, 'ods')
  );
}
