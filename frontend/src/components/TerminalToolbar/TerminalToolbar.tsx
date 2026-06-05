import { useEffect, useState } from 'react';
import type { ITheme } from '@xterm/xterm';
import { Radio, Palette, Minus, Plus } from 'lucide-react';
import { TerminalAppearance } from '../TerminalAppearance';
import styles from './TerminalToolbar.module.css';

const ERROR_CLEAR_MS = 3000;

export interface TerminalToolbarProps {
  fontSize: number;
  onFontSizeChange: (delta: -1 | 1) => void;
  fontStack: string;
  onFontChange: (stack: string) => void;
  themeId: string;
  onThemeSelect: (id: string) => void;
  isBroadcasting: boolean;
  onBroadcastToggle: () => void;
  onThemeImport: (theme: ITheme) => void;
  onThemeError: (msg: string) => void;
}

export function TerminalToolbar({
  fontSize,
  onFontSizeChange,
  fontStack,
  onFontChange,
  themeId,
  onThemeSelect,
  isBroadcasting,
  onBroadcastToggle,
  onThemeImport,
  onThemeError,
}: TerminalToolbarProps): JSX.Element {
  const [error, setError] = useState<string>('');
  const [isAppearanceOpen, setIsAppearanceOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(''), ERROR_CLEAR_MS);
    return () => window.clearTimeout(id);
  }, [error]);

  const handleThemeError = (msg: string): void => {
    setError(msg);
    onThemeError(msg);
  };

  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Terminal controls">
      <div className={styles.group} role="group" aria-label="Font size">
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => onFontSizeChange(-1)}
          aria-label="Decrease font size"
        >
          <Minus size={14} aria-hidden="true" />
        </button>
        <span className={styles.fontSize} aria-live="polite">
          {fontSize}
        </span>
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => onFontSizeChange(1)}
          aria-label="Increase font size"
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </div>

      <span className={styles.divider} aria-hidden="true" />

      <button
        type="button"
        className={isBroadcasting ? `${styles.toggle} ${styles.toggleActive}` : styles.toggle}
        onClick={onBroadcastToggle}
        aria-pressed={isBroadcasting}
      >
        <Radio size={14} aria-hidden="true" />
        Broadcast {isBroadcasting ? 'ON' : 'OFF'}
      </button>

      <span className={styles.divider} aria-hidden="true" />

      <button type="button" className={styles.toggle} onClick={() => setIsAppearanceOpen(true)}>
        <Palette size={14} aria-hidden="true" />
        Appearance
      </button>

      {error && (
        <span className={styles.error} role="alert">
          {error}
        </span>
      )}

      <TerminalAppearance
        isOpen={isAppearanceOpen}
        onClose={() => setIsAppearanceOpen(false)}
        fontStack={fontStack}
        onFontChange={onFontChange}
        fontSize={fontSize}
        onFontSizeChange={onFontSizeChange}
        themeId={themeId}
        onThemeSelect={onThemeSelect}
        onThemeImport={onThemeImport}
        onThemeError={handleThemeError}
      />
    </div>
  );
}
