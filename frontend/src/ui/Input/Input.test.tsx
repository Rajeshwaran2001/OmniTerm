import { describe, it, expect, vi } from 'vitest';
import { createRef } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Input } from './Input';

describe('Input', () => {
  it('renders with a label and an input accessible by label text', () => {
    render(<Input label="Hostname" />);
    expect(screen.getByLabelText('Hostname')).toBeTruthy();
  });

  it('shows an error message with role alert and hides the hint when error is set', () => {
    render(<Input label="Hostname" error="Required" hint="Should not show" />);
    expect(screen.getByRole('alert').textContent).toBe('Required');
    expect(screen.queryByText('Should not show')).toBeNull();
  });

  it('shows hint text without an alert role when hint is set and no error', () => {
    render(<Input label="Hostname" hint="Use the LAN address" />);
    expect(screen.getByText('Use the LAN address')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('disables the input when the disabled prop is set', () => {
    render(<Input label="Hostname" disabled />);
    expect((screen.getByLabelText('Hostname') as HTMLInputElement).disabled).toBe(true);
  });

  it('forwards the ref to the underlying input', () => {
    const ref = createRef<HTMLInputElement>();
    render(<Input label="Hostname" ref={ref} />);
    expect(ref.current).toBeInstanceOf(HTMLInputElement);
  });

  it('applies aria-invalid when an error is set', () => {
    render(<Input label="Hostname" error="Required" />);
    expect(screen.getByLabelText('Hostname').getAttribute('aria-invalid')).toBe('true');
  });

  it('calls onChange when the user types', () => {
    const handleChange = vi.fn();
    render(<Input label="Hostname" onChange={handleChange} />);
    fireEvent.change(screen.getByLabelText('Hostname'), { target: { value: 'example.com' } });
    expect(handleChange).toHaveBeenCalledTimes(1);
  });
});
