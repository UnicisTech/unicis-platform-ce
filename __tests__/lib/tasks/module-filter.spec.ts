import { matchesModuleFilter } from '@/lib/tasks/moduleFilter';

describe('matchesModuleFilter', () => {
  const linked = { id: 1, properties: {} };
  const csc = { id: 2, properties: { csc_controls: ['A.5.1'] } };
  const counts = { '1': 2 };

  it('matches every task when no module is selected', () => {
    expect(matchesModuleFilter(csc, [], counts)).toBe(true);
  });

  it('matches PLM only for tasks with a linked document', () => {
    expect(matchesModuleFilter(linked, ['plm'], counts)).toBe(true);
    expect(matchesModuleFilter(csc, ['plm'], counts)).toBe(false);
  });

  it('matches any of the selected modules', () => {
    expect(matchesModuleFilter(linked, ['plm', 'csc_controls'], counts)).toBe(
      true
    );
    expect(matchesModuleFilter(csc, ['plm', 'csc_controls'], counts)).toBe(
      true
    );
  });

  it('rejects unknown modules', () => {
    expect(matchesModuleFilter(linked, ['unknown'], counts)).toBe(false);
  });
});
