import { useEffect, useRef, useState } from 'react';
import type { ITheme } from '@xterm/xterm';
import { Radio, Palette, Minus, Plus } from 'lucide-react';
import { loadThemeFromFile } from '../../lib/termThemes';
import styles from './TerminalToolbar.module.css';

const ERROR_CLEAR_MS = 3000;

export interface TerminalToolbarProps {
  fontSize: number;
  onFontSizeChange: (delta: -1 | 1) => void;
  isBroadcasting: boolean;
  onBroadcastToggle: () => void;
  onThemeImport: (theme: ITheme) => void;
  onThemeError: (msg: string) => void;
}

export function TerminalToolbar({
  fontSize,
  onFontSizeChange,
  isBroadcasting,
  onBroadcastToggle,
  onThemeImport,
  onThemeError,
}: TerminalToolbarProps): JSX.Element {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(''), ERROR_CLEAR_MS);
    return () => window.clearTimeout(id);
  }, [error]);

  const handleImportClick = (): void => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const theme = await loadThemeFromFile(file);
      setError('');
      onThemeImport(theme);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to import theme.';
      setError(msg);
      onThemeError(msg);
    }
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

      <button type="button" className={styles.toggle} onClick={handleImportClick}>
        <Palette size={14} aria-hidden="true" />
        Import Theme
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".itermcolors,.json"
        className={styles.hiddenInput}
        onChange={handleFileChange}
        aria-hidden="true"
        tabIndex={-1}
      />

      {error && (
        <span className={styles.error} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
