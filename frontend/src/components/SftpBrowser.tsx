import { useState, useEffect, useCallback } from 'react';
import { Folder, File, ArrowUp, RefreshCw, Upload, Download, Trash2, FolderPlus, Pencil } from 'lucide-react';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { EventsOn } from '../../wailsjs/runtime/runtime';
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
}

interface Transfer {
  id: string;
  name: string;
  direction: 'upload' | 'download';
  written: number;
  total: number;
}

export default function SftpBrowser({ connID }: SftpBrowserProps): JSX.Element {
  const [path, setPath] = useState('.');
  const [files, setFiles] = useState<main.FileInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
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

  // Transfer progress events
  useEffect(() => {
    const offStart = EventsOn('sftp:transfer:start', (d: { id: string; name: string; direction: 'upload' | 'download'; total: number }) => {
      setTransfers((prev) => [...prev, { id: d.id, name: d.name, direction: d.direction, written: 0, total: d.total }]);
    });
    const offProgress = EventsOn('sftp:transfer:progress', (d: { id: string; written: number; total: number }) => {
      setTransfers((prev) => prev.map((t) => t.id === d.id ? { ...t, written: d.written, total: d.total } : t));
    });
    const offDone = EventsOn('sftp:transfer:done', (d: { id: string }) => {
      setTransfers((prev) => prev.filter((t) => t.id !== d.id));
      loadDir(path);
    });
    return () => { offStart(); offProgress(); offDone(); };
  }, [connID, path, loadDir]);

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
    if (!confirm(`Delete "${selected}"? This cannot be undone.`)) return;
    try {
      await DeleteRemoteFile(connID, fullPath(selected));
      addToast(`Deleted ${selected}.`, 'info');
      loadDir(path);
    } catch (e) {
      addToast(String(e), 'error');
    }
  };

  const handleRename = async () => {
    if (!selected) return;
    const newName = prompt('Rename to:', selected);
    if (!newName || newName === selected) return;
    try {
      await RenameRemoteFile(connID, fullPath(selected), fullPath(newName));
      loadDir(path);
    } catch (e) {
      addToast(String(e), 'error');
    }
  };

  const handleMkdir = async () => {
    const name = prompt('New folder name:');
    if (!name) return;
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
    <div className={styles.panel}>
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
        <Button variant="ghost" size="sm" iconOnly aria-label="New folder" onClick={handleMkdir} disabled={loading}>
          <FolderPlus size={14} />
        </Button>
        <Button variant="ghost" size="sm" iconOnly aria-label="Download" onClick={handleDownload} disabled={!canDownload}>
          <Download size={14} />
        </Button>
        <Button variant="ghost" size="sm" iconOnly aria-label="Rename" onClick={handleRename} disabled={!selected}>
          <Pencil size={14} />
        </Button>
        <Button variant="ghost" size="sm" iconOnly aria-label="Delete" onClick={handleDelete} disabled={!selected}
          style={{ color: selected ? 'var(--danger)' : undefined }}>
          <Trash2 size={14} />
        </Button>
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

      {/* Transfer queue */}
      {transfers.length > 0 && (
        <div className={styles.transferQueue}>
          {transfers.map((t) => (
            <div key={t.id} className={styles.transfer}>
              <span className={styles.transferName}>{t.direction === 'upload' ? '↑' : '↓'} {t.name}</span>
              <div className={styles.progressBar}>
                <div
                  className={styles.progressFill}
                  style={{ width: t.total > 0 ? `${Math.round((t.written / t.total) * 100)}%` : '0%' }}
                />
              </div>
              <span className={styles.transferPct}>
                {t.total > 0 ? `${Math.round((t.written / t.total) * 100)}%` : '…'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
