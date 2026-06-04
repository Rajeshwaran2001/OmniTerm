import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import ProfileEditor from './ProfileEditor';

const MOCK_KEYS = [
  { id: 'key-1', name: 'homelab', type: 'ed25519', pub_key: '', priv_key: '', created_at: '2024-06-01T12:00:00Z' },
  { id: 'key-2', name: 'work-laptop', type: 'ecdsa-p256', pub_key: '', priv_key: '', created_at: '2024-05-15T09:00:00Z' },
];

vi.mock('../../wailsjs/go/main/Database', () => ({
  SaveProfile: vi.fn(() => Promise.resolve()),
  ListKeys: vi.fn(() => Promise.resolve([])),
}));

const meta: Meta<typeof ProfileEditor> = {
  title: 'Components/ProfileEditor',
  component: ProfileEditor,
  parameters: { layout: 'centered' },
  args: {
    onClose: () => {},
    onSaved: () => {},
  },
};

export default meta;
type Story = StoryObj<typeof ProfileEditor>;

/** New connection form (no pre-existing profile). */
export const NewConnection: Story = {
  name: 'New connection',
};

/** Editing an existing SSH profile with keys available. */
export const EditExisting: Story = {
  name: 'Edit existing SSH profile',
  args: {
    profile: {
      id: 'p-1',
      name: 'Production Server',
      type: 'SSH',
      host: '10.0.0.1',
      port: 22,
      username: 'deploy',
      auth_type: 'password',
      password: '',
      key_id: '',
      jump_host: '',
      folder: 'Root',
      tags: [],
      macros: [],
    },
  },
  parameters: {
    moduleMock: {
      '../../wailsjs/go/main/Database': {
        SaveProfile: () => Promise.resolve(),
        ListKeys: () => Promise.resolve(MOCK_KEYS),
      },
    },
  },
};
