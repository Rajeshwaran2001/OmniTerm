import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HostKeyPrompt, type HostKeyInfo } from './HostKeyPrompt';

const INFO: HostKeyInfo = {
  tabId: 'tab-1',
  host: '10.0.0.1',
  port: 22,
  user: 'admin',
  pass: '',
  hostname: 'web-01.local',
  keyType: 'ssh-ed25519',
  keyBase64: 'AAAAC3NzaC1lZDI1NTE5AAAAITest',
  fingerprint: 'SHA256:abcdefghijklmnopqrstuvwxyz0123456789ABCDE',
};

describe('HostKeyPrompt', () => {
  it('renders the fingerprint in the dialog', () => {
    render(<HostKeyPrompt info={INFO} onAccept={vi.fn()} onReject={vi.fn()} />);
    expect(screen.getByText(INFO.fingerprint)).toBeTruthy();
  });

  it('renders the hostname and key type', () => {
    render(<HostKeyPrompt info={INFO} onAccept={vi.fn()} onReject={vi.fn()} />);
    expect(screen.getByText(/web-01\.local/)).toBeTruthy();
    expect(screen.getByText('ssh-ed25519')).toBeTruthy();
  });

  it('calls onReject when Cancel is clicked', () => {
    const onReject = vi.fn();
    render(<HostKeyPrompt info={INFO} onAccept={vi.fn()} onReject={onReject} />);
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onReject).toHaveBeenCalledOnce();
  });

  it('calls onAccept with the info object when Trust & Connect is clicked', () => {
    const onAccept = vi.fn();
    render(<HostKeyPrompt info={INFO} onAccept={onAccept} onReject={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /trust.*connect/i }));
    expect(onAccept).toHaveBeenCalledWith(INFO);
  });

  it('shows a warning message about MITM risk', () => {
    render(<HostKeyPrompt info={INFO} onAccept={vi.fn()} onReject={vi.fn()} />);
    // The inline warning paragraph (not the modal description) mentions interception.
    expect(screen.getByText(/connection may be intercepted/i)).toBeTruthy();
  });
});
