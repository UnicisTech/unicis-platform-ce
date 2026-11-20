import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, afterEach, beforeEach, describe, it } from 'node:test';
import { prisma } from '@/lib/prisma';
import { createLicenseCipher } from '@/lib/licensing/encryption';
import { createLicenseVerifier } from '@/lib/licensing/verification';
import { createLicenseStore } from '@/models/license';
import { addTeamMember, setCscIso, getCscIso } from '@/models/team';
import {
  updateTeamMemberRole,
  ensureTeamMember,
  upsertTeamMemberInTransaction,
} from '@/models/membership';
import { createInvitation, acceptTeamInvitation } from '@/models/invitation';
import {
  getTeamUsage,
  runTeamQuotaMutation,
  TeamQuotaError,
} from '@/lib/licensing/quotas';
import { signingFixture, TEST_KEY } from '../../__tests__/helpers/licensing';
import env from '@/lib/env';
import type { Role } from '@/generated/client';
const url = process.env.LICENSEGATE_TEST_DATABASE_URL;
if (
  !url ||
  url !== process.env.DATABASE_URL ||
  new URL(url).hostname !== '127.0.0.1' ||
  !/^\/licensegate_test_[a-z0-9_]+$/.test(new URL(url).pathname)
)
  throw new Error(
    'Quota licensing tests require matching disposable local database URLs'
  );
const fixture = signingFixture();
env.matomo.enabled = false;
const encryptionKey = randomBytes(32).toString('base64');
Object.assign(process.env, {
  DEPLOYMENT_MODE: 'saas',
  LICENSEGATE_ALLOW_NETWORK: 'false',
  LICENSEGATE_BASE_URL: fixture.config.issuer,
  LICENSEGATE_ISSUER: fixture.config.issuer,
  LICENSEGATE_USER_ID: fixture.config.accountId,
  LICENSEGATE_PUBLIC_KEYS: JSON.stringify(fixture.config.publicKeys),
  LICENSE_ENCRYPTION_KEY: encryptionKey,
  LICENSE_ENCRYPTION_KEY_ID: 'quota-test',
  LICENSE_ENCRYPTION_PREVIOUS_KEYS: '{}',
  LICENSE_CHECK_INTERVAL_MIN: '60',
  LICENSE_GRACE_HOURS: '72',
});
const verifier = createLicenseVerifier(fixture.config);
const store = createLicenseStore({
  verifier,
  cipher: createLicenseCipher({
    activeKeyId: 'quota-test',
    keys: { 'quota-test': encryptionKey },
  }),
});
let teamId: string, userId: string;
const signed = async (
  tier: 'PREMIUM' | 'ULTIMATE',
  lifetime = 3600,
  revision = 1
) => {
  const now = Date.now(),
    seconds = Math.floor(now / 1000);
  const claims = fixture.online({
    iat: seconds,
    exp: seconds + lifetime,
    jti: randomUUID(),
    request: { teamId, hostingType: 'saas' },
    license: {
      ...fixture.license,
      id: teamId,
      teamId,
      tier,
      revision,
      expiresAt: seconds + lifetime,
    },
  });
  const result = verifier.verifyOnline(fixture.token(claims), {
    teamId,
    hostingType: 'saas',
    licenseKey: TEST_KEY,
    nonce: claims.nonce,
    startedAtMs: now,
    nowMs: now,
  });
  assert.equal(result.kind, 'valid');
  await store.save({ teamId, grant: result.grant, licenseKey: TEST_KEY });
  return (seconds + lifetime) * 1000;
};

let fixtureUsers: string[] = [];
let fixtureTeams: string[] = [];
const newUsers = async (count = 1) => {
  const data = Array.from({ length: count }, () => {
    const id = randomUUID();
    return {
      id,
      name: 'Disposable quota fixture',
      email: `${id}@quota-license.example.invalid`,
    };
  });
  await prisma.user.createMany({ data });
  fixtureUsers.push(...data.map((user) => user.id));
  return data;
};
const seedMembers = async (count: number, role: Role = 'MEMBER') => {
  const users = await newUsers(count);
  await prisma.teamMember.createMany({
    data: users.map((user) => ({ teamId, userId: user.id, role })),
  });
  return users;
};
const invite = (email: string, role: Role = 'MEMBER') =>
  createInvitation({ teamId, invitedBy: userId, email, role });
