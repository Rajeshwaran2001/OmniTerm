import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { Plus, Settings, Sun, TerminalSquare } from 'lucide-react';
import { CommandPalette, type PaletteAction } from './CommandPalette';

const noop = (): void => undefined;

const SAMPLE_ACTIONS: PaletteAction[] = [
  {
    id: 'host-web',
    type: 'host',
    label: 'web-prod-01',
    sublabel: '10.0.1.21:22',
    icon: <TerminalSquare size={14} />,
    onSelect: noop,
  },
  {
    id: 'host-db',
    type: 'host',
    label: 'db-primary',
    sublabel: '10.0.2.4:22',
    icon: <TerminalSquare size={14} />,
    onSelect: noop,
  },
  {
    id: 'host-edge',
    type: 'host',
    label: 'edge-gateway',
    sublabel: '203.0.113.9:22',
    icon: <TerminalSquare size={14} />,
    onSelect: noop,
  },
  {
    id: 'snippet-restart',
    type: 'snippet',
    label: 'sudo systemctl restart nginx',
    sublabel: 'web-prod-01',
    onSelect: noop,
  },
  {
    id: 'snippet-tail',
    type: 'snippet',
    label: 'tail -f /var/log/syslog',
    sublabel: 'db-primary',
    onSelect: noop,
  },
  {
    id: 'action-theme',
    type: 'action',
    label: 'Toggle theme',
    icon: <Sun size={14} />,
    onSelect: noop,
  },
  {
    id: 'action-settings',
    type: 'action',
    label: 'Open settings',
    icon: <Settings size={14} />,
    onSelect: noop,
  },
  {
    id: 'action-new',
    type: 'action',
    label: 'New connection',
    icon: <Plus size={14} />,
    onSelect: noop,
  },
];

const meta: Meta<typeof CommandPalette> = {
  title: 'Components/CommandPalette',
  component: CommandPalette,
  parameters: { layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof CommandPalette>;

function Harness({ actions, isOpen }: { actions: PaletteAction[]; isOpen: boolean }): JSX.Element {
  const [open, setOpen] = useState<boolean>(isOpen);
  return (
    <div style={{ minHeight: '100vh' }}>
      <button type="button" onClick={() => setOpen(true)} style={{ margin: 'var(--space-16)' }}>
        Open palette
      </button>
      <CommandPalette isOpen={open} onClose={() => setOpen(false)} actions={actions} />
    </div>
  );
}

export const Open: Story = {
  render: () => <Harness actions={SAMPLE_ACTIONS} isOpen />,
};

export const Searching: Story = {
  render: () => <Harness actions={SAMPLE_ACTIONS} isOpen />,
  play: async ({ canvasElement }) => {
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="search"]');
    if (input) {
      input.focus();
      input.value = 'web';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  },
};

export const Empty: Story = {
  render: () => <Harness actions={SAMPLE_ACTIONS} isOpen />,
  play: async ({ canvasElement }) => {
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="search"]');
    if (input) {
      input.focus();
      input.value = 'zzz';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  },
};

export const Closed: Story = {
  render: () => <Harness actions={SAMPLE_ACTIONS} isOpen={false} />,
};
