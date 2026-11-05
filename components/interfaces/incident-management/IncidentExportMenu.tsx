import { useState } from 'react';
import { useTranslation } from 'next-i18next';
import { ChevronDown } from 'lucide-react';
import toast from 'react-hot-toast';
import type { TaskWithIncidentReport } from 'types/incident';
import { Button } from '@/components/shadcn/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/shadcn/ui/dropdown-menu';

export default function IncidentExportMenu({
  tasks,
  teamName,
  membersById,
}: {
  tasks: TaskWithIncidentReport[];
  teamName: string;
  membersById: Map<string, string>;
}) {
  const { t } = useTranslation(['common', 'incident']);
  const [isExporting, setIsExporting] = useState(false);
  const handleExport = async (
    format: 'xlsx' | 'ods' | 'csv' | 'html' | 'pdf'
  ) => {
    if (isExporting || tasks.length === 0) return;
    setIsExporting(true);
    try {
      const exporters = await import('@/lib/incident/export');
      const exporter = {
        xlsx: exporters.exportIncidentsXlsx,
        ods: exporters.exportIncidentsOds,
        csv: exporters.exportIncidentsCsv,
        html: exporters.exportIncidentsHtml,
        pdf: exporters.exportIncidentsPdf,
      }[format];
      await exporter(tasks, teamName, t, membersById);
    } catch {
      toast.error(t('errors.requestFailed'));
    } finally {
      setIsExporting(false);
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={isExporting}
          aria-busy={isExporting}
        >
          {t('export')}
          <ChevronDown className="ml-1 h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(
          [
            ['xlsx', 'export-excel'],
            ['ods', 'export-ods'],
            ['csv', 'export-csv'],
            ['html', 'export-html'],
            ['pdf', 'export-pdf'],
          ] as const
        ).map(([format, key]) => (
          <DropdownMenuItem
            key={format}
            onClick={() => void handleExport(format)}
          >
            {t(key)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
