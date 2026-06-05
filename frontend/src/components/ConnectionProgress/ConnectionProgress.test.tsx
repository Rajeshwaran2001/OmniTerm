import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ConnectionProgress } from './ConnectionProgress';

describe('ConnectionProgress', () => {
  it('shows the title and host/port/user subtitle', () => {
    render(<ConnectionProgress title="admin@web-01" host="web-01" port={2222} user="admin" />);
    expect(screen.getByText('admin@web-01')).toBeTruthy();
    expect(screen.getByText(/SSH admin@web-01:2222/)).toBeTruthy();
  });

  it('announces the connecting status for assistive tech', () => {
    render(<ConnectionProgress title="root@10.0.0.1" host="10.0.0.1" port={22} user="root" />);
    expect(screen.getByText(/Establishing secure connection/i)).toBeTruthy();
    expect(screen.getByLabelText(/Establishing connection/i)).toBeTruthy();
  });
});
