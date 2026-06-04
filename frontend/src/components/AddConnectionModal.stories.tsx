import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import AddConnectionModal from './AddConnectionModal';

// AddConnectionModal re-exports ProfileEditor, so mock the same bindings.
vi.mock('../../wailsjs/go/main/Database', () => ({
  SaveProfile: vi.fn(() => Promise.resolve()),
  ListKeys: vi.fn(() => Promise.resolve([])),
}));

const meta: Meta<typeof AddConnectionModal> = {
  title: 'Components/AddConnectionModal',
  component: AddConnectionModal,
  parameters: { layout: 'centered' },
  args: {
    onClose: () => {},
    onSaved: () => {},
  },
};

export default meta;
type Story = StoryObj<typeof AddConnectionModal>;

/** Open modal for adding a new connection (no pre-existing profile). */
export const Open: Story = {
  name: 'Add new connection',
};
