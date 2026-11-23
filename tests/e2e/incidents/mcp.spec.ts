import { expect, test } from '@playwright/test';
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import path from 'path';
import {
  createDatabaseClient,
  createFixtureTask,
  readState,
  reportFor,
  readFixtureTask,
  addFixtureAttachment,
  countFixtureAttachments,
} from './fixtures';

const mcpRequire = createRequire(path.resolve('src/mcp-server/package.json'));
const db = createDatabaseClient();
type Result = {
  isError?: boolean;
  content: { type: string; text?: string }[];
  structuredContent?: { report: Record<string, unknown> | null };
};
type IncidentClient = {
  listTools: () => Promise<{ tools: { name: string }[] }>;
  callTool: (request: {
    name: string;
    arguments: Record<string, unknown>;
  }) => Promise<Result>;
  close: () => Promise<void>;
};
async function connect(token: string): Promise<IncidentClient> {
  const { Client } = mcpRequire('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = mcpRequire(
    '@modelcontextprotocol/sdk/client/stdio.js'
  );
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve('src/mcp-server/dist/index.js')],
    env: {
      ...process.env,
      TRANSPORT: 'stdio',
      API_BASE_URL: process.env.INCIDENT_E2E_BASE_URL!,
      API_BEARER_TOKEN: token,
    },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'incident-e2e', version: '1.0.0' });
  await client.connect(transport);
  return client;
}
test.beforeAll(() => {
  execFileSync(
    process.execPath,
    [
      path.resolve('src/mcp-server/node_modules/typescript/bin/tsc'),
      '--project',
      path.resolve('src/mcp-server/tsconfig.json'),
    ],
    { stdio: 'pipe' }
  );
});
test.afterAll(async () => {
  await db.end();
});

