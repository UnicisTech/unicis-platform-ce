import { Pool } from 'pg';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { encode } from 'next-auth/jwt';
import { signingFixture } from '../../../__tests__/helpers/licensing';

export function assertTestDatabase(
  value: string | undefined
): asserts value is string {
  if (!value)
    throw new Error(
      'Set INCIDENT_E2E_DATABASE_URL to a disposable local PostgreSQL database named unicis_incident_e2e_*'
    );
  const url = new URL(value);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !/^\/unicis_incident_e2e_[a-z0-9_]+$/.test(url.pathname)
  )
    throw new Error(
      'Refusing incident E2E setup outside a disposable local unicis_incident_e2e_* database'
    );
}

export const statePath = (name: string) =>
  path.join(process.env.INCIDENT_E2E_STATE_DIR!, name);
export type IncidentState = {
  slug: string;
  teamId: string;
  otherSlug: string;
  users: Record<
    'owner' | 'admin' | 'member' | 'auditor' | 'outsider',
    { id: string; name: string; email: string }
  >;
  apiKey: string;
};
export const readState = (): IncidentState =>
  JSON.parse(readFileSync(statePath('fixtures.json'), 'utf8'));
export const createDatabaseClient = () => {
  const value = process.env.INCIDENT_E2E_DATABASE_URL;
  assertTestDatabase(value);
  return new Pool({ connectionString: value, max: 3 });
};

async function provisionFixtureLicense(teamId: string) {
  const { config, header, license, offline, token } = signingFixture();
  Object.assign(process.env, {
    DEPLOYMENT_MODE: 'selfhosted',
    LICENSEGATE_ALLOW_NETWORK: 'false',
    LICENSEGATE_ISSUER: config.issuer,
    LICENSEGATE_USER_ID: config.accountId,
    LICENSEGATE_PUBLIC_KEYS: JSON.stringify(config.publicKeys),
    LICENSE_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    LICENSE_ENCRYPTION_KEY_ID: 'incident-e2e',
    LICENSE_ENCRYPTION_PREVIOUS_KEYS: '{}',
  });
  const issuedAt = Math.floor(Date.now() / 1000);
  const proof = token(
    offline({
      iat: issuedAt,
      exp: issuedAt + 3600,
      license: {
        ...license,
        teamId,
        hostingType: 'selfhosted',
        expiresAt: issuedAt + 7200,
      },
    }),
    { header: { ...header, typ: 'unicis-license-offline+jwt' } }
  );
  const { getLicenseRuntime } = await import('@/lib/licensing/runtime');
  const result = await getLicenseRuntime().importOffline(teamId, proof);
  if (result.kind !== 'updated') {
    throw new Error(`Incident fixture license import failed (${result.kind})`);
  }
}