const accept = (token: string, id: string, teamSlug = teamId) =>
  acceptTeamInvitation({ token, userId: id, teamSlug });
const usage = () =>
  runTeamQuotaMutation((tx) => getTeamUsage(tx, teamId, new Date()));
const assertOneSuccess = (results: PromiseSettledResult<unknown>[]) => {
  assert.equal(
    results.filter((result) => result.status === 'fulfilled').length,
    1
  );
  const failed = results.find((result) => result.status === 'rejected');
  assert.ok(failed && failed.status === 'rejected');
  assert.ok(
    failed.reason instanceof TeamQuotaError,
    JSON.stringify({
      name: failed.reason?.name,
      code: failed.reason?.code,
      status: failed.reason?.status,
      message: failed.reason?.message,
      meta: failed.reason?.meta,
      cause: failed.reason?.cause,
    })
  );
};

/** Test-only delay forces the quota reads of competing requests to overlap. */
const withOverlappingMemberWrites = async (operation: () => Promise<void>) => {
  await prisma.$executeRaw`CREATE FUNCTION quota_test_pause_member_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(0.05); RETURN NEW; END $$`;
  await prisma.$executeRaw`CREATE TRIGGER quota_test_pause_member_write BEFORE INSERT OR UPDATE ON "TeamMember" FOR EACH ROW EXECUTE FUNCTION quota_test_pause_member_write()`;
  try {
    await operation();
  } finally {
    await prisma.$executeRaw`DROP TRIGGER quota_test_pause_member_write ON "TeamMember"`;
    await prisma.$executeRaw`DROP FUNCTION quota_test_pause_member_write()`;
  }
};

