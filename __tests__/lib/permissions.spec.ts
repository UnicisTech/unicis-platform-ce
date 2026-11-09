import { isAllowed, permissions, type RoleType } from '@/lib/permissions';

describe('permissions', () => {
  it('allows auditors to comment on tasks without allowing task updates', () => {
    const taskPermission = permissions.AUDITOR.find(
      ({ resource }) => resource === 'task'
    );

    expect(taskPermission?.actions).toContain('read');
    expect(taskPermission?.actions).toContain('comment');
    expect(taskPermission?.actions).not.toContain('update');
    expect(isAllowed('AUDITOR', 'task', 'comment')).toBe(true);
    expect(isAllowed('AUDITOR', 'task', 'update')).toBe(false);
  });

  it('preserves wildcard permissions and rejects unknown roles', () => {
    expect(isAllowed('ADMIN', 'team_member', 'update')).toBe(true);
    expect(isAllowed('__proto__' as RoleType, 'task', 'update')).toBe(false);
    expect(isAllowed('unknown' as RoleType, 'task', 'read')).toBe(false);
  });
});
