import { useState, useEffect } from 'react';
import type { ITheme } from '@xterm/xterm';
import { Terminal, Monitor, X, Play, Plus, ChevronDown, GitBranch, FolderTree } from 'lucide-react';
import TerminalTab from './TerminalTab';
import SftpBrowser from './SftpBrowser';
import { TunnelsPanel } from './TunnelsPanel';
import { TelemetryDashboard, type TelemetrySession } from './TelemetryDashboard';
import { HostKeyPrompt, type HostKeyInfo } from './HostKeyPrompt';
import { Input } from '../ui/Input';
import { PasswordInput } from '../ui/PasswordInput';
import { Button } from '../ui/Button';
import { ConnectWithAuth, Disconnect, AddKnownHost } from '../../wailsjs/go/main/SshManager';
import { LaunchFull as LaunchRdp } from '../../wailsjs/go/main/RdpManager';
import { Launch as LaunchVnc } from '../../wailsjs/go/main/VncManager';
import { main } from '../../wailsjs/go/models';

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
  const [termTheme, setTermTheme] = useState<ITheme | null>(null);
  const [isBroadcasting, setIsBroadcasting] = useState<boolean>(false);
  // Side panels start collapsed; the rail toggles them per session view.
  const [isTunnelsOpen, setIsTunnelsOpen] = useState<boolean>(false);
  const [isSftpOpen, setIsSftpOpen] = useState<boolean>(false);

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
  const handleThemeImport = (theme: ITheme): void => setTermTheme(theme);
  const handleThemeError = (msg: string): void => console.error('Theme import failed:', msg);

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

  const handleHostKeyAccept = async (info: HostKeyInfo) => {
    setHostKeyInfo(null);
    try {
      await AddKnownHost(info.host, info.port, info.keyType, info.keyBase64);
      await doConnect(
        info.tabId,
        info.host,
        info.port,
        info.user,
        info.pass,
        `${info.user}@${info.host}`,
      );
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

  const railButtonStyle = (active: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 36,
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
          <div key={t.id} onClick={() => setActiveTabId(t.id)} style={tabStyle(activeTabId === t.id)}>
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
            {!t.connected ? (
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
                <div style={{ flex: 1, position: 'relative' }}>
                  <TerminalTab
                    connID={t.id}
                    isActive={activeTabId === t.id}
                    fontSize={t.fontSize}
                    theme={termTheme ?? undefined}
                    isBroadcasting={isBroadcasting}
                    allConnectedIDs={tabs
                      .filter((other) => other.connected && other.id !== t.id)
                      .map((other) => other.id)}
                    onFontSizeChange={(delta) => handleFontSizeChange(t.id, delta)}
                    onBroadcastToggle={handleBroadcastToggle}
                    onThemeImport={handleThemeImport}
                    onThemeError={handleThemeError}
                    onDisconnect={() => handleDisconnect(t.id, { stopPropagation: () => {} } as React.MouseEvent)}
                  />
                </div>
                {isTunnelsOpen && <TunnelsPanel connID={t.id} />}
                {isSftpOpen && <SftpBrowser connID={t.id} />}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    flex: 'none',
                    borderLeft: '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--surface-card)',
                    paddingTop: 'var(--space-4)',
                    gap: 'var(--space-4)',
                  }}
                >
                  <button
                    style={railButtonStyle(isTunnelsOpen)}
                    onClick={() => setIsTunnelsOpen((o) => !o)}
                    aria-label="Toggle tunnels panel"
                    aria-pressed={isTunnelsOpen}
                    title="Tunnels"
                  >
                    <GitBranch size={16} />
                  </button>
                  <button
                    style={railButtonStyle(isSftpOpen)}
                    onClick={() => setIsSftpOpen((o) => !o)}
                    aria-label="Toggle file browser panel"
                    aria-pressed={isSftpOpen}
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
          onReject={() => setHostKeyInfo(null)}
        />
      )}
    </div>
  );
}
