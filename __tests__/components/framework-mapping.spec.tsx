import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ControlMappingDrawer from '@/components/interfaces/csc/ControlMappingDrawer';
import type { Task, ISO } from 'types';

jest.mock('next-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
jest.mock('next/router', () => ({
  useRouter: () => ({ query: { slug: 'team-a' } }),
}));
jest.mock('../../hooks/useControlGuidance', () => ({
  __esModule: true,
  default: () => ({ guidance: null }),
}));
jest.mock('../../lib/csc/framework-mappings', () => ({}));
jest.mock('../../lib/csc/framework-mapping-utils', () => ({
  getFrameworkMappings: () => ({
    relationship: 'equivalent',
    mappings: { gdpr: ['base-target'], 'iso-2022': ['paid-target'] },
  }),
}));
jest.mock('../../components/shadcn/ui/drawer', () => {
  function Container({ children }: { children: React.ReactNode }) {
    return <div>{children}</div>;
  }
  return {
    Drawer: Container,
    DrawerContent: Container,
    DrawerDescription: Container,
    DrawerHeader: Container,
    DrawerTitle: Container,
  };
});

const onBulkLinkMapped = jest.fn();
const props = {
  isOpen: true,
  onClose: jest.fn(),
  controlId: 'source-control',
  controlCode: 'BASE-1',
  controlTitle: 'Existing control',
  currentFramework: 'mvsp' as ISO,
  enabledFrameworks: ['mvsp', 'gdpr', 'iso-2022'] as ISO[],
  tasks: [
    {
      id: 1,
      taskNumber: 1,
      title: 'Existing task',
      properties: { csc_controls_mvsp: ['source-control'] },
    },
  ] as unknown as Task[],
  onLinkTask: jest.fn(),
  onBulkLinkMapped,
  canWriteFramework: (iso: ISO) => iso !== 'iso-2022',
};
beforeEach(() => jest.clearAllMocks());
it('keeps mappings visible but copies only to writable target frameworks', async () => {
  render(<ControlMappingDrawer {...props} />);
  expect(
    screen.getByText('csc/iso-2022:controls.paid-target.control')
  ).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: 'csc-mapping.drawer.link-all-mapped' })
  );
  await waitFor(() =>
    expect(onBulkLinkMapped).toHaveBeenCalledWith(
      [1],
      [{ controlId: 'base-target', framework: 'gdpr' }],
      'source-control'
    )
  );
});
it('removes mapping actions after losing all target access while keeping read content', () => {
  const { rerender } = render(<ControlMappingDrawer {...props} />);
  expect(
    screen.getByRole('button', { name: 'csc-mapping.drawer.link-all-mapped' })
  ).toBeTruthy();
  rerender(<ControlMappingDrawer {...props} canWriteFramework={() => false} />);
  expect(
    screen.queryByRole('button', { name: 'csc-mapping.drawer.link-all-mapped' })
  ).toBeNull();
  expect(
    screen.getByText('csc/iso-2022:controls.paid-target.control')
  ).toBeTruthy();
  expect(onBulkLinkMapped).not.toHaveBeenCalled();
});
it('preserves read-only role behavior even with a paid license', () => {
  render(
    <ControlMappingDrawer {...props} readOnly canWriteFramework={() => true} />
  );
  expect(
    screen.queryByRole('button', { name: 'csc-mapping.drawer.link-all-mapped' })
  ).toBeNull();
  expect(onBulkLinkMapped).not.toHaveBeenCalled();
});
