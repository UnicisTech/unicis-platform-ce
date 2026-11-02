import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Stepper } from '@/components/shadcn/ui/stepper';

describe('shared stepper accessibility', () => {
  it('preserves noninteractive rendering when navigation is not supplied', () => {
    render(<Stepper steps={['Details', 'Response']} currentStep={0} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Details' })
    ).toHaveAttribute('aria-valuenow', '1');
  });

  it('exposes named navigation buttons, current step and disabled destinations', () => {
    const navigate = jest.fn();
    render(
      <Stepper
        steps={['Details', 'Response', 'Legal']}
        currentStep={0}
        onStepChange={navigate}
        isStepDisabled={(step) => step === 2}
      />
    );
    expect(screen.getByRole('button', { name: 'Details' })).toHaveAttribute(
      'aria-current',
      'step'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Response' }));
    expect(navigate).toHaveBeenCalledWith(1);
    const disabled = screen.getByRole('button', { name: 'Legal' });
    expect(disabled).toBeDisabled();
    fireEvent.click(disabled);
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
