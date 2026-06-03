import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import '@xterm/xterm/css/xterm.css';
import SystemMonitorBar from './SystemMonitorBar';

// Import Wails runtime for events
import { EventsOn } from '../../wailsjs/runtime/runtime';
import { WriteInput, ResizePty } from '../../wailsjs/go/main/SshManager';

interface TerminalTabProps {
  connID: string;
  isActive: boolean;
  onDisconnect?: () => void;
}

export default function TerminalTab({ connID, isActive, onDisconnect }: TerminalTabProps) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);

  useEffect(() => {
    if (!terminalRef.current) return;

    const rootStyle = getComputedStyle(document.documentElement);
    const monoFont = rootStyle.getPropertyValue('--font-mono').trim();
    const foreground = rootStyle.getPropertyValue('--text-primary').trim();
    const cursor = rootStyle.getPropertyValue('--accent').trim();

    const term = new Terminal({
      cursorBlink: true,
      fontFamily: monoFont || 'monospace',
      fontSize: 14,
      theme: {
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
  }, [connID]); // DO NOT add onDisconnect to dependency array or it loops

  // When tab becomes active, trigger a refit so xterm renders correctly from background
  useEffect(() => {
    if (isActive && fitAddonRef.current && xtermRef.current) {
        // slight timeout ensures DOM is fully visible first
        setTimeout(() => {
           if (fitAddonRef.current) fitAddonRef.current.fit();
        }, 50);
    }
  }, [isActive]);

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--surface-terminal)' }}>
      <div style={{ flex: 1, padding: 'var(--space-8)', overflow: 'hidden' }} ref={terminalRef} />
      <SystemMonitorBar connID={connID} />
    </div>
  );
}
