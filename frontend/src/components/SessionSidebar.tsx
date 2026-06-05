import { useState, useEffect } from 'react';
import { LoadProfiles, DeleteProfile } from '../../wailsjs/go/main/Database';
import { main } from '../../wailsjs/go/models';
import { FolderClosed, TerminalSquare, Monitor, Tv2, Plus, RefreshCw, Pencil, Trash2 } from 'lucide-react';
import { ConfirmModal } from '../ui/ConfirmModal';

interface SessionSidebarProps {
  onSelectProfile: (profile: main.SessionProfile) => void;
  onEditProfile: (profile: main.SessionProfile) => void;
  onNewProfile: () => void;
  refreshTrigger: number;
}

export default function SessionSidebar({ onSelectProfile, onEditProfile, onNewProfile, refreshTrigger }: SessionSidebarProps): JSX.Element {
  const [profiles, setProfiles] = useState<main.SessionProfile[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<main.SessionProfile | null>(null);

  const reload = () => {
    LoadProfiles()
      .then((res) => setProfiles(res ?? []))
      .catch(console.error);
  };

  useEffect(() => {
    reload();
  }, [refreshTrigger]);

  const handleDelete = () => {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    setPendingDelete(null);
    DeleteProfile(id)
      .then(reload)
      .catch(console.error);
  };

  const iconBtnStyle: React.CSSProperties = {
    background: 'transparent',
    border: 'none',
    color: 'var(--text-muted)',
    cursor: 'pointer',
    display: 'flex',
    padding: 0,
  };

  const tree: Record<string, main.SessionProfile[]> = { Root: [] };
  profiles.forEach((p) => {
    const f = p.folder || 'Root';
    if (!tree[f]) tree[f] = [];
    tree[f].push(p);
  });

  return (
    <div style={{ padding: 'var(--space-8)', flex: 1, overflowY: 'auto' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 'var(--space-8)',
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: 'var(--font-size-xs)',
            fontWeight: 'var(--font-weight-semibold)',
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
          }}
        >
          Connections
        </h3>
        <div style={{ display: 'flex', gap: 'var(--space-4)' }}>
          <button
            onClick={reload}
            title="Refresh"
            style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}
          >
            <RefreshCw size={14} />
          </button>
          <button
            onClick={onNewProfile}
            title="New connection"
            style={{ background: 'transparent', border: 'none', color: 'var(--accent)', cursor: 'pointer', display: 'flex' }}
          >
            <Plus size={16} />
          </button>
        </div>
      </div>

      {Object.entries(tree).map(([folder, items]) => (
        <div key={folder} style={{ marginBottom: 'var(--space-8)' }}>
          {folder !== 'Root' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-8)',
                color: 'var(--text-primary)',
                fontSize: 'var(--font-size-sm)',
                marginBottom: 'var(--space-4)',
              }}
            >
              <FolderClosed size={14} />
              <span style={{ fontWeight: 'var(--font-weight-medium)' }}>{folder}</span>
            </div>
          )}

          <div style={{ paddingLeft: folder !== 'Root' ? 'var(--space-16)' : '0' }}>
            {items.map((p) => (
              <div
                key={p.id}
                onDoubleClick={() => onSelectProfile(p)}
                title={`Double-click to connect to ${p.name}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'var(--space-8)',
                  color: 'var(--text-muted)',
                  fontSize: 'var(--font-size-sm)',
                  cursor: 'pointer',
                  padding: 'var(--space-4) var(--space-8)',
                  borderRadius: 'var(--radius-sm)',
                  background: hoveredId === p.id ? 'var(--surface-card)' : 'transparent',
                  transition: 'background-color var(--duration-fast) var(--easing-standard)',
                }}
                onMouseEnter={() => setHoveredId(p.id)}
                onMouseLeave={() => setHoveredId((cur) => (cur === p.id ? null : cur))}
              >
                {p.type === 'SSH' ? (
                  <TerminalSquare size={14} color="var(--accent)" />
                ) : p.type === 'VNC' ? (
                  <Tv2 size={14} color="var(--info)" />
                ) : (
                  <Monitor size={14} color="var(--status-connected)" />
                )}
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {p.name}
                </span>
                {hoveredId === p.id && (
                  <span style={{ display: 'flex', gap: 'var(--space-8)' }}>
                    <button
                      style={iconBtnStyle}
                      title={`Edit ${p.name}`}
                      aria-label={`Edit ${p.name}`}
                      onClick={(e) => { e.stopPropagation(); onEditProfile(p); }}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      style={{ ...iconBtnStyle, color: 'var(--danger)' }}
                      title={`Delete ${p.name}`}
                      aria-label={`Delete ${p.name}`}
                      onClick={(e) => { e.stopPropagation(); setPendingDelete(p); }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      <ConfirmModal
        isOpen={pendingDelete !== null}
        title="Delete connection"
        message={`Delete "${pendingDelete?.name}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