describe('Per-team quotas over actual signed state and PostgreSQL serialization', () => {
  beforeEach(async () => {
    fixtureUsers = [];
    fixtureTeams = [];
    const [owner] = await newUsers();
    userId = owner.id;
    teamId = randomUUID();
    fixtureTeams.push(teamId);
    await prisma.team.create({
      data: {
        id: teamId,
        slug: teamId,
        name: 'Disposable quota fixture',
        subscription: {
          create: {
            userEmail: owner.email,
            plan: 'ULTIMATE',
            status: 'ACTIVE',
          },
        },
      },
    });
    await addTeamMember(teamId, userId, 'ADMIN');
  });
  afterEach(async () => {
    await prisma.team.deleteMany({ where: { id: { in: fixtureTeams } } });
    await prisma.user.deleteMany({ where: { id: { in: fixtureUsers } } });
  });
  after(async () => {
    await prisma.$disconnect();
  });

  it('uses Community limits despite active Ultimate billing and permits the first team administrator', async () => {
    await seedMembers(8);
    const [last, extra] = await newUsers(2);
    await addTeamMember(teamId, last.id, 'AUDITOR');
    await assert.rejects(addTeamMember(teamId, extra.id, 'MEMBER'), {
      code: 'TEAM_QUOTA_EXCEEDED',
      quota: 'maxUsers',
      limit: 10,
    });
    assert.equal((await usage()).members, 10);
  });
  it('serializes competing additions for the last member slot', async () => {
    await seedMembers(8);
    const [a, b] = await newUsers(2);
    await withOverlappingMemberWrites(async () =>
      assertOneSuccess(
        await Promise.allSettled([
          addTeamMember(teamId, a.id, 'MEMBER'),
          addTeamMember(teamId, b.id, 'MEMBER'),
        ])
      )
    );
    assert.equal((await usage()).members, 10);
  });
  it('serializes invitations against direct additions for the same last slot', async () => {
    await seedMembers(8);
    const [a, b] = await newUsers(2);
    await withOverlappingMemberWrites(async () =>
      assertOneSuccess(
        await Promise.allSettled([
          invite(a.email),
          addTeamMember(teamId, b.id, 'MEMBER'),
        ])
      )
    );
    const state = await usage();
    assert.equal(state.members + state.reservedMembers, 10);
  });
  it('reserves an invited seat and atomically converts it into membership at the cap', async () => {
    await seedMembers(8);
    const [invited, other] = await newUsers(2);
    const invitation = await invite(invited.email);
    await assert.rejects(addTeamMember(teamId, other.id, 'MEMBER'), {
      quota: 'maxUsers',
    });
    const result = await accept(invitation.token, invited.id);
    assert.equal(result.member.userId, invited.id);
    assert.equal(await prisma.invitation.count({ where: { teamId } }), 0);
    assert.deepEqual(await usage(), {
      members: 10,
      admins: 1,
      reservedMembers: 0,
      reservedAdmins: 0,
    });
  });
  it('keeps repeat provisioning idempotent and credits matching reservations', async () => {
    await seedMembers(8);
    const [invited] = await newUsers();
    const invitation = await invite(invited.email);
    const member = await addTeamMember(teamId, invited.id, 'MEMBER');
    assert.equal(
      (await addTeamMember(teamId, invited.id, 'MEMBER')).id,
      member.id
    );
    assert.equal((await usage()).reservedMembers, 0);
    await accept(invitation.token, invited.id);
    assert.equal((await usage()).members, 10);
  });
  it('does not reserve expired invitations and can replace their token', async () => {
    await seedMembers(8);
    const [invited] = await newUsers();
    const old = await invite(invited.email);
    await prisma.invitation.update({
      where: { id: old.id },
      data: { expires: new Date(Date.now() - 1000) },
    });
    assert.equal((await usage()).reservedMembers, 0);
    const replacement = await invite(invited.email.toUpperCase());
    assert.notEqual(replacement.token, old.token);
    assert.equal(await prisma.invitation.count({ where: { teamId } }), 1);
    await assert.rejects(accept(old.token, invited.id), { status: 404 });
    await accept(replacement.token, invited.id);
    assert.equal((await usage()).members, 10);
  });
  it('rejects duplicate active reservations without emitting another token', async () => {
    const [invited] = await newUsers();
    await invite(invited.email);
    await assert.rejects(invite(invited.email.toUpperCase()), { status: 400 });
    assert.equal((await usage()).reservedMembers, 1);
  });
  it('does not let invitations reserve an extra seat for an existing member', async () => {
    await assert.rejects(
      invite(
        (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).email
      ),
      { status: 400 }
    );
    assert.equal(await prisma.invitation.count({ where: { teamId } }), 0);
  });
  it('rechecks acceptance after downgrade and leaves both token and existing memberships intact on denial', async () => {
    await signed('PREMIUM');
    await seedMembers(10);
    const [invited] = await newUsers();
    const invitation = await invite(invited.email);
    await prisma.teamLicense.update({
      where: { teamId },
      data: { lastAuthoritativeStatus: 'REVOKED' },
    });
    await assert.rejects(accept(invitation.token, invited.id), {
      quota: 'maxUsers',
    });
    assert.equal((await usage()).members, 11);
    assert.equal(
      await prisma.invitation.count({ where: { id: invitation.id } }),
      1
    );
    assert.equal(
      await prisma.teamMember.count({ where: { teamId, userId: invited.id } }),
      0
    );
  });
  it('retains over-limit users/roles, permits no-ops and reductions, and blocks new growth', async () => {
    await signed('PREMIUM');
    const extra = await seedMembers(10);
    await updateTeamMemberRole(teamId, extra[0].id, 'OWNER');
    await prisma.teamLicense.update({
      where: { teamId },
      data: { lastAuthoritativeStatus: 'REVOKED' },
    });
    await addTeamMember(teamId, extra[0].id, 'OWNER');
    await updateTeamMemberRole(teamId, extra[0].id, 'ADMIN');
    await updateTeamMemberRole(teamId, extra[0].id, 'MEMBER');
    const [more] = await newUsers();
    await assert.rejects(addTeamMember(teamId, more.id, 'MEMBER'), {
      quota: 'maxUsers',
    });
    assert.equal((await usage()).members, 11);
    assert.equal((await usage()).admins, 1);
  });
  it('counts OWNER and ADMIN together and protects concurrent promotions', async () => {
    await signed('PREMIUM');
    const admins = await seedMembers(3, 'OWNER');
    const [a, b] = await seedMembers(2);
    assert.equal((await usage()).admins, 4);
    await withOverlappingMemberWrites(async () =>
      assertOneSuccess(
        await Promise.allSettled([
          updateTeamMemberRole(teamId, a.id, 'ADMIN'),
          updateTeamMemberRole(teamId, b.id, 'OWNER'),
        ])
      )
    );
    assert.equal((await usage()).admins, 5);
    await updateTeamMemberRole(teamId, admins[0].id, 'ADMIN');
    assert.equal((await usage()).admins, 5);
  });
  it('does not count ordinary invitations as administrator reservations', async () => {
    await signed('PREMIUM');
    const pending = await newUsers(5);
    for (const user of pending.slice(0, 4)) await invite(user.email);
    await invite(pending[4].email, 'OWNER');
    assert.deepEqual(await usage(), {
      members: 1,
      admins: 1,
      reservedMembers: 5,
      reservedAdmins: 1,
    });
  });
  it('retains a privileged reservation after lower-role automatic provisioning and consumes it at promotion', async () => {
    await signed('PREMIUM');
    await seedMembers(3, 'ADMIN');
    const [invited] = await newUsers();
    const invitation = await invite(invited.email, 'OWNER');
    await addTeamMember(teamId, invited.id, 'MEMBER');
    assert.equal((await usage()).reservedAdmins, 1);
    await accept(invitation.token, invited.id);
    assert.equal((await usage()).admins, 5);
    assert.equal((await usage()).reservedAdmins, 0);
  });
  it('prevents a direct promotion from stealing an already-reserved administrator slot', async () => {
    await signed('PREMIUM');
    await seedMembers(3, 'ADMIN');
    const [pending, member] = await newUsers(2);
    await addTeamMember(teamId, member.id, 'MEMBER');
    await invite(pending.email, 'ADMIN');
    await assert.rejects(updateTeamMemberRole(teamId, member.id, 'OWNER'), {
      quota: 'maxAdmins',
    });
    assert.equal((await usage()).admins, 4);
  });
  it('enforces the signed Premium boundary and observes renewed Ultimate limits', async () => {
    await signed('PREMIUM');
    await seedMembers(149);
    const [extra] = await newUsers();
    await assert.rejects(addTeamMember(teamId, extra.id, 'MEMBER'), {
      quota: 'maxUsers',
      limit: 150,
    });
    await signed('ULTIMATE', 3600, 2);
    await addTeamMember(teamId, extra.id, 'MEMBER');
    assert.equal((await usage()).members, 151);
  });
  it('falls back to Community quotas on damaged proof, while existing SSO sign-in retains its role', async () => {
    await signed('PREMIUM');
    const admins = await seedMembers(1, 'OWNER');
    await prisma.teamLicense.update({
      where: { teamId },
      data: { verifiedToken: 'TEST_ONLY_DAMAGED_QUOTA_PROOF' },
    });
    const same = await ensureTeamMember(teamId, admins[0].id, 'MEMBER');
    assert.equal(same.role, 'OWNER');
    await assert.rejects(invite((await newUsers())[0].email, 'ADMIN'), {
      quota: 'maxAdmins',
      limit: 1,
    });
  });
  it('keeps identity, team, expiry and single-use checks inside invitation consumption', async () => {
    const [invited, other] = await newUsers(2);
    const invitation = await invite(invited.email);
    await assert.rejects(accept(invitation.token, other.id), { status: 400 });
    await assert.rejects(accept(invitation.token, invited.id, 'other-team'), {
      status: 404,
    });
    await prisma.invitation.update({
      where: { id: invitation.id },
      data: { expires: new Date(0) },
    });
    await assert.rejects(accept(invitation.token, invited.id), { status: 400 });
    assert.equal(
      await prisma.invitation.count({ where: { id: invitation.id } }),
      1
    );
    const fresh = await invite(invited.email);
    await accept(fresh.token, invited.id);
    await assert.rejects(accept(fresh.token, invited.id), { status: 404 });
  });
  it('counts the same user separately in each team', async () => {
    await seedMembers(9);
    const otherTeam = randomUUID();
    fixtureTeams.push(otherTeam);
    await prisma.team.create({
      data: {
        id: otherTeam,
        slug: otherTeam,
        name: 'Other disposable quota team',
      },
    });
    await addTeamMember(otherTeam, userId, 'OWNER');
    const user = (await newUsers())[0];
    await addTeamMember(otherTeam, user.id, 'MEMBER');
    await assert.rejects(addTeamMember(teamId, user.id, 'MEMBER'), {
      quota: 'maxUsers',
    });
    assert.equal(
      await prisma.teamMember.count({ where: { teamId: otherTeam } }),
      2
    );
  });
  it('rejects role changes for a member outside the target team without creating one', async () => {
    const user = (await newUsers())[0];
    await assert.rejects(updateTeamMemberRole(teamId, user.id, 'ADMIN'), {
      status: 404,
    });
    assert.equal((await usage()).members, 1);
  });
  it('serializes concurrent framework selection and preserves unrelated properties', async () => {
    await signed('PREMIUM');
    await prisma.team.update({
      where: { id: teamId },
      data: {
        properties: {
          custom: 'preserved',
          csc_iso: ['mvsp', 'iso-2022', 'soc2v2'],
        },
      },
    });
    const results = await Promise.allSettled([
      setCscIso({ slug: teamId, iso: ['mvsp', 'iso-2022'] }),
      setCscIso({ slug: teamId, iso: ['mvsp', 'iso-2022', 'soc2v2'] }),
    ]);
    assert.ok(results.some((result) => result.status === 'fulfilled'));
    const final = await getCscIso({ slug: teamId });
    assert.ok(final.length <= 3);
    assert.equal(
      (await prisma.team.findUniqueOrThrow({ where: { id: teamId } }))
        .properties?.['custom'],
      'preserved'
    );
    if (final.includes('soc2v2')) {
      await setCscIso({ slug: teamId, iso: ['mvsp', 'iso-2022'] });
    }
    await assert.rejects(
      setCscIso({ slug: teamId, iso: ['mvsp', 'iso-2022', 'soc2v2'] }),
      { code: 'LICENSE_REQUIRED' }
    );
  });
  it('credits only the real matching reservation when legacy case-variant accounts exist', async () => {
    await signed('PREMIUM');
    await seedMembers(2, 'ADMIN');
    const [invited, other] = await newUsers(2);
    await invite(invited.email, 'ADMIN');
    const id = randomUUID();
    fixtureUsers.push(id);
    await prisma.user.create({
      data: {
        id,
        name: 'Legacy casing fixture',
        email: invited.email.toUpperCase(),
      },
    });
    await addTeamMember(teamId, id, 'ADMIN');
    await invite(other.email, 'ADMIN');
    await assert.rejects(addTeamMember(teamId, invited.id, 'ADMIN'), {
      quota: 'maxAdmins',
    });
    assert.equal((await usage()).admins, 4);
    assert.equal((await usage()).reservedAdmins, 1);
  });
  it('keeps simultaneous provisioning of the same identity idempotent', async () => {
    await seedMembers(8);
    const user = (await newUsers())[0];
    await withOverlappingMemberWrites(async () => {
      const result = await Promise.all([
        addTeamMember(teamId, user.id, 'MEMBER'),
        addTeamMember(teamId, user.id, 'MEMBER'),
      ]);
      assert.equal(result[0].id, result[1].id);
    });
    assert.equal((await usage()).members, 10);
  });
  it('reads uncommitted license changes through the same quota transaction and rolls back denial', async () => {
    await signed('PREMIUM');
    await seedMembers(9);
    const user = (await newUsers())[0];
    await assert.rejects(
      runTeamQuotaMutation(async (tx) => {
        await tx.teamLicense.update({
          where: { teamId },
          data: { lastAuthoritativeStatus: 'REVOKED' },
        });
        return upsertTeamMemberInTransaction(tx, teamId, user.id, 'MEMBER');
      }),
      { quota: 'maxUsers', limit: 10 }
    );
    assert.equal(
      (await prisma.teamLicense.findUniqueOrThrow({ where: { teamId } }))
        .lastAuthoritativeStatus,
      'VERIFIED'
    );
    assert.equal((await usage()).members, 10);
  });
  it('rejects an expired signed tier at actual member admission without a worker', async () => {
    const expires = await signed('PREMIUM', 3);
    await seedMembers(9);
    const extra = (await newUsers())[0];
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, expires - Date.now() + 25))
    );
    await assert.rejects(addTeamMember(teamId, extra.id, 'MEMBER'), {
      quota: 'maxUsers',
      limit: 10,
    });
  });
  it('rejects framework increases over the signed cap inside the mutation itself', async () => {
    await signed('PREMIUM');
    await assert.rejects(
      setCscIso({
        slug: teamId,
        iso: ['mvsp', 'gdpr', 'iso-2013', 'iso-2022'],
      }),
      { code: 'FRAMEWORK_LIMIT' }
    );
    await setCscIso({ slug: teamId, iso: ['mvsp', 'gdpr', 'iso-2022'] });
    await prisma.teamLicense.delete({ where: { teamId } });
    await setCscIso({ slug: teamId, iso: ['mvsp', 'iso-2022'] });
    await setCscIso({ slug: teamId, iso: ['mvsp'] });
    assert.deepEqual(await getCscIso({ slug: teamId }), ['mvsp']);
  });
});
