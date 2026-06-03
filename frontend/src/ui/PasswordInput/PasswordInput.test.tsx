import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PasswordInput } from './PasswordInput';

describe('PasswordInput', () => {
  it('renders as type password by default', () => {
    render(<PasswordInput label="Master Password" />);
    expect((screen.getByLabelText('Master Password') as HTMLInputElement).type).toBe('password');
  });

  it('toggles between password and text when the toggle is clicked', () => {
    render(<PasswordInput label="Master Password" />);
    const input = screen.getByLabelText('Master Password') as HTMLInputElement;
    expect(input.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input.type).toBe('text');

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input.type).toBe('password');
  });

  it('exposes the correct aria-label on the toggle for each state', () => {
    render(<PasswordInput label="Master Password" />);
    expect(screen.getByRole('button', { name: 'Show password' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeTruthy();
  });

  it('passes the error prop down to the underlying Input', () => {
    render(<PasswordInput label="Master Password" error="Incorrect password" />);
    expect(screen.getByRole('alert').textContent).toBe('Incorrect password');
  });
});
