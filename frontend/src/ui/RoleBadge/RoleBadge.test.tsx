import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RoleBadge } from './RoleBadge';
import styles from './RoleBadge.module.css';

describe('RoleBadge', () => {
  it('renders the role label for each role', () => {
    render(<RoleBadge role="owner" />);
    expect(screen.getByText('Owner')).toBeTruthy();
  });

  it('renders the read-only label', () => {
    render(<RoleBadge role="read-only" />);
    expect(screen.getByText('Read-only')).toBeTruthy();
  });

  it('applies the role-specific CSS class', () => {
    const { rerender } = render(<RoleBadge role="admin" />);
    expect(screen.getByText('Admin').className).toContain(styles.admin);

    rerender(<RoleBadge role="member" />);
    expect(screen.getByText('Member').className).toContain(styles.member);
  });

  it('defaults to the sm size class', () => {
    render(<RoleBadge role="owner" />);
    expect(screen.getByText('Owner').className).toContain(styles.sm);
  });

  it('applies the md size class when size="md"', () => {
    render(<RoleBadge role="owner" size="md" />);
    const el = screen.getByText('Owner');
    expect(el.className).toContain(styles.md);
    expect(el.className).not.toContain(styles.sm);
  });
});
