import { useState, useEffect } from 'react';
import { Terminal, Monitor, X, Play, Plus } from 'lucide-react';
import TerminalTab from './TerminalTab';
import SftpBrowser from './SftpBrowser';
import { Connect, Disconnect } from '../../wailsjs/go/main/SshManager';
import { Launch } from '../../wailsjs/go/main/RdpManager';
import { main } from '../../wailsjs/go/models';

interface TabsProps {
  pendingProfile?: main.SessionProfile | null;
  profileTrigger?: number;
}

export interface TabSession {
  id: string; // The session ID from Go.
  type: 'QUICK' | 'SSH';
  profile?: main.SessionProfile;
  title: string;
  connected: boolean;
  connecting: boolean;
  error?: string;
  host?: string;
  port?: string;
  user?: string;
  pass?: string;
}

export default function Tabs({ pendingProfile, profileTrigger }: TabsProps) {
  const [tabs, setTabs] = useState<TabSession[]>([
    { id: 'quick', type: 'QUICK', title: 'New Connection', connected: false, connecting: false, host: '127.0.0.1', port: '22', user: 'root', pass: '' }
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('quick');

  useEffect(() => {
    if (pendingProfile && profileTrigger && profileTrigger > 0) {
      if (pendingProfile.type === 'RDP') {
        Launch(pendingProfile.host, pendingProfile.username, pendingProfile.password).catch(console.error);
        return;
      } 
      
      const tempId = `temp-${Date.now()}`;
      setTabs(prev => [...prev, {
        id: tempId,
        type: 'SSH',
        profile: pendingProfile,
        title: 'Connecting...',
        connected: false,
        connecting: true
      }]);
      setActiveTabId(tempId);
      
      Connect(pendingProfile.host, pendingProfile.port, pendingProfile.username, pendingProfile.password)
        .then(connID => {
          setTabs(prev => prev.map(t => t.id === tempId ? { ...t, id: connID, connected: true, connecting: false, title: `${pendingProfile.username}@${pendingProfile.host}` } : t));
          setActiveTabId(connID);
        })
        .catch(err => {
          setTabs(prev => prev.map(t => t.id === tempId ? { ...t, connecting: false, error: err.toString(), title: `Failed` } : t));
        });
    }
  }, [profileTrigger]);

  const handleQuickConnect = async (id: string, e: React.FormEvent) => {
    e.preventDefault();
    const tab = tabs.find(t => t.id === id);
    if (!tab) return;
    
    setTabs(prev => prev.map(t => t.id === id ? { ...t, connecting: true, error: '' } : t));
    
    try {
      const connID = await Connect(tab.host || '127.0.0.1', parseInt(tab.port || '22'), tab.user || 'root', tab.pass || '');
      setTabs(prev => prev.map(t => t.id === id ? { ...t, id: connID, title: `${tab.user}@${tab.host}`, connected: true, connecting: false } : t));
      if (activeTabId === id) setActiveTabId(connID);
    } catch (err: any) {
      setTabs(prev => prev.map(t => t.id === id ? { ...t, connecting: false, error: err.toString() } : t));
    }
  };

  const handleDisconnect = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await Disconnect(id);
    } catch(err) {}
    
    setTabs(prev => {
      const filtered = prev.filter(t => t.id !== id);
      if (activeTabId === id) {
         if (filtered.length > 0) setActiveTabId(filtered[filtered.length-1].id);
         else {
            const freshId = 'quick-'+Date.now();
            filtered.push({ id: freshId, type: 'QUICK', title: 'New Connection', connected: false, connecting: false, host: '127.0.0.1', port: '22', user: 'root', pass: '' });
            setActiveTabId(freshId);
         }
      }
      return filtered;
    });
  };

  const spawnQuickTab = () => {
     const freshId = 'quick-'+Date.now();
     setTabs(prev => [...prev, { id: freshId, type: 'QUICK', title: 'New Connection', connected: false, connecting: false, host: '127.0.0.1', port: '22', user: 'root', pass: '' }]);
     setActiveTabId(freshId);
  }

  const updateQuickTabField = (id: string, field: string, val: string) => {
     setTabs(prev => prev.map(t => t.id === id ? { ...t, [field]: val } : t));
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Tab Header Bar */}
      <div style={{ 
        display: 'flex', 
        borderBottom: '1px solid var(--border-color)', 
        backgroundColor: 'var(--bg-panel-hover)',
        paddingTop: '8px',
        paddingLeft: '8px',
        gap: '4px',
        overflowX: 'auto'
      }}>
        {tabs.map(t => (
          <div key={t.id} onClick={() => setActiveTabId(t.id)} style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '8px 16px',
            backgroundColor: activeTabId === t.id ? 'var(--bg-app)' : 'transparent',
            borderTopLeftRadius: '8px',
            borderTopRightRadius: '8px',
            border: activeTabId === t.id ? '1px solid var(--border-color)' : '1px solid transparent',
            borderBottom: 'none',
            color: activeTabId === t.id ? 'var(--text-main)' : 'var(--text-muted)',
            fontSize: '0.9rem',
            cursor: 'pointer',
            minWidth: '150px',
            maxWidth: '220px'
          }}>
            <Monitor size={14} color={t.connected ? "#10b981" : "var(--accent-color)"} />
            <span style={{flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{t.title}</span>
            <div style={{ opacity: 0.5, display: 'flex', cursor: 'pointer', marginLeft: '6px' }} onClick={(e) => handleDisconnect(t.id, e)}>
              <X size={14} />
            </div>
          </div>
        ))}
        <div onClick={spawnQuickTab} style={{ display: 'flex', alignItems: 'center', padding: '8px', cursor: 'pointer', color: 'var(--accent-color)' }}>
          <Plus size={18} />
        </div>
      </div>

      {/* Tab Content Area */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {tabs.map(t => (
           <div key={t.id} style={{ display: activeTabId === t.id ? 'flex' : 'none', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
             {!t.connected ? (
               <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                 <div style={{ width: '400px', backgroundColor: 'var(--bg-panel)', padding: '30px', borderRadius: '12px', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-md)' }}>
                   <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
                     <Terminal size={24} color={t.error ? "#ef4444" : "var(--accent-color)"} />
                     {t.error ? "Connection Failed" : "Quick Connect"}
                   </h2>
                   
                   <form onSubmit={(e) => handleQuickConnect(t.id, e)} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                     <div style={{ display: 'flex', gap: '10px' }}>
                       <input className="vault-input" style={{ flex: 3, margin: 0 }} placeholder="Host IP (e.g. 192.168.1.100)" value={t.host} onChange={(e) => updateQuickTabField(t.id, 'host', e.target.value)} required disabled={t.connecting} />
                       <input className="vault-input" style={{ flex: 1, margin: 0 }} placeholder="Port" value={t.port} onChange={(e) => updateQuickTabField(t.id, 'port', e.target.value)} type="number" required disabled={t.connecting}/>
                     </div>
                     <input className="vault-input" style={{ margin: 0 }} placeholder="Username" value={t.user} onChange={(e) => updateQuickTabField(t.id, 'user', e.target.value)} required disabled={t.connecting}/>
                     <input className="vault-input" type="password" style={{ margin: 0 }} placeholder="Password" value={t.pass} onChange={(e) => updateQuickTabField(t.id, 'pass', e.target.value)} disabled={t.connecting}/>
                     
                     {t.error && <div style={{ color: '#ef4444', fontSize: '0.85rem' }}>{t.error}</div>}
                     
                     <button type="submit" className="vault-btn" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }} disabled={t.connecting}>
                       {t.connecting ? 'Connecting...' : <><Play size={18} /> Connect Now</>}
                     </button>
                   </form>
                 </div>
               </div>
             ) : (
               <>
                 <div style={{ flex: 1, position: 'relative' }}>
                   <TerminalTab connID={t.id} isActive={activeTabId === t.id} onDisconnect={() => handleDisconnect(t.id, {stopPropagation: ()=>{}} as any)} />
                 </div>
                 <SftpBrowser connID={t.id} />
               </>
             )}
           </div>
        ))}
      </div>
    </div>
  );
}
