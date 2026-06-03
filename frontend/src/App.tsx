import { useState, useEffect } from 'react';
import './App.css';
import VaultUnlock from './components/VaultUnlock';
import Tabs from './components/Tabs';
import SessionSidebar from './components/SessionSidebar';
import NetworkTools from './components/NetworkTools';
import ProfileEditor from './components/ProfileEditor';
import SettingsModal from './components/SettingsModal';
import KeychainView from './components/KeychainView';
import { Moon, Sun, Monitor, Settings, Activity, Key } from 'lucide-react';
import { IsUnlocked } from '../wailsjs/go/main/Vault';
import { main } from '../wailsjs/go/models';
import { applyAccent, DEFAULT_ACCENT } from './lib/accent';

type ActiveView = 'TERMINAL' | 'NETWORK' | 'KEYCHAIN';

export default function App(): JSX.Element {
  const [locked, setLocked] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [activeView, setActiveView] = useState<ActiveView>('TERMINAL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [pendingProfile, setPendingProfile] = useState<main.SessionProfile | null>(null);
  const [profileTrigger, setProfileTrigger] = useState(0);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    applyAccent(DEFAULT_ACCENT, theme);
    IsUnlocked().then((unlocked: boolean) => setLocked(!unlocked)).catch(console.error);
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));

  const iconColor = (view: ActiveView) =>
    activeView === view ? 'var(--accent)' : 'var(--text-muted)';

  return (
    <div className="app-container">
      {/* Sidebar */}
      <div className="sidebar">
        <div
          className="sidebar-header"
          style={{ cursor: 'pointer' }}
          onClick={() => setActiveView('TERMINAL')}
        >
          <Monitor size={20} style={{ marginRight: 'var(--space-8)', color: iconColor('TERMINAL') }} />
          OmniTerm
        </div>

        <SessionSidebar
          refreshTrigger={refreshTrigger}
          onNewProfile={() => setShowAddModal(true)}
          onSelectProfile={(p) => {
            setActiveView('TERMINAL');
            setPendingProfile(p);
            setProfileTrigger((t) => t + 1);
          }}
        />

        <div className="sidebar-footer">
          <button className="theme-toggle" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <div style={{ display: 'flex', gap: 'var(--space-16)', alignItems: 'center' }}>
            <div
              role="button"
              aria-label="Keychain"
              style={{ cursor: 'pointer', color: iconColor('KEYCHAIN'), display: 'flex' }}
              onClick={() => setActiveView('KEYCHAIN')}
            >
              <Key size={18} />
            </div>
            <div
              role="button"
              aria-label="Network tools"
              style={{ cursor: 'pointer', color: iconColor('NETWORK'), display: 'flex' }}
              onClick={() => setActiveView('NETWORK')}
            >
              <Activity size={20} />
            </div>
            <div
              role="button"
              aria-label="Settings"
              style={{ cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}
              onClick={() => setShowSettingsModal(true)}
            >
              <Settings size={20} />
            </div>
          </div>
        </div>
      </div>

      {/* Main panel */}
      <div className="main-content">
        {activeView === 'NETWORK' && <NetworkTools />}
        {activeView === 'KEYCHAIN' && <KeychainView />}
        {activeView === 'TERMINAL' && (
          <Tabs pendingProfile={pendingProfile} profileTrigger={profileTrigger} />
        )}

        {locked && (
          <VaultUnlock
            onUnlock={() => {
              setLocked(false);
              setRefreshTrigger((t) => t + 1);
            }}
          />
        )}

        {showAddModal && (
          <ProfileEditor
            onClose={() => setShowAddModal(false)}
            onSaved={() => setRefreshTrigger((t) => t + 1)}
          />
        )}

        {showSettingsModal && (
          <SettingsModal onClose={() => setShowSettingsModal(false)} theme={theme} />
        )}
      </div>
    </div>
  );
}