export async function initializeFixtures() {
  const db = createDatabaseClient();
  const suffix = randomBytes(5).toString('hex');
  const users = {} as IncidentState['users'];
  try {
    for (const role of [
      'owner',
      'admin',
      'member',
      'auditor',
      'outsider',
    ] as const) {
      const name = `Incident ${role[0].toUpperCase()}${role.slice(1)}`;
      users[role] = (
        await db.query(
          'INSERT INTO "User" (id, name, email, "emailVerified") VALUES ($1, $2, $3, NOW()) RETURNING id, name, email',
          [randomUUID(), name, `${role}-${suffix}@incident.example.test`]
        )
      ).rows[0];
    }
    const team = (
      await db.query(
        'INSERT INTO "Team" (id, name, slug, "taskIndex", properties) VALUES ($1, $2, $3, 1000, $4) RETURNING id, slug',
        [
          randomUUID(),
          'Incident E2E',
          `incident-e2e-${suffix}`,
          JSON.stringify({ csc_iso: ['mvsp'] }),
        ]
      )
    ).rows[0];
    await provisionFixtureLicense(team.id);
    for (const role of ['owner', 'admin', 'member', 'auditor'] as const)
      await db.query(
        'INSERT INTO "TeamMember" (id, "teamId", "userId", role) VALUES ($1, $2, $3, $4)',
        [randomUUID(), team.id, users[role].id, role.toUpperCase()]
      );
    const other = (
      await db.query(
        'INSERT INTO "Team" (id, name, slug, properties) VALUES ($1, $2, $3, $4) RETURNING id, slug',
        [randomUUID(), 'Other E2E team', `incident-other-${suffix}`, '{}']
      )
    ).rows[0];
    await db.query(
      'INSERT INTO "TeamMember" (id, "teamId", "userId", role) VALUES ($1, $2, $3, $4)',
      [randomUUID(), other.id, users.outsider.id, 'ADMIN']
    );
    const apiKey = randomBytes(24).toString('hex');
    await db.query(
      'INSERT INTO "ApiKey" (id, name, "teamId", "hashedKey") VALUES ($1, $2, $3, $4)',
      [
        randomUUID(),
        'Incident E2E only',
        team.id,
        createHash('sha256').update(apiKey).digest('hex'),
      ]
    );
    const state: IncidentState = {
      slug: team.slug,
      teamId: team.id,
      otherSlug: other.slug,
      users,
      apiKey,
    };
    mkdirSync(process.env.INCIDENT_E2E_STATE_DIR!, { recursive: true });
    writeFileSync(statePath('fixtures.json'), JSON.stringify(state), {
      mode: 0o600,
    });
    const base = new URL(process.env.INCIDENT_E2E_BASE_URL!);
    for (const [role, user] of Object.entries(users)) {
      const token = await encode({
        secret: process.env.NEXTAUTH_SECRET!,
        maxAge: 3600,
        token: { sub: user.id, name: user.name, email: user.email },
      });
      writeFileSync(
        statePath(`${role}.json`),
        JSON.stringify({
          cookies: [
            {
              name: 'next-auth.session-token',
              value: token,
              domain: base.hostname,
              path: '/',
              expires: Math.floor(Date.now() / 1000) + 3600,
              httpOnly: true,
              secure: false,
              sameSite: 'Lax',
            },
          ],
          origins: [],
        }),
        { mode: 0o600 }
      );
    }
  } finally {
    await db.end();
  }
}

export async function createFixtureTask(
  db: Pool,
  title: string,
  properties: Record<string, unknown> = {}
) {
  const state = readState();
  const team = (
    await db.query(
      'UPDATE "Team" SET "taskIndex" = "taskIndex" + 1 WHERE id=$1 RETURNING "taskIndex"',
      [state.teamId]
    )
  ).rows[0];
  return (
    await db.query(
      'INSERT INTO "Task" ("teamId", "authorId", "taskNumber", title, status, description, properties) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
      [
        state.teamId,
        state.users.member.id,
        team.taskIndex,
        title,
        'todo',
        '',
        JSON.stringify(properties),
      ]
    )
  ).rows[0] as {
    id: number;
    taskNumber: number;
    title: string;
    properties: Record<string, unknown>;
  };
}

export async function readFixtureTask(db: Pool, id: number) {
  const row = (await db.query('SELECT * FROM "Task" WHERE id=$1', [id]))
    .rows[0];
  if (!row) throw new Error(`Missing E2E task ${id}`);
  return row as {
    id: number;
    taskNumber: number;
    properties: Record<string, unknown>;
  };
}
export async function addFixtureAttachment(
  db: Pool,
  taskId: number,
  filename: string
) {
  await db.query(
    'INSERT INTO "Attachment" (id, "taskId", filename, "fileData", url) VALUES ($1, $2, $3, $4, $5)',
    [
      randomUUID(),
      taskId,
      filename,
      Buffer.from('E2E evidence'),
      '/e2e-evidence.txt',
    ]
  );
}
export async function countFixtureAttachments(
  db: Pool,
  taskId: number
): Promise<number> {
  return (
    await db.query(
      'SELECT count(*)::int AS count FROM "Attachment" WHERE "taskId"=$1',
      [taskId]
    )
  ).rows[0].count;
}

export const reportFor = (reporterId: string) => ({
  Status: 'pending' as const,
  Classification: 'confidentiality' as const,
  AttackType: 'unauthorised_access' as const,
  Severity: 'high' as const,
  AssetName: 'Customer portal',
  ReporterId: reporterId,
  DateOfDetection: '2026-01-15',
  Description: 'E2E incident description',
  Scope: 'Customer records',
  SuspectedUnlawfulAct: false,
  CrossBorderImpact: false,
});
