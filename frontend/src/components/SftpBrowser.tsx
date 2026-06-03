import { useState, useEffect } from 'react';
import { Folder, File, ArrowUp, RefreshCw } from 'lucide-react';
import { ListDirectory } from '../../wailsjs/go/main/SshManager';
import { main } from '../../wailsjs/go/models';

interface SftpBrowserProps {
  connID: string;
  onPathChange?: (path: string) => void;
}

export default function SftpBrowser({ connID, onPathChange }: SftpBrowserProps) {
  const [currentPath, setCurrentPath] = useState('.');
  const [files, setFiles] = useState<main.FileInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadDirectory = async (path: string) => {
    setLoading(true);
    setError('');
    try {
      const data = await ListDirectory(connID, path);
      // Sort directories first
      data.sort((a, b) => {
        if (a.IsDir === b.IsDir) return a.Name.localeCompare(b.Name);
        return a.IsDir ? -1 : 1;
      });
      setFiles(data);
      setCurrentPath(path);
      if (onPathChange) onPathChange(path);
    } catch (err: any) {
      setError(err.toString());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectory('.');
  }, []);

  const handleDoubleClick = (file: main.FileInfo) => {
    if (file.IsDir) {
      const newPath = currentPath === '.' ? file.Name : `${currentPath}/${file.Name}`;
      loadDirectory(newPath);
    }
  };

  const handleUpDirectory = () => {
    if (currentPath === '.' || currentPath === '/') return;
    const parts = currentPath.split('/');
    parts.pop();
    const newPath = parts.length === 0 ? '.' : parts.join('/');
    loadDirectory(newPath);
  };

  return (
    <div style={{
      width: '300px',
      height: '100%',
      backgroundColor: 'var(--bg-panel)',
      borderLeft: '1px solid var(--border-color)',
      display: 'flex',
      flexDirection: 'column'
    }}>
      {/* Toolbar */}
      <div style={{
        padding: '10px',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        fontSize: '0.85rem'
      }}>
        <button onClick={handleUpDirectory} disabled={loading} style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', padding: '4px', cursor: 'pointer' }}>
          <ArrowUp size={16} />
        </button>
        <button onClick={() => loadDirectory(currentPath)} disabled={loading} style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', padding: '4px', cursor: 'pointer' }}>
          <RefreshCw size={14} className={loading ? "spin" : ""} />
        </button>
        <input 
          value={currentPath}
          readOnly
          style={{ flex: 1, padding: '4px 8px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-input)', color: 'var(--text-main)' }}
        />
      </div>

      {/* File List */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '10px 0' }}>
        {error ? (
          <div style={{ padding: '20px', color: '#ef4444', fontSize: '0.9rem', textAlign: 'center' }}>{error}</div>
        ) : (
          files.map((f, i) => (
            <div 
              key={i}
              onDoubleClick={() => handleDoubleClick(f)}
              style={{
                padding: '6px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                cursor: f.IsDir ? 'pointer' : 'default',
                fontSize: '0.85rem',
                color: 'var(--text-main)',
              }}
              onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-panel-hover)'}
              onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              {f.IsDir ? <Folder size={16} color="#3b82f6" /> : <File size={16} color="var(--text-muted)" />}
              <span style={{ 
                flex: 1, 
                whiteSpace: 'nowrap', 
                overflow: 'hidden', 
                textOverflow: 'ellipsis' 
              }}>
                {f.Name}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
