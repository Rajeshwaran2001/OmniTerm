import { useState, useEffect } from 'react';
import './App.css';
import VaultUnlock from './components/VaultUnlock';
import Tabs from './components/Tabs';
import SessionSidebar from './components/SessionSidebar';
import NetworkTools from './components/NetworkTools';
import AddConnectionModal from './components/AddConnectionModal';
import SettingsModal from './components/SettingsModal';
import { Moon, Sun, Monitor, Settings, Activity } from 'lucide-react';
import { IsUnlocked } from '../wailsjs/go/main/Vault';
import { main } from '../wailsjs/go/models'; // Check if locked on launch
import { applyAccent, DEFAULT_ACCENT } from './lib/accent';

export default function App() {
  const [locked, setLocked] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [activeView, setActiveView] = useState<'TERMINAL'|'NETWORK'>('TERMINAL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [pendingProfile, setPendingProfile] = useState<main.SessionProfile | null>(null);
  const [profileTrigger, setProfileTrigger] = useState(0);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    // Accent is a constant for now; persisting a user choice through the Go
    // vault is out of scope here (UI-1). Derive coherent AA-safe shades.
    applyAccent(DEFAULT_ACCENT, theme);

    IsUnlocked().then((unlocked: boolean) => setLocked(!unlocked)).catch(console.error);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(t => t === 'light' ? 'dark' : 'light');
  };

  return (
    <div className="app-container">
      {/* Sidebar */}
      <div className="sidebar">
        <div className="sidebar-header" style={{ cursor: 'pointer' }} onClick={() => setActiveView('TERMINAL')}>
           <Monitor size={20} style={{ marginRight: '10px', color: activeView === 'TERMINAL' ? 'var(--accent-color)' : 'var(--text-muted)' }} />
           OmniTerm
        </div>
        
        <SessionSidebar 
           refreshTrigger={refreshTrigger} 
           onNewProfile={() => setShowAddModal(true)} 
           onSelectProfile={(p) => {
              setActiveView('TERMINAL');
              setPendingProfile(p);
              setProfileTrigger(t => t + 1);
           }} 
        />
        
        <div className="sidebar-footer">
          <button className="theme-toggle" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          
          <div style={{ display: 'flex', gap: '15px' }}>
            <div style={{ cursor: 'pointer', color: activeView === 'NETWORK' ? 'var(--accent-color)' : 'var(--text-muted)' }} onClick={() => setActiveView('NETWORK')}>
              <Activity size={20} />
            </div>
            <div style={{ cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => setShowSettingsModal(true)}>
              <Settings size={20} />
            </div>
          </div>
        </div>
      </div>

      {/* Main Panel */}
      <div className="main-content">
        {activeView === 'NETWORK' ? <NetworkTools /> : <Tabs pendingProfile={pendingProfile} profileTrigger={profileTrigger} />}
        
        {locked && (
          <VaultUnlock onUnlock={() => {
            setLocked(false);
            setRefreshTrigger(t => t + 1);
          }} />
        )}
        {showAddModal && <AddConnectionModal onClose={() => setShowAddModal(false)} onSaved={() => setRefreshTrigger(t => t + 1)} />}
        {showSettingsModal && <SettingsModal onClose={() => setShowSettingsModal(false)} theme={theme} />}
      </div>
    </div>
  );
}
