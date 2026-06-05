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
  fontFamily: string;
  theme?: ITheme;
  themeId: string;
  isBroadcasting: boolean;
  allConnectedIDs: string[];
  onFontSizeChange: (delta: -1 | 1) => void;
  onFontChange: (stack: string) => void;
  onThemeSelect: (id: string) => void;
  onBroadcastToggle: () => void;
  onThemeImport: (theme: ITheme) => void;
  onThemeError: (msg: string) => void;
  onDisconnect?: () => void;
}

export default function TerminalTab({
  connID,
  isActive,
  fontSize,
  fontFamily,
  theme,
  themeId,
  isBroadcasting,
  allConnectedIDs,
  onFontSizeChange,
  onFontChange,
  onThemeSelect,
  onBroadcastToggle,
  onThemeImport,
  onThemeError,
  onDisconnect,
}: TerminalTabProps): JSX.Element {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const webglAddonRef = useRef<WebglAddon | null>(null);

  // Refs let the stable onData handler read the latest broadcast state without
  // re-subscribing (the setup effect depends on connID only).
  const isBroadcastingRef = useRef<boolean>(isBroadcasting);
  isBroadcastingRef.current = isBroadcasting;
  const allConnectedIDsRef = useRef<string[]>(allConnectedIDs);
  allConnectedIDsRef.current = allConnectedIDs;

  useEffect(() => {
    if (!terminalRef.current) return;

    const rootStyle = getComputedStyle(document.documentElement);
    const foreground = rootStyle.getPropertyValue('--text-primary').trim();
    const cursor = rootStyle.getPropertyValue('--accent').trim();
    // A solid background keeps the WebGL renderer on its fast path; xterm's
    // WebGL addon does not support transparency and falls back to slow repaints
    // when the background is "transparent". The surface colour matches the
    // container behind it, so the result is visually identical.
    const background = rootStyle.getPropertyValue('--surface-terminal').trim() || '#000000';

    const term = new Terminal({
      cursorBlink: true,
      fontFamily: fontFamily || 'monospace',
      fontSize,
      theme: theme ?? {
        background,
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
      webgl.onContextLoss(() => webgl.dispose());
      term.loadAddon(webgl);
      webglAddonRef.current = webgl;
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
      webglAddonRef.current = null;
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

  // Apply live theme changes. Setting options.theme alone leaves already-drawn
  // cells and the WebGL glyph atlas stale, so clear the atlas and force a full
  // repaint — otherwise existing text/background keeps the old colours.
  useEffect(() => {
    const term = xtermRef.current;
    if (!term || !theme) return;
    term.options.theme = theme;
    webglAddonRef.current?.clearTextureAtlas();
    term.refresh(0, term.rows - 1);
  }, [theme]);

  // Apply live font-family changes and refit (glyph width may change). The atlas
  // is keyed by glyph, so clear it to drop stale glyphs in the old font.
  useEffect(() => {
    const term = xtermRef.current;
    if (!term) return;
    term.options.fontFamily = fontFamily || 'monospace';
    webglAddonRef.current?.clearTextureAtlas();
    fitAddonRef.current?.fit();
    term.refresh(0, term.rows - 1);
  }, [fontFamily]);

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--surface-terminal)' }}>
      <TerminalToolbar
        fontSize={fontSize}
        onFontSizeChange={onFontSizeChange}
        fontStack={fontFamily}
        onFontChange={onFontChange}
        themeId={themeId}
        onThemeSelect={onThemeSelect}
        isBroadcasting={isBroadcasting}
        onBroadcastToggle={onBroadcastToggle}
        onThemeImport={onThemeImport}
        onThemeError={onThemeError}
      />
      <div
        style={{
          flex: 1,
          padding: 'var(--space-8)',
          overflow: 'hidden',
          // Match the padding gutter to the terminal background so the whole
          // pane changes colour with the theme (not just the text cells).
          backgroundColor: theme?.background ?? 'var(--surface-terminal)',
        }}
        ref={terminalRef}
      />
      <SystemMonitorBar connID={connID} />
    </div>
  );
}
