import { describe, it, expect, vi } from 'vitest';
import { createRef } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Select, type SelectOption } from './Select';

const OPTIONS: SelectOption[] = [
  { value: 'ssh', label: 'SSH' },
  { value: 'sftp', label: 'SFTP' },
  { value: 'rdp', label: 'RDP' },
];

describe('Select', () => {
  it('renders the label and all options', () => {
    render(<Select label="Protocol" options={OPTIONS} />);
    expect(screen.getByLabelText('Protocol')).toBeTruthy();
    expect(screen.getByRole('option', { name: 'SSH' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'SFTP' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'RDP' })).toBeTruthy();
  });

  it('shows an error message with role alert when error is set', () => {
    render(<Select label="Protocol" options={OPTIONS} error="Select a protocol" />);
    expect(screen.getByRole('alert').textContent).toBe('Select a protocol');
  });

  it('shows hint text when hint is set', () => {
    render(<Select label="Protocol" options={OPTIONS} hint="RDP requires a Windows host" />);
    expect(screen.getByText('RDP requires a Windows host')).toBeTruthy();
  });

  it('disables the select when the disabled prop is set', () => {
    render(<Select label="Protocol" options={OPTIONS} disabled />);
    expect((screen.getByLabelText('Protocol') as HTMLSelectElement).disabled).toBe(true);
  });

  it('forwards the ref to the underlying select', () => {
    const ref = createRef<HTMLSelectElement>();
    render(<Select label="Protocol" options={OPTIONS} ref={ref} />);
    expect(ref.current).toBeInstanceOf(HTMLSelectElement);
  });

  it('calls onChange when an option is selected', () => {
    const handleChange = vi.fn();
    render(<Select label="Protocol" options={OPTIONS} onChange={handleChange} />);
    fireEvent.change(screen.getByLabelText('Protocol'), { target: { value: 'sftp' } });
    expect(handleChange).toHaveBeenCalledTimes(1);
  });
});
