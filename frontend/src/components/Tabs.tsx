import { useState, useEffect } from 'react';
import type { ITheme } from '@xterm/xterm';
import { Terminal, Monitor, X, Play, Plus, ChevronDown, GitBranch, FolderTree, Copy, Pencil } from 'lucide-react';
import TerminalTab from './TerminalTab';
import SftpBrowser from './SftpBrowser';
import { TunnelsPanel } from './TunnelsPanel';
import { TelemetryDashboard, type TelemetrySession } from './TelemetryDashboard';
import { HostKeyPrompt, type HostKeyInfo } from './HostKeyPrompt';
import { ConnectionProgress } from './ConnectionProgress';
import { Input } from '../ui/Input';
import { PasswordInput } from '../ui/PasswordInput';
import { Button } from '../ui/Button';
import { PromptModal } from '../ui/PromptModal';
import { ConnectWithAuth, Disconnect, AddKnownHost, TrustKeyOnce } from '../../wailsjs/go/main/SshManager';
import { LaunchFull as LaunchRdp } from '../../wailsjs/go/main/RdpManager';
import { Launch as LaunchVnc } from '../../wailsjs/go/main/VncManager';
import { main } from '../../wailsjs/go/models';
import {
  DEFAULT_FONT_STACK,
  DEFAULT_THEME_ID,
  CUSTOM_THEME_ID,
  getThemeById,
} from '../lib/builtinThemes';

const TAB_MIN_WIDTH = 150;
const TAB_MAX_WIDTH = 220;

interface TabsProps {
  pendingProfile?: main.SessionProfile | null;
  profileTrigger?: number;
}

export interface TabSession {
  id: string;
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
  fontSize: number;
}

/** Which side panel (if any) is currently shown next to the terminal. */
type SidePanel = 'tunnels' | 'sftp' | null;

// The rail is the only side element kept in layout flow; the active panel is an
// overlay drawer docked to its left edge. Keeping the terminal's width constant
// means toggling a panel never resizes the PTY (no SIGWINCH / shell redraw).
const SIDE_RAIL_WIDTH = 40;

const UNKNOWN_HOST_PREFIX = 'UNKNOWN_HOST:';
const DEFAULT_FONT_SIZE = 14;
const FONT_SIZE_MIN = 8;
const FONT_SIZE_MAX = 28;

function parseUnknownHost(
  errStr: string,
  host: string,
  port: number,
  user: string,
  pass: string,
  tabId: string,
): HostKeyInfo | null {
  const idx = errStr.indexOf(UNKNOWN_HOST_PREFIX);
  if (idx === -1) return null;
  const parts = errStr.slice(idx + UNKNOWN_HOST_PREFIX.length).split('|');
  if (parts.length < 4) return null;
  const [hostname, keyType, keyBase64, fingerprint] = parts;
  return { tabId, host, port, user, pass, hostname, keyType, keyBase64, fingerprint };
}

