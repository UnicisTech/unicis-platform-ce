import { expect, test } from '@playwright/test';
import {
  createDatabaseClient,
  createFixtureTask,
  readState,
  reportFor,
  statePath,
  readFixtureTask,
} from './fixtures';

const db = createDatabaseClient();
test.afterAll(async () => {
  await db.end();
});

test('REST validates writes, enforces all team roles and records database-derived audit history', async ({
  playwright,
  request,
}) => {
  const state = readState();
  const task = await createFixtureTask(db, 'Incident API permissions', {
    custom: { keep: true },
    csc_controls_mvsp: ['mvsp-1'],
  });
  const endpoint = `/api/teams/${state.slug}/tasks/${task.taskNumber}/incident`;
  const report = reportFor(state.users.member.id);
  const unauthenticated = await playwright.request.newContext({
    baseURL: process.env.INCIDENT_E2E_BASE_URL,
    storageState: { cookies: [], origins: [] },
  });
  expect(
    (
      await unauthenticated.post(endpoint, { data: { nextReport: report } })
    ).status()
  ).toBe(401);
  await unauthenticated.dispose();
  for (const role of [
    'owner',
    'admin',
    'member',
    'auditor',
    'outsider',
  ] as const) {
    const context = await playwright.request.newContext({
      baseURL: process.env.INCIDENT_E2E_BASE_URL,
      storageState: statePath(`${role}.json`),
    });
    const result = await context.post(endpoint, {
      data: { nextReport: report },
    });
    expect(result.status(), `${role} write access`).toBe(
      ['auditor', 'outsider'].includes(role) ? 403 : 200
    );
    const update = await context.patch(endpoint, {
      data: { changes: { AssetName: 'Role-tested asset' } },
    });
    expect(update.status(), `${role} update access`).toBe(
      ['auditor', 'outsider'].includes(role) ? 403 : 200
    );
    const deletion = await context.delete(endpoint);
    expect(deletion.status(), `${role} delete access`).toBe(
      ['auditor', 'outsider'].includes(role) ? 403 : 200
    );
    await context.dispose();
  }
  expect((await request.get(endpoint)).status()).toBe(405);
  expect(
    (
      await request.post(endpoint, {
        data: {
          nextReport: { ...report, ReporterId: state.users.outsider.id },
        },
      })
    ).status()
  ).toBe(400);
  expect(
    (
      await request.post(endpoint, {
        data: { nextReport: { ...report, DateOfDetection: '2999-01-01' } },
      })
    ).status()
  ).toBe(400);
  expect(
    (
      await request.post(endpoint, {
        data: { nextReport: report, prevReport: report },
      })
    ).status()
  ).toBe(400);
  expect(
    (
      await request.post(
        endpoint.replace(String(task.taskNumber), '999999999'),
        { data: { nextReport: report } }
      )
    ).status()
  ).toBe(404);
  expect(
    (await request.post(endpoint, { data: { nextReport: report } })).status()
  ).toBe(200);
  const first = await readFixtureTask(db, task.id);
  const before = (first.properties as Record<string, unknown>)
    .incident_audit_logs as unknown[];
  expect(
    (await request.post(endpoint, { data: { nextReport: report } })).status()
  ).toBe(409);
  expect(
    (await request.patch(endpoint, { data: { changes: {} } })).status()
  ).toBe(200);
  const same = await readFixtureTask(db, task.id);
  expect(
    (same.properties as Record<string, unknown>).incident_audit_logs
  ).toEqual(before);
  expect(
    (
      await request.patch(endpoint, {
        data: { changes: { Status: 'active', AssetName: '' } },
      })
    ).status()
  ).toBe(200);
  const updated = await readFixtureTask(db, task.id);
  const properties = updated.properties as Record<string, unknown>;
  const logs = properties.incident_audit_logs as {
    event: string;
    actor: { id: string };
    diff: { field: string; prevValue: string; nextValue: string } | null;
  }[];
  expect(logs.slice(-2)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        actor: expect.objectContaining({ id: state.users.member.id }),
        diff: { field: 'Status', prevValue: 'pending', nextValue: 'active' },
      }),
      expect.objectContaining({
        diff: {
          field: 'AssetName',
          prevValue: 'Customer portal',
          nextValue: '',
        },
      }),
    ])
  );
  expect(properties.incident_report).toEqual({
    ...report,
    Status: 'active',
    AssetName: undefined,
  });
  for (const changes of [
    { CrossBorderImpact: true },
    { DateOfDetection: '2999-01-01' },
    { ReporterId: state.users.outsider.id },
    { Description: '' },
  ]) {
    expect(
      (await request.patch(endpoint, { data: { changes } })).status()
    ).toBe(400);
  }
  expect((await readFixtureTask(db, task.id)).properties).toEqual(properties);
  expect(properties.custom).toEqual({ keep: true });
  expect(properties.csc_controls_mvsp).toEqual(['mvsp-1']);
  expect((await request.delete(endpoint)).status()).toBe(200);
  const deleted = await readFixtureTask(db, task.id);
  expect(
    (deleted.properties as Record<string, unknown>).incident_report
  ).toBeUndefined();
  expect((await request.delete(endpoint)).status()).toBe(200);
  expect((await readFixtureTask(db, task.id)).properties).toEqual(
    deleted.properties
  );
  expect(
    (
      await request.patch(endpoint, {
        data: { changes: { AssetName: 'Cannot create' } },
      })
    ).status()
  ).toBe(404);
  expect((await readFixtureTask(db, task.id)).properties).toEqual(
    deleted.properties
  );
});

