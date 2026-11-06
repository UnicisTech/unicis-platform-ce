import {
  incidentReportSchema as mcpStored,
  incidentReportPatchSchema as mcpPatch,
  incidentReportWriteSchema as mcpWrite,
} from '@/src/mcp-server/src/incident-schema';
import {
  incidentReportSchema as stored,
  incidentReportPatchSchema as patch,
  incidentReportWriteSchema as write,
} from '@/lib/properties/schemas/incident';
import {
  incidentReportFixture as report,
  incidentTaskFixture as task,
} from '../../helpers/incident';
import {
  incidentStatuses,
  incidentClassifications,
  incidentAttackTypes,
  incidentSeverities,
} from 'types/incident';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();
// The standalone package uses Node-style .js imports; Jest executes its TS sources.
jest.mock(
  '../../../src/mcp-server/src/services/api.js',
  () => ({
    apiGet: (...args: unknown[]) => mockGet(...args),
    apiPost: (...args: unknown[]) => mockPost(...args),
    apiPatch: (...args: unknown[]) => mockPatch(...args),
    apiDelete: (...args: unknown[]) => mockDelete(...args),
  }),
  { virtual: true }
);
jest.mock(
  '../../../src/mcp-server/src/task-properties.js',
  () => jest.requireActual('src/mcp-server/src/task-properties'),
  { virtual: true }
);
jest.mock(
  '../../../src/mcp-server/src/incident-schema.js',
  () => jest.requireActual('src/mcp-server/src/incident-schema'),
  { virtual: true }
);

type Registration = {
  inputSchema: { parse: (value: unknown) => unknown };
  annotations: Record<string, boolean>;
};
type Tool = {
  config: Registration;
  handler: (args: never) => Promise<{
    content: { type: string; text: string }[];
    structuredContent?: unknown;
  }>;
};
// Keep the app's typecheck independent of the separately built MCP SDK.
// Jest runs this package's source after erasing its type-only SDK imports.
const { registerIncidentTools } = jest.requireActual<{
  registerIncidentTools: (server: {
    registerTool: (
      name: string,
      config: Registration,
      handler: Tool['handler']
    ) => void;
  }) => void;
}>('src/mcp-server/src/tools/incidents');
const tools = new Map<string, Tool>();
beforeAll(() => {
  registerIncidentTools({
    registerTool: (
      name: string,
      config: Registration,
      handler: Tool['handler']
    ) => tools.set(name, { config, handler }),
  });
});
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-11-03T12:00:00Z') });
  mockGet.mockReset().mockResolvedValue(task);
  mockPost.mockReset().mockResolvedValue({ task });
  mockPatch.mockReset().mockResolvedValue({ task });
  mockDelete.mockReset().mockResolvedValue({});
});
afterEach(() => {
  jest.useRealTimers();
});
const invoke = async (name: string, args: unknown) => {
  const tool = tools.get(name)!;
  return tool.handler(tool.config.inputSchema.parse(args) as never);
};
const args = { slug: 'test-team', taskNumber: 5 };

