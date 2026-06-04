import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import type { ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import '@xterm/xterm/css/xterm.css';
import SystemMonitorBar from './SystemMonitorBar';
import { TerminalToolbar } from './TerminalToolbar';

// Import Wails runtime for events
import { EventsOn } from '../../wailsjs/runtime/runtime';
import { WriteInput, ResizePty } from '../../wailsjs/go/main/SshManager';

interface TerminalTabProps {
  connID: string;
  isActive: boolean;
  fontSize: number;
  theme?: ITheme;
  isBroadcasting: boolean;
  allConnectedIDs: string[];
  onFontSizeChange: (delta: -1 | 1) => void;
  onBroadcastToggle: () => void;
  onThemeImport: (theme: ITheme) => void;
  onThemeError: (msg: string) => void;
  onDisconnect?: () => void;
}

export default function TerminalTab({
  connID,
  isActive,
  fontSize,
  theme,
  isBroadcasting,
  allConnectedIDs,
  onFontSizeChange,
  onBroadcastToggle,
  onThemeImport,
  onThemeError,
  onDisconnect,
}: TerminalTabProps): JSX.Element {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);

  // Refs let the stable onData handler read the latest broadcast state without
  // re-subscribing (the setup effect depends on connID only).
  const isBroadcastingRef = useRef<boolean>(isBroadcasting);
  isBroadcastingRef.current = isBroadcasting;
  const allConnectedIDsRef = useRef<string[]>(allConnectedIDs);
  allConnectedIDsRef.current = allConnectedIDs;

  useEffect(() => {
    if (!terminalRef.current) return;

    const rootStyle = getComputedStyle(document.documentElement);
    const monoFont = rootStyle.getPropertyValue('--font-mono').trim();
    const foreground = rootStyle.getPropertyValue('--text-primary').trim();
    const cursor = rootStyle.getPropertyValue('--accent').trim();

    const term = new Terminal({
      cursorBlink: true,
      fontFamily: monoFont || 'monospace',
      fontSize,
      theme: theme ?? {
        background: 'transparent',
        foreground,
        cursor,
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);

    term.open(terminalRef.current);

    // Try WebGL, fallback to Canvas/DOM if it fails
    try {
      const webgl = new WebglAddon();
      webgl.onContextLoss(e => webgl.dispose());
      term.loadAddon(webgl);
    } catch (e) {
      console.warn("WebGL addon failed to load. Falling back to default renderer.", e);
    }

    fitAddon.fit();
    xtermRef.current = term;
    fitAddonRef.current = fitAddon;

    // Send keystrokes to Backend SSH Manager
    const onDataDisposable = term.onData((data) => {
      WriteInput(connID, data).catch(console.error);
      if (isBroadcastingRef.current) {
        allConnectedIDsRef.current.forEach((id) => WriteInput(id, data).catch(console.error));
      }
    });

    // Listen to Backend SSH output
    const outputListener = EventsOn(`ssh:output:${connID}`, (data: string) => {
      term.write(data);
    });

    const disconnectListener = EventsOn(`ssh:disconnect:${connID}`, () => {
      term.write('\r\n\x1b[31m[Disconnected from server]\x1b[0m\r\n');
      if (onDisconnect) onDisconnect();
    });

    // Handle Resize
    const resizeObserver = new ResizeObserver(() => {
      if (fitAddonRef.current && xtermRef.current) {
        fitAddonRef.current.fit();
        const dims = fitAddonRef.current.proposeDimensions();
        if (dims) {
            ResizePty(connID, dims.rows, dims.cols).catch(console.error);
        }
      }
    });
    resizeObserver.observe(terminalRef.current);

    return () => {
      onDataDisposable.dispose();
      outputListener(); // Unsub in wails v2
      disconnectListener(); // Unsub in wails v2
      resizeObserver.disconnect();
      term.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connID]); // DO NOT add onDisconnect/fontSize/theme here — initial values only; live updates via effects below

  // When tab becomes active, trigger a refit so xterm renders correctly from background
  useEffect(() => {
    if (isActive && fitAddonRef.current && xtermRef.current) {
        // slight timeout ensures DOM is fully visible first
        setTimeout(() => {
           if (fitAddonRef.current) fitAddonRef.current.fit();
        }, 50);
    }
  }, [isActive]);

  // Apply live font-size changes and refit.
  useEffect(() => {
    if (xtermRef.current) {
      xtermRef.current.options.fontSize = fontSize;
      fitAddonRef.current?.fit();
    }
  }, [fontSize]);

  // Apply live theme changes.
  useEffect(() => {
    if (xtermRef.current && theme) {
      xtermRef.current.options.theme = theme;
    }
  }, [theme]);

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--surface-terminal)' }}>
      <TerminalToolbar
        fontSize={fontSize}
        onFontSizeChange={onFontSizeChange}
        isBroadcasting={isBroadcasting}
        onBroadcastToggle={onBroadcastToggle}
        onThemeImport={onThemeImport}
        onThemeError={onThemeError}
      />
      <div style={{ flex: 1, padding: 'var(--space-8)', overflow: 'hidden' }} ref={terminalRef} />
      <SystemMonitorBar connID={connID} />
    </div>
  );
}
