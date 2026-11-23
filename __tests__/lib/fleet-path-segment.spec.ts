import { fleetPathSegment } from '@/lib/fleet/path-segment';

describe('fleetPathSegment', () => {
  it('keeps ordinary identifiers', () => {
    expect(fleetPathSegment('3f2b8f0e-7c1d-4a52-9f8e-1d2c3b4a5e6f')).toBe(
      '3f2b8f0e-7c1d-4a52-9f8e-1d2c3b4a5e6f'
    );
    expect(fleetPathSegment(42)).toBe('42');
  });

  it('encodes characters that could change the request path', () => {
    expect(fleetPathSegment('a/b?x=1#y')).toBe('a%2Fb%3Fx%3D1%23y');
    expect(fleetPathSegment('../admin')).toBe('..%2Fadmin');
  });

  it.each(['', '.', '..'])('refuses %p', (value) => {
    expect(() => fleetPathSegment(value)).toThrow('Invalid Fleet identifier');
  });
});