export default function Tabs({ pendingProfile, profileTrigger }: TabsProps): JSX.Element {
  const [tabs, setTabs] = useState<TabSession[]>([
    { id: 'quick', type: 'QUICK', title: 'New Connection', connected: false, connecting: false, host: '127.0.0.1', port: '22', user: 'root', pass: '', fontSize: DEFAULT_FONT_SIZE },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('quick');
  const [hostKeyInfo, setHostKeyInfo] = useState<HostKeyInfo | null>(null);
  const [isDashboardOpen, setIsDashboardOpen] = useState<boolean>(false);
  // Terminal appearance is global to all sessions (matches the imported-theme
  // model). Defaults come from the built-in theme/font sets.
  const [termTheme, setTermTheme] = useState<ITheme | null>(getThemeById(DEFAULT_THEME_ID) ?? null);
  const [termThemeId, setTermThemeId] = useState<string>(DEFAULT_THEME_ID);
  const [termFontStack, setTermFontStack] = useState<string>(DEFAULT_FONT_STACK);
  const [isBroadcasting, setIsBroadcasting] = useState<boolean>(false);
  // One side panel is shown at a time (or none). The rail toggles between them;
  // keeping it exclusive avoids cramping the terminal with two fixed columns.
  const [activeSidePanel, setActiveSidePanel] = useState<SidePanel>(null);
  const [isSftpFullscreen, setIsSftpFullscreen] = useState<boolean>(false);

  const toggleSidePanel = (panel: Exclude<SidePanel, null>): void =>
    setActiveSidePanel((current) => (current === panel ? null : panel));

  const setTabField = (id: string, updates: Partial<TabSession>) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...updates } : t)));
  };

  const handleFontSizeChange = (id: string, delta: -1 | 1): void => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, fontSize: Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, t.fontSize + delta)) }
          : t,
      ),
    );
  };

  const handleBroadcastToggle = (): void => setIsBroadcasting((prev) => !prev);
  const handleThemeImport = (theme: ITheme): void => {
    setTermTheme(theme);
    setTermThemeId(CUSTOM_THEME_ID);
  };
  const handleThemeError = (msg: string): void => console.error('Theme import failed:', msg);
  const handleThemeSelect = (id: string): void => {
    const next = getThemeById(id);
    if (!next) return;
    setTermTheme(next);
    setTermThemeId(id);
  };
  const handleFontChange = (stack: string): void => setTermFontStack(stack);

  const doConnect = async (
    tabId: string,
    host: string,
    port: number,
    user: string,
    pass: string,
    title: string,
    authType = 'password',
    keyId = '',
    jumpHost = '',
  ): Promise<void> => {
    setTabField(tabId, { connecting: true, error: '' });
    const credential = authType === 'key' ? keyId : pass;
    try {
      const connID = await ConnectWithAuth(host, port, user, authType, credential, jumpHost);
      setTabs((prev) =>
        prev.map((t) =>
          t.id === tabId
            ? { ...t, id: connID, connected: true, connecting: false, title }
            : t,
        ),
      );
      setActiveTabId(connID);
    } catch (err: unknown) {
      const msg = String(err);
      const hkInfo = parseUnknownHost(msg, host, port, user, credential, tabId);
      if (hkInfo) {
        setTabField(tabId, { connecting: false });
        setHostKeyInfo(hkInfo);
      } else {
        setTabField(tabId, { connecting: false, error: msg });
      }
    }
  };

  useEffect(() => {
    if (!pendingProfile || !profileTrigger) return;

    if (pendingProfile.type === 'RDP') {
      LaunchRdp(
        pendingProfile.host,
        pendingProfile.port,
        pendingProfile.username,
        pendingProfile.password ?? '',
        1280,
        800,
      ).catch(console.error);
      return;
    }

    if (pendingProfile.type === 'VNC') {
      LaunchVnc(pendingProfile.host, pendingProfile.port, pendingProfile.password ?? '').catch(
        console.error,
      );
      return;
    }

    const tempId = `temp-${Date.now()}`;
    setTabs((prev) => [
      ...prev,
      { id: tempId, type: 'SSH', profile: pendingProfile, title: 'Connecting…', connected: false, connecting: true, fontSize: DEFAULT_FONT_SIZE },
    ]);
    setActiveTabId(tempId);

    doConnect(
      tempId,
      pendingProfile.host,
      pendingProfile.port,
      pendingProfile.username,
      pendingProfile.password ?? '',
      `${pendingProfile.username}@${pendingProfile.host}`,
      pendingProfile.auth_type ?? 'password',
      pendingProfile.key_id ?? '',
      pendingProfile.jump_host ?? '',
    );
  }, [profileTrigger]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleQuickConnect = async (id: string, e: React.FormEvent) => {
    e.preventDefault();
    const tab = tabs.find((t) => t.id === id);
    if (!tab) return;
    await doConnect(
      id,
      tab.host ?? '127.0.0.1',
      parseInt(tab.port ?? '22', 10),
      tab.user ?? 'root',
      tab.pass ?? '',
      `${tab.user}@${tab.host}`,
    );
  };

  const resumeAfterHostKey = async (info: HostKeyInfo) => {
    await doConnect(
      info.tabId,
      info.host,
      info.port,
      info.user,
      info.pass,
      `${info.user}@${info.host}`,
    );
  };

  // Trust permanently: persist the key to known-hosts, then connect.
  const handleHostKeyAccept = async (info: HostKeyInfo) => {
    setHostKeyInfo(null);
    try {
      await AddKnownHost(info.host, info.port, info.keyType, info.keyBase64);
      await resumeAfterHostKey(info);
    } catch (err: unknown) {
      setTabField(info.tabId, { error: String(err) });
    }
  };

  // Connect once: trust the key for this app session only (not persisted).
  const handleHostKeyConnectOnce = async (info: HostKeyInfo) => {
    setHostKeyInfo(null);
    try {
      await TrustKeyOnce(info.host, info.port, info.keyBase64);
      await resumeAfterHostKey(info);
    } catch (err: unknown) {
      setTabField(info.tabId, { error: String(err) });
    }
  };

  const handleDisconnect = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await Disconnect(id);
    } catch (_) { /* ignore */ }

    setTabs((prev) => {
      const filtered = prev.filter((t) => t.id !== id);
      if (activeTabId === id) {
        if (filtered.length > 0) {
          setActiveTabId(filtered[filtered.length - 1].id);
        } else {
          const freshId = `quick-${Date.now()}`;
          filtered.push({
            id: freshId, type: 'QUICK', title: 'New Connection',
            connected: false, connecting: false,
            host: '127.0.0.1', port: '22', user: 'root', pass: '', fontSize: DEFAULT_FONT_SIZE,
          });
          setActiveTabId(freshId);
        }
      }
      return filtered;
    });
  };

  const spawnQuickTab = () => {
    const freshId = `quick-${Date.now()}`;
    setTabs((prev) => [
      ...prev,
      { id: freshId, type: 'QUICK', title: 'New Connection', connected: false, connecting: false, host: '127.0.0.1', port: '22', user: 'root', pass: '', fontSize: DEFAULT_FONT_SIZE },
    ]);
    setActiveTabId(freshId);
  };

  // Open a new tab connected with the same parameters as an existing one.
  const duplicateTab = (source: TabSession): void => {
    const tempId = `temp-${Date.now()}`;
    setTabs((prev) => [
      ...prev,
      {
        id: tempId, type: source.type, profile: source.profile, title: 'Connecting…',
        connected: false, connecting: true, fontSize: DEFAULT_FONT_SIZE,
        host: source.host, port: source.port, user: source.user, pass: source.pass,
      },
    ]);
    setActiveTabId(tempId);
    if (source.profile) {
      doConnect(
        tempId, source.profile.host, source.profile.port, source.profile.username,
        source.profile.password ?? '', `${source.profile.username}@${source.profile.host}`,
        source.profile.auth_type ?? 'password', source.profile.key_id ?? '', source.profile.jump_host ?? '',
      );
    } else {
      doConnect(
        tempId, source.host ?? '127.0.0.1', parseInt(source.port ?? '22', 10),
        source.user ?? 'root', source.pass ?? '', `${source.user}@${source.host}`,
      );
    }
  };

  const renameTab = (id: string, title: string): void => {
    setTabField(id, { title });
    setRenamingTabId(null);
  };

  // Right-click tab menu state.
  const [tabMenu, setTabMenu] = useState<{ tabId: string; x: number; y: number } | null>(null);
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);

  useEffect(() => {
    if (!tabMenu) return undefined;
    const close = (): void => setTabMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('resize', close);
    };
  }, [tabMenu]);

  const menuTab = tabMenu ? tabs.find((t) => t.id === tabMenu.tabId) : null;
  const renamingTab = renamingTabId ? tabs.find((t) => t.id === renamingTabId) : null;

  const tabBarStyle: React.CSSProperties = {
    display: 'flex',
    borderBottom: '1px solid var(--border-subtle)',
    backgroundColor: 'var(--surface-card)',
    paddingTop: 'var(--space-8)',
    paddingLeft: 'var(--space-8)',
    gap: 'var(--space-4)',
    overflowX: 'auto',
  };

  const tabStyle = (active: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-8)',
    padding: 'var(--space-8) var(--space-16)',
    backgroundColor: active ? 'var(--surface-base)' : 'transparent',
    borderTopLeftRadius: 'var(--radius-md)',
    borderTopRightRadius: 'var(--radius-md)',
    border: active ? '1px solid var(--border-subtle)' : '1px solid transparent',
    borderBottom: 'none',
    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
    fontSize: 'var(--font-size-sm)',
    cursor: 'pointer',
    minWidth: TAB_MIN_WIDTH,
    maxWidth: TAB_MAX_WIDTH,
  });

  const tabMenuItemStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-8)',
    width: '100%',
    padding: 'var(--space-8) var(--space-12)',
    background: 'transparent',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-secondary)',
    fontSize: 'var(--font-size-sm)',
    fontFamily: 'var(--font-ui)',
    cursor: 'pointer',
    textAlign: 'left',
  };

  const railButtonStyle = (active: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: 36,
    background: active ? 'var(--surface-base)' : 'transparent',
    border: 'none',
    borderLeft: active ? '2px solid var(--accent)' : '2px solid transparent',
    color: active ? 'var(--accent)' : 'var(--text-muted)',
    cursor: 'pointer',
  });

  const activeSessions: TelemetrySession[] = tabs
    .filter((t) => t.connected)
    .map((t) => ({ connID: t.id, hostname: t.host ?? t.title }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Tab bar */}
      <div style={tabBarStyle}>
        {tabs.map((t) => (
          <div
            key={t.id}
            onClick={() => setActiveTabId(t.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              setActiveTabId(t.id);
              setTabMenu({ tabId: t.id, x: e.clientX, y: e.clientY });
            }}
            style={tabStyle(activeTabId === t.id)}
          >
            <Monitor size={14} color={t.connected ? 'var(--status-connected)' : 'var(--accent)'} />
            <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {t.title}
            </span>
            <span
              style={{ opacity: 0.5, display: 'flex', cursor: 'pointer', marginLeft: 'var(--space-6)' }}
              onClick={(e) => handleDisconnect(t.id, e)}
            >
              <X size={14} />
            </span>
          </div>
        ))}
        <div
          onClick={spawnQuickTab}
          style={{ display: 'flex', alignItems: 'center', padding: 'var(--space-8)', cursor: 'pointer', color: 'var(--accent)' }}
        >
          <Plus size={18} />
        </div>
      </div>

      {activeSessions.length > 0 && (
        <div style={{ borderBottom: '1px solid var(--border-subtle)', backgroundColor: 'var(--surface-card)' }}>
          <button
            onClick={() => setIsDashboardOpen((o) => !o)}
            style={{
              display: 'flex', alignItems: 'center', gap: 'var(--space-4)',
              width: '100%', padding: 'var(--space-4) var(--space-12)',
              background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--text-secondary)', fontSize: 'var(--font-size-xs)',
              fontFamily: 'var(--font-ui)',
            }}
            aria-expanded={isDashboardOpen}
          >
            <ChevronDown
              size={12}
              style={{ transition: 'transform var(--duration-base)', transform: isDashboardOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
            />
            Telemetry
          </button>
          {isDashboardOpen && <TelemetryDashboard sessions={activeSessions} />}
        </div>
      )}

      {/* Tab content */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {tabs.map((t) => (
          <div
            key={t.id}
            style={{
              display: activeTabId === t.id ? 'flex' : 'none',
              position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            }}
          >
            {t.connecting ? (
              <ConnectionProgress
                title={`${t.profile?.username ?? t.user ?? ''}@${t.profile?.host ?? t.host ?? ''}`}
                host={t.profile?.host ?? t.host ?? ''}
                port={t.profile?.port ?? parseInt(t.port ?? '22', 10)}
                user={t.profile?.username ?? t.user ?? ''}
              />
            ) : !t.connected ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div
                  style={{
                    width: 420,
                    backgroundColor: 'var(--surface-panel)',
                    padding: 'var(--space-24)',
                    borderRadius: 'var(--radius-lg)',
                    border: '1px solid var(--border-subtle)',
                    boxShadow: 'var(--shadow-2)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 'var(--space-16)',
                  }}
                >
                  <h2
                    style={{
                      margin: 0,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--space-8)',
                      color: t.error ? 'var(--danger)' : 'var(--text-primary)',
                      fontSize: 'var(--font-size-lg)',
                      fontWeight: 'var(--font-weight-semibold)',
                    }}
                  >
                    <Terminal size={22} color={t.error ? 'var(--danger)' : 'var(--accent)'} />
                    {t.error ? 'Connection Failed' : 'Quick Connect'}
                  </h2>

                  <form
                    onSubmit={(e) => handleQuickConnect(t.id, e)}
                    style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-12)' }}
                  >
                    <div style={{ display: 'flex', gap: 'var(--space-8)' }}>
                      <Input
                        placeholder="Host / IP"
                        value={t.host}
                        onChange={(e) => setTabField(t.id, { host: e.target.value })}
                        required
                        disabled={t.connecting}
                        style={{ flex: 3 }}
                      />
                      <Input
                        placeholder="Port"
                        type="number"
                        value={t.port}
                        onChange={(e) => setTabField(t.id, { port: e.target.value })}
                        required
                        disabled={t.connecting}
                        style={{ flex: 1 }}
                      />
                    </div>
                    <Input
                      placeholder="Username"
                      value={t.user}
                      onChange={(e) => setTabField(t.id, { user: e.target.value })}
                      required
                      disabled={t.connecting}
                    />
                    <PasswordInput
                      placeholder="Password"
                      value={t.pass}
                      onChange={(e) => setTabField(t.id, { pass: e.target.value })}
                      disabled={t.connecting}
                    />

                    {t.error && (
                      <p
                        role="alert"
                        style={{ margin: 0, color: 'var(--danger)', fontSize: 'var(--font-size-sm)' }}
                      >
                        {t.error}
                      </p>
                    )}

                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      isLoading={t.connecting}
                      leftIcon={<Play size={16} />}
                      style={{ width: '100%' }}
                    >
                      Connect Now
                    </Button>
                  </form>
                </div>
              </div>
            ) : (
              <>
                <div style={{ flex: 1, minWidth: 0, position: 'relative', overflow: 'hidden' }}>
                  <TerminalTab
                    connID={t.id}
                    isActive={activeTabId === t.id}
                    fontSize={t.fontSize}
                    fontFamily={termFontStack}
                    theme={termTheme ?? undefined}
                    themeId={termThemeId}
                    isBroadcasting={isBroadcasting}
                    allConnectedIDs={tabs
                      .filter((other) => other.connected && other.id !== t.id)
                      .map((other) => other.id)}
                    onFontSizeChange={(delta) => handleFontSizeChange(t.id, delta)}
                    onFontChange={handleFontChange}
                    onThemeSelect={handleThemeSelect}
                    onBroadcastToggle={handleBroadcastToggle}
                    onThemeImport={handleThemeImport}
                    onThemeError={handleThemeError}
                    onDisconnect={() => handleDisconnect(t.id, { stopPropagation: () => {} } as React.MouseEvent)}
                  />
                </div>
                {/* Overlay drawer — docked left of the rail, floating over the
                    terminal so opening/closing it never resizes the PTY. */}
                {activeSidePanel !== null && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      // SFTP can expand to fill the whole view; otherwise the
                      // drawer is docked to the left of the rail.
                      left: activeSidePanel === 'sftp' && isSftpFullscreen ? 0 : undefined,
                      right: SIDE_RAIL_WIDTH,
                      zIndex: 5,
                      display: 'flex',
                      boxShadow: 'var(--shadow-2)',
                    }}
                  >
                    {activeSidePanel === 'tunnels' && <TunnelsPanel connID={t.id} />}
                    {activeSidePanel === 'sftp' && (
                      <SftpBrowser
                        connID={t.id}
                        isFullscreen={isSftpFullscreen}
                        onToggleFullscreen={() => setIsSftpFullscreen((f) => !f)}
                      />
                    )}
                  </div>
                )}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    flex: 'none',
                    width: SIDE_RAIL_WIDTH,
                    borderLeft: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--surface-card)',
                    paddingTop: 'var(--space-4)',
                    gap: 'var(--space-4)',
                  }}
                >
                  <button
                    style={railButtonStyle(activeSidePanel === 'tunnels')}
                    onClick={() => toggleSidePanel('tunnels')}
                    aria-label="Toggle tunnels panel"
                    aria-pressed={activeSidePanel === 'tunnels'}
                    title="Tunnels"
                  >
                    <GitBranch size={16} />
                  </button>
                  <button
                    style={railButtonStyle(activeSidePanel === 'sftp')}
                    onClick={() => toggleSidePanel('sftp')}
                    aria-label="Toggle file browser panel"
                    aria-pressed={activeSidePanel === 'sftp'}
                    title="Files (SFTP)"
                  >
                    <FolderTree size={16} />
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {hostKeyInfo && (
        <HostKeyPrompt
          info={hostKeyInfo}
          onAccept={handleHostKeyAccept}
          onConnectOnce={handleHostKeyConnectOnce}
          onReject={() => setHostKeyInfo(null)}
        />
      )}

      {tabMenu && menuTab && (
        <div
          role="menu"
          style={{
            position: 'fixed',
            top: tabMenu.y,
            left: tabMenu.x,
            zIndex: 50,
            minWidth: 180,
            padding: 'var(--space-4)',
            backgroundColor: 'var(--surface-panel)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-2)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            role="menuitem"
            style={tabMenuItemStyle}
            onClick={() => { duplicateTab(menuTab); setTabMenu(null); }}
          >
            <Copy size={14} /> Duplicate
          </button>
          <button
            role="menuitem"
            style={tabMenuItemStyle}
            onClick={() => { setRenamingTabId(menuTab.id); setTabMenu(null); }}
          >
            <Pencil size={14} /> Rename
          </button>
          <button
            role="menuitem"
            style={{ ...tabMenuItemStyle, color: 'var(--danger)' }}
            onClick={() => {
              handleDisconnect(menuTab.id, { stopPropagation: () => {} } as React.MouseEvent);
              setTabMenu(null);
            }}
          >
            <X size={14} /> Close
          </button>
        </div>
      )}

      <PromptModal
        isOpen={renamingTab !== null}
        title="Rename tab"
        label="Tab name"
        defaultValue={renamingTab?.title ?? ''}
        confirmLabel="Rename"
        onSubmit={(title) => renamingTabId && renameTab(renamingTabId, title)}
        onCancel={() => setRenamingTabId(null)}
      />
    </div>
  );
}
