import { asJsonObject, getRpaProcedure } from '@/lib/properties';
import { isOutsideEeaOrAdequate } from './countries';
import type { PortalSubprocessor } from './dto';
import { cleanText, processorKey } from './normalize';

export type RopaTaskInput = {
  id: number | string;
  taskNumber?: number;
  properties: unknown;
};

export type IncompleteRecord = { taskId: string; taskNumber?: number };

type Safeguard = NonNullable<
  NonNullable<PortalSubprocessor['transfer']>['safeguard']
>;

const SAFEGUARD_PRIORITY: Safeguard[] = [
  'ADEQUACY',
  'SCC',
  'BCR',
  'DEROGATION',
  'OTHER',
];

/** RoPA "Type of guarantees" values to the public safeguard categories. */
export const mapGuarantee = (value: string): Safeguard | undefined => {
  switch (value) {
    case 'contryprotection':
    case 'dpf':
      return 'ADEQUACY';
    case 'scc':
      return 'SCC';
    case 'bcr':
      return 'BCR';
    case 'derogations':
      return 'DEROGATION';
    case 'privacyshield':
    case 'codeofconduct':
    case 'certification':
      return 'OTHER';
    default:
      return undefined;
  }
};

export const pickSafeguard = (guarantees: string[]): Safeguard | undefined => {
  const mapped = guarantees
    .map(mapGuarantee)
    .filter((g): g is Safeguard => !!g);
  return SAFEGUARD_PRIORITY.find((g) => mapped.includes(g));
};

type Group = {
  name: string;
  country?: string;
  records: PortalSubprocessor['records'];
  transferRecords: Array<{
    outside: boolean;
    safeguard?: Safeguard;
    tia: boolean;
  }>;
  taskIds: string[];
};

/**
 * Projects RoPA (and TIA, joined on the same Task) to the public
 * sub-processor list. Explicit field mapping only; excluded ids match either a
 * RoPA Task id (hides that record) or the processor key (hides the processor).
 */
export const projectSubprocessors = (
  tasks: RopaTaskInput[],
  excluded: ReadonlySet<string> = new Set()
): { subprocessors: PortalSubprocessor[]; incomplete: IncompleteRecord[] } => {
  const groups = new Map<string, Group>();
  const incomplete: IncompleteRecord[] = [];

  for (const task of tasks) {
    const taskId = String(task.id);
    if (excluded.has(taskId)) continue;

    const rpa = getRpaProcedure(task.properties);
    if (!rpa) continue;
    const [, purposeStep, recipientStep, transferStep, tomsStep] = rpa;
    if (recipientStep?.recipientType !== 'processors') continue;

    const transfer = transferStep?.datatransfer === true;
    const name = cleanText(
      transfer ? transferStep?.recipient : recipientStep?.recipientdetails,
      200
    );
    if (!name) {
      incomplete.push({ taskId, taskNumber: task.taskNumber });
      continue;
    }

    const key = processorKey(name);
    if (!key || excluded.has(key)) continue;

    const country = transfer ? cleanText(transferStep?.country, 100) : '';
    const group =
      groups.get(key) ??
      ({
        name,
        records: [],
        transferRecords: [],
        taskIds: [],
      } satisfies Group);
    groups.set(key, group);

    if (country && !group.country) group.country = country;
    group.taskIds.push(taskId);
    group.records.push({
      purpose: cleanText(purposeStep?.purpose, 1000),
      securityMeasureTypes: [...(tomsStep?.toms ?? [])].filter(
        (v) => typeof v === 'string'
      ),
    });

    if (transfer) {
      group.transferRecords.push({
        outside: country ? isOutsideEeaOrAdequate(country) : true,
        safeguard: pickSafeguard(transferStep?.guarantee ?? []),
        // Existence only: nothing from the TIA content is read
        tia: asJsonObject(task.properties).tia_procedure != null,
      });
    }
  }

  const subprocessors = [...groups.values()]
    .map((g): PortalSubprocessor => {
      const safeguard = SAFEGUARD_PRIORITY.find((s) =>
        g.transferRecords.some((r) => r.safeguard === s)
      );
      return {
        name: g.name,
        ...(g.country ? { country: g.country } : {}),
        records: g.records,
        ...(g.transferRecords.length
          ? {
              transfer: {
                outsideEeaOrAdequate: g.transferRecords.some((r) => r.outside),
                ...(safeguard ? { safeguard } : {}),
                tiaCompleted: g.transferRecords.every((r) => r.tia),
              },
            }
          : {}),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return { subprocessors, incomplete };
};
