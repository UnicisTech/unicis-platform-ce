/** @jest-environment node */
import { MatomoCategory, MatomoEvent } from '@/lib/matomo/events';

describe('Matomo event taxonomy', () => {
  const events = Object.values(MatomoEvent);

  it('keeps every Action globally unique so each can become a Goal', () => {
    const actions = events.map((e) => e.action);
    expect(new Set(actions).size).toBe(actions.length);
  });

  it('puts Policy Hub and Compliance Portal events in their own categories', () => {
    const inCategory = (c: string) =>
      events.filter((e) => e.category === c).map((e) => e.action);
    expect(inCategory(MatomoCategory.PolicyHub)).toEqual(
      expect.arrayContaining([
        'Policy-Doc-Created',
        'Policy-Revision-Published',
        'Policy-Acknowledged',
      ])
    );
    expect(inCategory(MatomoCategory.CompliancePortal)).toEqual(
      expect.arrayContaining(['Portal-Enabled', 'Portal-Disabled'])
    );
  });
});