test('concurrent incident and RM writes preserve both module records and their audit history', async ({
  request,
}) => {
  const state = readState();
  const task = await createFixtureTask(db, 'Concurrent incident and risk');
  const base = `/api/teams/${state.slug}/tasks/${task.taskNumber}`;
  const risk = [
    {
      Risk: 'Concurrent risk',
      AssetOwner: state.users.member.id,
      Impact: 'Customer data',
      RawProbability: 50,
      RawImpact: 50,
    },
    {
      RiskTreatment: 'mitigate',
      TreatmentCost: '100',
      TreatmentStatus: 50,
      TreatedProbability: 20,
      TreatedImpact: 20,
    },
  ];
  const results = await Promise.all([
    request.post(`${base}/incident`, {
      data: { nextReport: reportFor(state.users.member.id) },
    }),
    request.post(`${base}/rm`, { data: { prevRisk: [], nextRisk: risk } }),
  ]);
  expect(results.map((result) => result.status())).toEqual([200, 200]);
  const persisted = (await readFixtureTask(db, task.id)).properties as Record<
    string,
    unknown
  >;
  expect(persisted.rm_risk).toEqual(risk);
  expect(persisted.incident_report).toEqual(reportFor(state.users.member.id));
  expect(persisted.incident_audit_logs).toEqual([
    expect.objectContaining({ event: 'created' }),
  ]);
  expect(persisted.rm_audit_logs).toEqual([
    expect.objectContaining({ event: 'created' }),
  ]);
});

test('concurrent partial updates preserve disjoint incident fields and audit each committed change', async ({
  request,
}) => {
  const state = readState();
  const task = await createFixtureTask(db, 'Concurrent incident fields');
  const endpoint = `/api/teams/${state.slug}/tasks/${task.taskNumber}/incident`;
  const report = {
    ...reportFor(state.users.member.id),
    CrossBorderImpact: true,
    CrossBorderImpactDetails: 'Two countries',
  };
  const creations = await Promise.all([
    request.post(endpoint, { data: { nextReport: report } }),
    request.post(endpoint, { data: { nextReport: report } }),
  ]);
  expect(creations.map((result) => result.status()).sort()).toEqual([200, 409]);
  const updates = await Promise.all([
    request.patch(endpoint, {
      data: { changes: { AssetName: 'Concurrent asset' } },
    }),
    request.patch(endpoint, { data: { changes: { Severity: 'critical' } } }),
  ]);
  expect(updates.map((result) => result.status())).toEqual([200, 200]);
  const persisted = (await readFixtureTask(db, task.id)).properties;
  expect(persisted.incident_report).toEqual({
    ...report,
    AssetName: 'Concurrent asset',
    Severity: 'critical',
  });
  expect(persisted.incident_audit_logs).toHaveLength(3);
  expect(persisted.incident_audit_logs).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        diff: {
          field: 'AssetName',
          prevValue: report.AssetName,
          nextValue: 'Concurrent asset',
        },
      }),
      expect.objectContaining({
        diff: { field: 'Severity', prevValue: 'high', nextValue: 'critical' },
      }),
    ])
  );
});
