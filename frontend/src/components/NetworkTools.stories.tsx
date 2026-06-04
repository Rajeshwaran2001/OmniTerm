import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import NetworkTools from './NetworkTools';

vi.mock('../../wailsjs/go/main/NetworkScanner', () => ({
  ScanSubnet: vi.fn(() => Promise.resolve([])),
}));

const meta: Meta<typeof NetworkTools> = {
  title: 'Components/NetworkTools',
  component: NetworkTools,
  parameters: { layout: 'fullscreen' },
};

export default meta;
type Story = StoryObj<typeof NetworkTools>;

export const Default: Story = {
  name: 'Ready to scan',
};

export const WithResults: Story = {
  name: 'Scan results',
  parameters: {
    moduleMock: {
      '../../wailsjs/go/main/NetworkScanner': {
        ScanSubnet: () =>
          Promise.resolve([
            { ip: '192.168.1.10', port: 22, open: true },
            { ip: '192.168.1.42', port: 22, open: true },
            { ip: '192.168.1.100', port: 22, open: true },
          ]),
      },
    },
  },
};