describe('incident MCP tools', () => {
  it('registers exactly separate create/update tools with correct read/write annotations', () => {
    expect([...tools.keys()]).toEqual([
      'unicis_get_incident',
      'unicis_create_incident',
      'unicis_update_incident',
      'unicis_delete_incident',
    ]);
    expect(tools.get('unicis_get_incident')!.config.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    });
    expect(
      tools.get('unicis_create_incident')!.config.annotations
    ).toMatchObject({
      readOnlyHint: false,
      idempotentHint: false,
    });
    expect(
      tools.get('unicis_update_incident')!.config.annotations
    ).toMatchObject({
      readOnlyHint: false,
      idempotentHint: true,
    });
    expect(
      tools.get('unicis_delete_incident')!.config.annotations
    ).toMatchObject({ destructiveHint: true, idempotentHint: true });
  });
  it('reads through the task endpoint and returns the complete flat report with task identity', async () => {
    const result = await invoke('unicis_get_incident', args);
    expect(mockGet).toHaveBeenCalledWith(
      '/api/teams/test-team/tasks/5?includeComments=false'
    );
    expect(result.structuredContent).toEqual({
      taskNumber: 5,
      reference: 'INC-5',
      title: task.title,
      report,
    });
    expect(JSON.parse(result.content[0].text).report).toEqual(report);
    expect(mockPost).not.toHaveBeenCalled();
  });
  it.each([{}, { incident_audit_logs: [] }, { incident_report: {} }, null])(
    'handles absent, deleted or malformed properties %j',
    async (properties) => {
      mockGet.mockResolvedValueOnce({ ...task, properties });
      expect(
        (await invoke('unicis_get_incident', args)).structuredContent
      ).toMatchObject({ report: null });
    }
  );
  it('reads legacy JSON-encoded properties', async () => {
    mockGet.mockResolvedValueOnce({
      ...task,
      properties: JSON.stringify(task.properties),
    });
    expect(
      (await invoke('unicis_get_incident', args)).structuredContent
    ).toMatchObject({ report });
  });
  it('saves one canonical nextReport without a previous-state GET or audit metadata', async () => {
    await invoke('unicis_create_incident', {
      ...args,
      report: {
        ...report,
        Description: '  Trimmed description  ',
        AssetName: '',
      },
    });
    const expected = { ...report, Description: 'Trimmed description' };
    delete expected.AssetName;
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith(
      '/api/teams/test-team/tasks/5/incident',
      { nextReport: expected }
    );
    expect(mockGet).not.toHaveBeenCalled();
  });
  it('updates just the asset using one PATCH without fetching or replacing the report', async () => {
    await invoke('unicis_update_incident', {
      ...args,
      changes: { AssetName: '  MCP smoke test  ' },
    });
    expect(mockPatch).toHaveBeenCalledTimes(1);
    expect(mockPatch).toHaveBeenCalledWith(
      '/api/teams/test-team/tasks/5/incident',
      { changes: { AssetName: 'MCP smoke test' } }
    );
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });
  it('forwards explicit clears and false flags while leaving omitted values absent', async () => {
    await invoke('unicis_update_incident', {
      ...args,
      changes: { AssetName: '', HandlingDate: '', CrossBorderImpact: false },
    });
    expect(mockPatch).toHaveBeenCalledWith(expect.any(String), {
      changes: { AssetName: '', HandlingDate: '', CrossBorderImpact: false },
    });
  });
  it.each([
    { report },
    { changes: { Description: '' } },
    { changes: { AssetName: null } },
    { changes: {}, prevReport: report },
  ])('rejects invalid partial input %j', async (input) => {
    await expect(
      invoke('unicis_update_incident', { ...args, ...input })
    ).rejects.toThrow();
    expect(mockPatch).not.toHaveBeenCalled();
  });
  it.each([
    '400 Invalid merged report',
    '403 Forbidden',
    '404 Incident report not found',
  ])('propagates update error %s', async (message) => {
    mockPatch.mockRejectedValueOnce(new Error(message));
    await expect(
      invoke('unicis_update_incident', {
        ...args,
        changes: { AssetName: 'Asset' },
      })
    ).rejects.toThrow(message);
    expect(mockPatch).toHaveBeenCalledTimes(1);
  });
  it('deletes only the report without a previous state or a request body', async () => {
    await invoke('unicis_delete_incident', args);
    expect(mockDelete).toHaveBeenCalledWith(
      '/api/teams/test-team/tasks/5/incident'
    );
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });
  it('encodes the team slug as one URL path segment', async () => {
    await invoke('unicis_get_incident', { ...args, slug: '../other/team' });
    expect(mockGet).toHaveBeenCalledWith(
      '/api/teams/..%2Fother%2Fteam/tasks/5?includeComments=false'
    );
  });
  it.each([0, -1, 1.2, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid task number %s before reaching the API',
    async (taskNumber) => {
      await expect(
        invoke('unicis_delete_incident', { ...args, taskNumber })
      ).rejects.toThrow();
      expect(mockDelete).not.toHaveBeenCalled();
    }
  );
  it('rejects client previous state and invalid reports before reaching the API', async () => {
    await expect(
      invoke('unicis_create_incident', { ...args, report, prevReport: report })
    ).rejects.toThrow();
    await expect(
      invoke('unicis_create_incident', {
        ...args,
        report: { ...report, ReporterId: '' },
      })
    ).rejects.toThrow();
    expect(mockPost).not.toHaveBeenCalled();
  });
  it.each([
    '401 Unauthorized',
    '403 Forbidden',
    '404 Not found',
    '400 Invalid reporter',
    'Network unavailable',
  ])('propagates %s without reporting a successful write', async (message) => {
    mockPost.mockRejectedValueOnce(new Error(message));
    await expect(
      invoke('unicis_create_incident', { ...args, report })
    ).rejects.toThrow(message);
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
});

describe('REST and MCP validation contract', () => {
  const variants: unknown[] = [
    report,
    {
      ...report,
      SuspectedUnlawfulAct: undefined,
      CrossBorderImpact: undefined,
    },
    {
      ...report,
      Description: '  Normalized  ',
      AssetName: '  ',
      HandlingDate: '',
    },
    { ...report, DateOfDetection: '2024-02-29', HandlingDate: '2027-01-01' },
    {
      ...report,
      SuspectedUnlawfulAct: false,
      UnlawfulActDescription: 'Retained legal details',
    },
    ...incidentStatuses.map((Status) => ({ ...report, Status })),
    ...incidentClassifications.map((Classification) => ({
      ...report,
      Classification,
    })),
    ...incidentAttackTypes.map((AttackType) => ({ ...report, AttackType })),
    ...incidentSeverities.map((Severity) => ({ ...report, Severity })),
    ...[
      'AssetName',
      'Description',
      'Scope',
      'RootCause',
      'CorrectiveActions',
      'PreventiveActions',
      'UnlawfulActDescription',
      'CrossBorderImpactDetails',
    ].flatMap((field) =>
      [0, 1].map((extra) => ({
        ...report,
        [field]: 'x'.repeat((field === 'AssetName' ? 200 : 2000) + extra),
      }))
    ),
    ...['2026-02-30', '2025-02-29', '2026-1-01', '2026-11-04', 'bad-date'].map(
      (DateOfDetection) => ({ ...report, DateOfDetection })
    ),
    { ...report, HandlingDate: '2026-01-14' },
    { ...report, Description: ' ' },
    { ...report, CrossBorderImpact: 'true' },
    { ...report, Severity: 'urgent' },
    { ...report, SuspectedUnlawfulAct: true },
    { ...report, CrossBorderImpact: true },
    {
      ...report,
      CrossBorderImpact: true,
      CrossBorderImpactDetails: 'Two jurisdictions',
    },
    { ...report, actor: { id: 'spoofed' } },
    [],
    null,
  ];
  it.each(variants.map((input, index) => [index, input] as const))(
    'matches acceptance and normalization for case %s',
    (_index, input) => {
      for (const [rest, mcp] of [
        [write, mcpWrite],
        [stored, mcpStored],
      ] as const) {
        const actual = rest.safeParse(input);
        const independent = mcp.safeParse(input);
        expect(independent.success).toBe(actual.success);
        if (actual.success && independent.success)
          expect(independent.data).toEqual(actual.data);
        else if (!actual.success && !independent.success) {
          expect(
            [
              ...new Set(
                independent.error.issues.map((issue) => issue.path.join('.'))
              ),
            ].sort()
          ).toEqual(
            [
              ...new Set(
                actual.error.issues.map((issue) => issue.path.join('.'))
              ),
            ].sort()
          );
        }
      }
    }
  );
});

describe('REST and MCP partial validation contract', () => {
  it.each([
    {},
    { AssetName: '  New asset  ' },
    { AssetName: '', HandlingDate: '' },
    { Severity: 'critical' },
    { CrossBorderImpact: false },
    { SuspectedUnlawfulAct: undefined },
    { CrossBorderImpact: true },
    { DateOfDetection: '2999-01-01' },
    { DateOfDetection: '2026-02-30' },
    { Description: ' ' },
    { AssetName: null },
    { unexpected: true },
    null,
    [],
  ])('matches partial acceptance and normalization: %j', (input) => {
    const actual = patch.safeParse(input);
    const independent = mcpPatch.safeParse(input);
    expect(independent.success).toBe(actual.success);
    if (actual.success && independent.success)
      expect(independent.data).toEqual(actual.data);
  });
});
