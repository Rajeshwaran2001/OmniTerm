import { useState, useEffect, useCallback } from 'react';
import { Folder, File, ArrowUp, RefreshCw, Upload, Download, Trash2, FolderPlus, Pencil, Maximize2, Minimize2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { PromptModal } from '../ui/PromptModal';
import { ConfirmModal } from '../ui/ConfirmModal';
import { TransferQueue } from './TransferQueue';
import {
  ListDirectory,
  UploadFileDialog,
  DownloadFileDialog,
  DeleteRemoteFile,
  RenameRemoteFile,
  MakeRemoteDirectory,
} from '../../wailsjs/go/main/SshManager';
import { main } from '../../wailsjs/go/models';
import styles from './SftpBrowser.module.css';

interface SftpBrowserProps {
  connID: string;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export default function SftpBrowser({ connID, isFullscreen = false, onToggleFullscreen }: SftpBrowserProps): JSX.Element {
  const [path, setPath] = useState('.');
  const [files, setFiles] = useState<main.FileInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [showMkdir, setShowMkdir] = useState(false);
  const [showRename, setShowRename] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const { addToast } = useToast();

  const loadDir = useCallback(
    async (p: string) => {
      setLoading(true);
      setSelected(null);
      try {
        const data = await ListDirectory(connID, p);
        data.sort((a, b) => {
          if (a.IsDir !== b.IsDir) return a.IsDir ? -1 : 1;
          return a.Name.localeCompare(b.Name);
        });
        setFiles(data);
        setPath(p);
      } catch (err) {
        addToast(String(err), 'error');
      } finally {
        setLoading(false);
      }
    },
    [connID],
  );

  useEffect(() => { loadDir('.'); }, [loadDir]);

  const handleTransferComplete = useCallback(() => loadDir(path), [loadDir, path]);

  const goUp = () => {
    if (path === '.' || path === '/') return;
    const parts = path.split('/');
    parts.pop();
    loadDir(parts.length === 0 ? '.' : parts.join('/'));
  };

  const handleDoubleClick = (f: main.FileInfo) => {
    if (!f.IsDir) return;
    loadDir(path === '.' ? f.Name : `${path}/${f.Name}`);
  };

  const fullPath = (name: string) => path === '.' ? name : `${path}/${name}`;

  const handleUpload = async () => {
    try {
      await UploadFileDialog(connID, path);
    } catch (e) {
      addToast(String(e), 'error');
    }
  };

  const handleDownload = async () => {
    if (!selected) return;
    try {
      await DownloadFileDialog(connID, fullPath(selected), selected);
    } catch (e) {
      addToast(String(e), 'error');
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    setShowDelete(false);
    try {
      await DeleteRemoteFile(connID, fullPath(selected));
      addToast(`Deleted ${selected}.`, 'info');
      loadDir(path);
    } catch (e) {
      addToast(String(e), 'error');
    }
  };

  const handleRename = async (newName: string) => {
    if (!selected) return;
    setShowRename(false);
    if (newName === selected) return;
    try {
      await RenameRemoteFile(connID, fullPath(selected), fullPath(newName));
      loadDir(path);
    } catch (e) {
      addToast(String(e), 'error');
    }
  };

  const handleMkdir = async (name: string) => {
    setShowMkdir(false);
    try {
      await MakeRemoteDirectory(connID, fullPath(name));
      loadDir(path);
    } catch (e) {
      addToast(String(e), 'error');
    }
  };

  const selectedFile = selected ? files.find((f) => f.Name === selected) : null;
  const canDownload = !!selected && !selectedFile?.IsDir;

  return (
    <div className={`${styles.panel} ${isFullscreen ? styles.fullscreen : ''}`}>
      {/* Toolbar */}
      <div className={styles.toolbar}>
        <Button variant="ghost" size="sm" iconOnly aria-label="Up" onClick={goUp} disabled={loading || path === '.'}>
          <ArrowUp size={14} />
        </Button>
        <Button variant="ghost" size="sm" iconOnly aria-label="Refresh" onClick={() => loadDir(path)} disabled={loading}>
          <RefreshCw size={14} />
        </Button>
        <span className={styles.pathBar} title={path}>{path}</span>
        <Button variant="ghost" size="sm" iconOnly aria-label="Upload" onClick={handleUpload} disabled={loading}>
          <Upload size={14} />
        </Button>
        <Button variant="ghost" size="sm" iconOnly aria-label="New folder" onClick={() => setShowMkdir(true)} disabled={loading}>
          <FolderPlus size={14} />
        </Button>
        <Button variant="ghost" size="sm" iconOnly aria-label="Download" onClick={handleDownload} disabled={!canDownload}>
          <Download size={14} />
        </Button>
        <Button variant="ghost" size="sm" iconOnly aria-label="Rename" onClick={() => setShowRename(true)} disabled={!selected}>
          <Pencil size={14} />
        </Button>
        <Button variant="ghost" size="sm" iconOnly aria-label="Delete" onClick={() => setShowDelete(true)} disabled={!selected}
          style={{ color: selected ? 'var(--danger)' : undefined }}>
          <Trash2 size={14} />
        </Button>
        {onToggleFullscreen && (
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
            onClick={onToggleFullscreen}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </Button>
        )}
      </div>

      {/* File list */}
      <ul className={styles.list}>
        {files.map((f) => (
          <li
            key={f.Name}
            className={`${styles.row} ${selected === f.Name ? styles.selected : ''}`}
            onClick={() => setSelected(f.Name === selected ? null : f.Name)}
            onDoubleClick={() => handleDoubleClick(f)}
          >
            {f.IsDir
              ? <Folder size={14} className={styles.iconDir} aria-hidden="true" />
              : <File size={14} className={styles.iconFile} aria-hidden="true" />}
            <span className={styles.name}>{f.Name}</span>
            {!f.IsDir && (
              <span className={styles.size}>{formatSize(f.Size)}</span>
            )}
          </li>
        ))}
      </ul>

      <TransferQueue connID={connID} onTransferComplete={handleTransferComplete} />

      <PromptModal
        isOpen={showMkdir}
        title="New folder"
        label="Folder name"
        placeholder="folder-name"
        confirmLabel="Create"
        onSubmit={handleMkdir}
        onCancel={() => setShowMkdir(false)}
      />
      <PromptModal
        isOpen={showRename}
        title="Rename"
        label="New name"
        defaultValue={selected ?? ''}
        confirmLabel="Rename"
        onSubmit={handleRename}
        onCancel={() => setShowRename(false)}
      />
      <ConfirmModal
        isOpen={showDelete}
        title="Delete"
        message={`Delete "${selected}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setShowDelete(false)}
      />
    </div>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
