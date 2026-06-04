import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import SftpBrowser from './SftpBrowser';

vi.mock('./TransferQueue', () => ({
  TransferQueue: () => null,
}));

vi.mock('../../wailsjs/go/main/SshManager', () => ({
  ListDirectory: vi.fn(() => Promise.resolve([])),
  UploadFileDialog: vi.fn(() => Promise.resolve()),
  DownloadFileDialog: vi.fn(() => Promise.resolve()),
  DeleteRemoteFile: vi.fn(() => Promise.resolve()),
  RenameRemoteFile: vi.fn(() => Promise.resolve()),
  MakeRemoteDirectory: vi.fn(() => Promise.resolve()),
}));

const MOCK_FILES = [
  { Name: 'documents', Size: 0, IsDir: true, Mode: 'drwxr-xr-x', ModTime: '2024-06-01T00:00:00Z' },
  { Name: 'images', Size: 0, IsDir: true, Mode: 'drwxr-xr-x', ModTime: '2024-06-01T00:00:00Z' },
  { Name: '.bashrc', Size: 512, IsDir: false, Mode: '-rw-r--r--', ModTime: '2024-06-01T00:00:00Z' },
  { Name: 'readme.txt', Size: 1024, IsDir: false, Mode: '-rw-r--r--', ModTime: '2024-06-01T00:00:00Z' },
  { Name: 'backup.tar.gz', Size: 10485760, IsDir: false, Mode: '-rw-r--r--', ModTime: '2024-06-01T00:00:00Z' },
];

const meta: Meta<typeof SftpBrowser> = {
  title: 'Components/SftpBrowser',
  component: SftpBrowser,
  parameters: { layout: 'fullscreen' },
  args: { connID: 'story-sftp-conn' },
};

export default meta;
type Story = StoryObj<typeof SftpBrowser>;

export const Empty: Story = {
  name: 'Empty directory',
};

export const WithFiles: Story = {
  name: 'Directory with files',
  parameters: {
    moduleMock: {
      '../../wailsjs/go/main/SshManager': {
        ListDirectory: () => Promise.resolve(MOCK_FILES),
        UploadFileDialog: () => Promise.resolve(),
        DownloadFileDialog: () => Promise.resolve(),
        DeleteRemoteFile: () => Promise.resolve(),
        RenameRemoteFile: () => Promise.resolve(),
        MakeRemoteDirectory: () => Promise.resolve(),
      },
    },
  },
};
