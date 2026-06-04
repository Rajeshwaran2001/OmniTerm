import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ToastProvider } from '../ui/Toast';
import SftpBrowser from './SftpBrowser';

// Mock the TransferQueue so we don't need EventsOn inside it.
vi.mock('./TransferQueue', () => ({
  TransferQueue: () => null,
}));

vi.mock('../../wailsjs/go/main/SshManager', () => ({
  ListDirectory: vi.fn().mockResolvedValue([]),
  UploadFileDialog: vi.fn().mockResolvedValue(undefined),
  DownloadFileDialog: vi.fn().mockResolvedValue(undefined),
  DeleteRemoteFile: vi.fn().mockResolvedValue(undefined),
  RenameRemoteFile: vi.fn().mockResolvedValue(undefined),
  MakeRemoteDirectory: vi.fn().mockResolvedValue(undefined),
}));

import * as SshManager from '../../wailsjs/go/main/SshManager';

const CONN_ID = 'sftp-conn-1';

const MOCK_FILES = [
  { Name: 'documents', Size: 0, IsDir: true, Mode: 'drwxr-xr-x', ModTime: '2024-06-01T00:00:00Z' },
  { Name: 'readme.txt', Size: 1024, IsDir: false, Mode: '-rw-r--r--', ModTime: '2024-06-01T00:00:00Z' },
  { Name: 'archive.tar.gz', Size: 1048576, IsDir: false, Mode: '-rw-r--r--', ModTime: '2024-06-01T00:00:00Z' },
];

function renderWithToast(connID: string = CONN_ID): ReturnType<typeof render> {
  return render(
    <ToastProvider>
      <SftpBrowser connID={connID} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  (SshManager.ListDirectory as ReturnType<typeof vi.fn>).mockResolvedValue([]);
});

describe('SftpBrowser', () => {
  it('renders the file list when ListDirectory returns data', async () => {
    (SshManager.ListDirectory as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_FILES);
    renderWithToast();
    await waitFor(() => expect(screen.getByText('readme.txt')).toBeTruthy());
    expect(screen.getByText('documents')).toBeTruthy();
    expect(screen.getByText('archive.tar.gz')).toBeTruthy();
  });

  it('shows the current path in the path bar', async () => {
    (SshManager.ListDirectory as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    renderWithToast();
    await waitFor(() =>
      expect(screen.getByText('.')).toBeTruthy(),
    );
  });

  it('calls UploadFileDialog when Upload button is clicked', async () => {
    (SshManager.ListDirectory as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    renderWithToast();
    await waitFor(() => expect(screen.getByRole('button', { name: /upload/i })).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /upload/i }));

    await waitFor(() =>
      expect(SshManager.UploadFileDialog as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(
        CONN_ID,
        '.',
      ),
    );
  });
});
