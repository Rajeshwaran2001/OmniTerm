import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import { HostKeyPrompt, type HostKeyInfo } from './HostKeyPrompt';

const SAMPLE_INFO: HostKeyInfo = {
  tabId: 'tab-1',
  host: '10.0.0.1',
  port: 22,
  user: 'admin',
  pass: '',
  hostname: 'web-01.local',
  keyType: 'ssh-ed25519',
  keyBase64: 'AAAAC3NzaC1lZDI1NTE5AAAAITestKeyBase64Value',
  fingerprint: 'SHA256:abcdefghijklmnopqrstuvwxyz0123456789ABCDE',
};

const meta: Meta<typeof HostKeyPrompt> = {
  title: 'Components/HostKeyPrompt',
  component: HostKeyPrompt,
  parameters: { layout: 'centered' },
  args: {
    info: SAMPLE_INFO,
    onAccept: vi.fn(),
    onReject: vi.fn(),
  },
};

export default meta;
type Story = StoryObj<typeof HostKeyPrompt>;

/** Normal TOFU prompt — new host not yet in known-hosts. */
export const NewHost: Story = {
  name: 'New Host (TOFU)',
};

/** Same prompt, but onReject is a spy wired via argTypes actions. */
export const WithOnReject: Story = {
  name: 'With onReject spy',
  args: {
    onReject: vi.fn(),
  },
};
