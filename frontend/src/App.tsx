import { useState, useEffect, useMemo, useCallback } from 'react';
import './App.css';
import VaultUnlock from './components/VaultUnlock';
import Tabs from './components/Tabs';
import SessionSidebar from './components/SessionSidebar';
import NetworkTools from './components/NetworkTools';
import ProfileEditor from './components/ProfileEditor';
import SettingsModal from './components/SettingsModal';
import KeychainView from './components/KeychainView';
import { CommandPalette, type PaletteAction } from './components/CommandPalette';
import { SyncStatusIndicator } from './components/SyncStatusIndicator';
import { TeamsSidebar } from './components/TeamsSidebar/TeamsSidebar';
import {
  Moon,
  Sun,
  Monitor,
  Settings,
  Activity,
  Key,
  Lock as LockIcon,
  TerminalSquare,
  Plus,
} from 'lucide-react';
import { IsUnlocked, Lock } from '../wailsjs/go/main/Vault';
import { LoadProfiles } from '../wailsjs/go/main/Database';
import { main } from '../wailsjs/go/models';
import { applyAccent, DEFAULT_ACCENT } from './lib/accent';

type ActiveView = 'TERMINAL' | 'NETWORK' | 'KEYCHAIN';

export default function App(): JSX.Element {
  const [locked, setLocked] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [activeView, setActiveView] = useState<ActiveView>('TERMINAL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingProfile, setEditingProfile] = useState<main.SessionProfile | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [pendingProfile, setPendingProfile] = useState<main.SessionProfile | null>(null);
  const [profileTrigger, setProfileTrigger] = useState(0);
  const [isPaletteOpen, setIsPaletteOpen] = useState<boolean>(false);
  const [profiles, setProfiles] = useState<main.SessionProfile[]>([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    applyAccent(DEFAULT_ACCENT, theme);
    IsUnlocked().then((unlocked: boolean) => setLocked(!unlocked)).catch(console.error);
  }, [theme]);

  // Load profiles for the command palette; reload when the vault contents change.
  useEffect(() => {
    if (locked) {
      setProfiles([]);
      return;
    }
    LoadProfiles()
      .then((loaded) => setProfiles(loaded ?? []))
      .catch(console.error);
  }, [locked, refreshTrigger]);

  const toggleTheme = useCallback(
    () => setTheme((t) => (t === 'light' ? 'dark' : 'light')),
    [],
  );

  // Suppress the webview's native context menu (Back / Reload / Inspect…) in
  // production builds — it has no place in a desktop app. Text fields keep their
  // menu so copy/paste still works, and dev builds keep it for Inspect Element.
  useEffect(() => {
    if (!import.meta.env.PROD) return undefined;
    const handleContextMenu = (event: MouseEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
    };
    document.addEventListener('contextmenu', handleContextMenu);
    return () => document.removeEventListener('contextmenu', handleContextMenu);
  }, []);

  // Global ⌘K / Ctrl+K opens the palette (only while unlocked).
  useEffect(() => {
    if (locked) return undefined;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsPaletteOpen(true);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [locked]);

  const paletteActions = useMemo<PaletteAction[]>(() => {
    const hosts: PaletteAction[] = profiles.map((p) => ({
      id: p.id,
      type: 'host',
      label: p.name,
      sublabel: p.host,
      icon: <TerminalSquare size={14} />,
      onSelect: () => {
        setPendingProfile(p);
        setProfileTrigger((t) => t + 1);
        setActiveView('TERMINAL');
        setIsPaletteOpen(false);
      },
    }));

    const snippets: PaletteAction[] = profiles.flatMap((p) =>
      (p.macros ?? []).map((macro, i) => ({
        id: `snippet-${p.id}-${i}`,
        type: 'snippet' as const,
        label: macro,
        sublabel: p.name,
        onSelect: () => setIsPaletteOpen(false),
      })),
    );

    const appActions: PaletteAction[] = [
      {
        id: 'action-theme',
        type: 'action',
        label: 'Toggle theme',
        icon: <Sun size={14} />,
        onSelect: () => {
          toggleTheme();
          setIsPaletteOpen(false);
        },
      },
      {
        id: 'action-settings',
        type: 'action',
        label: 'Open settings',
        icon: <Settings size={14} />,
        onSelect: () => {
          setShowSettingsModal(true);
          setIsPaletteOpen(false);
        },
      },
      {
        id: 'action-lock',
        type: 'action',
        label: 'Lock vault',
        icon: <LockIcon size={14} />,
        onSelect: () => {
          Lock().catch(console.error);
          setLocked(true);
          setIsPaletteOpen(false);
        },
      },
      {
        id: 'action-new-connection',
        type: 'action',
        label: 'New connection',
        icon: <Plus size={14} />,
        onSelect: () => {
          setShowAddModal(true);
          setIsPaletteOpen(false);
        },
      },
    ];

    return [...hosts, ...snippets, ...appActions];
  }, [profiles, toggleTheme]);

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
          onEditProfile={(p) => setEditingProfile(p)}
          onSelectProfile={(p) => {
            setActiveView('TERMINAL');
            setPendingProfile(p);
            setProfileTrigger((t) => t + 1);
          }}
        />

        {!locked && <TeamsSidebar />}

        <div className="sidebar-footer">
          <SyncStatusIndicator />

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

        {editingProfile && (
          <ProfileEditor
            profile={editingProfile}
            onClose={() => setEditingProfile(null)}
            onSaved={() => setRefreshTrigger((t) => t + 1)}
          />
        )}

        {showSettingsModal && (
          <SettingsModal onClose={() => setShowSettingsModal(false)} theme={theme} />
        )}
      </div>

      <CommandPalette
        isOpen={isPaletteOpen}
        onClose={() => setIsPaletteOpen(false)}
        actions={paletteActions}
      />
    </div>
  );
}
