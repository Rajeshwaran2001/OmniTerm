import { useState, useEffect } from 'react';
import { LoadProfiles } from '../../wailsjs/go/main/Database';
import { main } from '../../wailsjs/go/models';
import { FolderClosed, Monitor, TerminalSquare, Plus, RefreshCw } from 'lucide-react';

interface SessionSidebarProps {
  onSelectProfile: (profile: main.SessionProfile) => void;
  onNewProfile: () => void;
  refreshTrigger: number;
}

export default function SessionSidebar({ onSelectProfile, onNewProfile, refreshTrigger }: SessionSidebarProps) {
  const [profiles, setProfiles] = useState<main.SessionProfile[]>([]);
  
  const reload = () => {
    LoadProfiles().then(res => {
      setProfiles(res || []);
    }).catch(console.error);
  };

  useEffect(() => {
    reload();
  }, [refreshTrigger]);

  const tree: Record<string, main.SessionProfile[]> = { 'Root': [] };
  
  profiles.forEach(p => {
    const f = p.folder || 'Root';
    if (!tree[f]) tree[f] = [];
    tree[f].push(p);
  });

  return (
    <div style={{ padding: '10px', flex: 1, overflowY: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Connections</h3>
        <div style={{ display: 'flex', gap: '5px' }}>
          <button onClick={reload} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }} title="Refresh Profiles">
            <RefreshCw size={14} />
          </button>
          <button onClick={onNewProfile} style={{ background: 'transparent', border: 'none', color: 'var(--accent-color)', cursor: 'pointer' }} title="New Connection">
            <Plus size={16} />
          </button>
        </div>
      </div>

      {Object.entries(tree).map(([folder, items]) => (
        <div key={folder} style={{ marginBottom: '10px' }}>
          {folder !== 'Root' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-main)', fontSize: '0.9rem', marginBottom: '4px' }}>
              <FolderClosed size={16} />
              <span style={{ fontWeight: 600 }}>{folder}</span>
            </div>
          )}
          
          <div style={{ paddingLeft: folder !== 'Root' ? '16px' : '0' }}>
            {items.map(p => (
              <div 
                key={p.id} 
                onDoubleClick={() => onSelectProfile(p)}
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '8px', 
                  color: 'var(--text-muted)', 
                  fontSize: '0.85rem', 
                  cursor: 'pointer',
                  padding: '4px 8px',
                  borderRadius: '4px'
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-panel-hover)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
              >
                {p.type === 'SSH' ? <TerminalSquare size={14} color="var(--accent-color)" /> : <Monitor size={14} color="#10b981" />}
                <span>{p.name}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
