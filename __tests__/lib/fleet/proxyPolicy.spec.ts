import {
  resolveFleetProxyPolicy,
  roleCanAccessFleetRoute,
} from '@/lib/fleet/proxyPolicy';

describe('Fleet proxy policy', () => {
  it('maps node reads to the node permission', () => {
    expect(
      resolveFleetProxyPolicy(
        ['v1', 'manager', 'team-1', 'nodes', 'active'],
        'GET'
      )
    ).toEqual({
      action: 'read',
      operation: 'read',
      endpoint: '/manager/team-1/nodes/active',
      resource: 'team_fleet_node',
      teamId: 'team-1',
      version: 'v1',
    });
  });

  it('allows the full node status pagination route', () => {
    expect(
      resolveFleetProxyPolicy(
        ['v1', 'manager', 'team-1', 'nodes', 'active', '2', '50'],
        'GET'
      )
    ).toEqual(
      expect.objectContaining({
        endpoint: '/manager/team-1/nodes/active/2/50',
        resource: 'team_fleet_node',
      })
    );
  });

  it('maps distributor mutations to query permissions', () => {
    expect(
      resolveFleetProxyPolicy(
        ['v1', 'manager', 'team-1', 'queries', 'distributed', 'add'],
        'POST'
      )
    ).toEqual(
      expect.objectContaining({
        action: 'create',
        operation: 'execute',
        resource: 'team_fleet_query',
      })
    );
  });

  it('classifies ordinary mutations as writes', () => {
    expect(
      resolveFleetProxyPolicy(
        ['v1', 'manager', 'team-1', 'query', 'add'],
        'POST'
      )
    ).toEqual(expect.objectContaining({ operation: 'write' }));
  });

  it('rejects non-manager, unsupported version, and mismatched methods', () => {
    expect(
      resolveFleetProxyPolicy(['v1', 'account', 'access', 'extra'], 'POST')
    ).toBeNull();
    expect(
      resolveFleetProxyPolicy(['v2', 'manager', 'team-1', 'nodes'], 'GET')
    ).toBeNull();
    expect(
      resolveFleetProxyPolicy(['v1', 'manager', 'team-1', 'queries'], 'DELETE')
    ).toBeNull();
  });

  it('uses the platform role permissions for proxy access', () => {
    const nodeRead = resolveFleetProxyPolicy(
      ['v1', 'manager', 'team-1', 'nodes'],
      'GET'
    );
    const queryRead = resolveFleetProxyPolicy(
      ['v1', 'manager', 'team-1', 'queries'],
      'GET'
    );

    expect(nodeRead).not.toBeNull();
    expect(queryRead).not.toBeNull();
    expect(roleCanAccessFleetRoute('MEMBER', nodeRead!)).toBe(true);
    expect(roleCanAccessFleetRoute('AUDITOR', nodeRead!)).toBe(true);
    expect(roleCanAccessFleetRoute('MEMBER', queryRead!)).toBe(false);
    expect(roleCanAccessFleetRoute('OWNER', queryRead!)).toBe(true);
  });
});