test('MCP protocol and REST share persisted data, validation, permissions and audit behavior', async ({
  request,
}) => {
  const state = readState();
  const task = await createFixtureTask(db, 'Incident MCP and REST parity', {
    custom: { keep: 'MCP' },
  });
  await addFixtureAttachment(db, task.id, 'mcp-evidence.txt');
  const client = await connect(state.apiKey);
  const args = { slug: state.slug, taskNumber: task.taskNumber };
  const endpoint = `/api/teams/${state.slug}/tasks/${task.taskNumber}`;
  const report = reportFor(state.users.member.id);
  try {
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        'unicis_get_incident',
        'unicis_create_incident',
        'unicis_update_incident',
        'unicis_delete_incident',
      ])
    );
    expect(
      (await client.callTool({ name: 'unicis_get_incident', arguments: args }))
        .structuredContent?.report
    ).toBeNull();
    const saved = await client.callTool({
      name: 'unicis_create_incident',
      arguments: {
        ...args,
        report: { ...report, AssetName: '  Customer portal  ' },
      },
    });
    expect(saved.isError).not.toBe(true);
    const rest = await request.get(`${endpoint}?includeComments=false`);
    expect(rest.status()).toBe(200);
    expect((await rest.json()).data.properties.incident_report).toEqual(report);
    let persisted = (await readFixtureTask(db, task.id)).properties as Record<
      string,
      unknown
    >;
    expect(persisted.incident_audit_logs).toEqual([
      expect.objectContaining({
        event: 'created',
        actor: expect.objectContaining({ id: state.users.admin.id }),
      }),
    ]);
    expect(
      (
        await request.patch(`${endpoint}/incident`, {
          data: { changes: { Status: 'active' } },
        })
      ).status()
    ).toBe(200);
    const read = await client.callTool({
      name: 'unicis_get_incident',
      arguments: args,
    });
    expect(read.structuredContent?.report).toEqual({
      ...report,
      Status: 'active',
    });
    persisted = (await readFixtureTask(db, task.id)).properties as Record<
      string,
      unknown
    >;
    expect(persisted.incident_audit_logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: 'updated',
          actor: expect.objectContaining({ id: state.users.member.id }),
          diff: { field: 'Status', prevValue: 'pending', nextValue: 'active' },
        }),
      ])
    );
    expect(
      (
        await client.callTool({
          name: 'unicis_create_incident',
          arguments: { ...args, report },
        })
      ).isError
    ).toBe(true);
    expect(
      (
        await client.callTool({
          name: 'unicis_update_incident',
          arguments: { ...args, changes: { AssetName: 'MCP smoke test' } },
        })
      ).isError
    ).not.toBe(true);
    const expected = {
      ...report,
      Status: 'active',
      AssetName: 'MCP smoke test',
    };
    expect(
      (await client.callTool({ name: 'unicis_get_incident', arguments: args }))
        .structuredContent?.report
    ).toEqual(expected);
    persisted = (await readFixtureTask(db, task.id)).properties;
    expect(persisted.incident_audit_logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actor: expect.objectContaining({ id: state.users.admin.id }),
          diff: {
            field: 'AssetName',
            prevValue: report.AssetName,
            nextValue: 'MCP smoke test',
          },
        }),
      ])
    );
    const logs = persisted.incident_audit_logs;
    expect(
      (
        await client.callTool({
          name: 'unicis_update_incident',
          arguments: { ...args, changes: { AssetName: 'MCP smoke test' } },
        })
      ).isError
    ).not.toBe(true);
    expect((await readFixtureTask(db, task.id)).properties).toEqual(persisted);
    const invalidReporter = await client.callTool({
      name: 'unicis_update_incident',
      arguments: {
        ...args,
        changes: { ReporterId: state.users.outsider.id },
      },
    });
    expect(invalidReporter.isError).toBe(true);
    const future = await client.callTool({
      name: 'unicis_update_incident',
      arguments: {
        ...args,
        changes: { DateOfDetection: '2999-01-01' },
      },
    });
    expect(future.isError).toBe(true);
    expect((await readFixtureTask(db, task.id)).properties).toMatchObject({
      incident_audit_logs: logs,
    });
    expect(
      (
        await client.callTool({
          name: 'unicis_delete_incident',
          arguments: args,
        })
      ).isError
    ).not.toBe(true);
    expect(
      (await client.callTool({ name: 'unicis_get_incident', arguments: args }))
        .structuredContent?.report
    ).toBeNull();
    const deleted = (await readFixtureTask(db, task.id)).properties as Record<
      string,
      unknown
    >;
    expect(deleted.incident_report).toBeUndefined();
    expect(deleted.custom).toEqual({ keep: 'MCP' });
    expect((deleted.incident_audit_logs as unknown[]).length).toBe(4);
    await client.callTool({ name: 'unicis_delete_incident', arguments: args });
    expect((await readFixtureTask(db, task.id)).properties).toEqual(deleted);
    expect(
      (
        await client.callTool({
          name: 'unicis_update_incident',
          arguments: { ...args, changes: { AssetName: 'Cannot create' } },
        })
      ).isError
    ).toBe(true);
    expect((await readFixtureTask(db, task.id)).properties).toEqual(deleted);
    expect(await countFixtureAttachments(db, task.id)).toBe(1);
    expect(
      (
        await client.callTool({
          name: 'unicis_get_incident',
          arguments: { ...args, taskNumber: 999999999 },
        })
      ).isError
    ).toBe(true);
    expect(
      (
        await client.callTool({
          name: 'unicis_create_incident',
          arguments: { ...args, slug: state.otherSlug, report },
        })
      ).isError
    ).toBe(true);
  } finally {
    await client.close();
  }

  const unauthorized = await connect('invalid-e2e-key');
  try {
    expect(
      (
        await unauthorized.callTool({
          name: 'unicis_create_incident',
          arguments: { ...args, report },
        })
      ).isError
    ).toBe(true);
    expect((await readFixtureTask(db, task.id)).properties).not.toHaveProperty(
      'incident_report'
    );
  } finally {
    await unauthorized.close();
  }
});
