import { useRef } from 'react';
import type { ITheme } from '@xterm/xterm';
import { Check, Minus, Plus, Upload } from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { Select } from '../../ui/Select';
import { Button } from '../../ui/Button';
import { loadThemeFromFile } from '../../lib/termThemes';
import { BUILTIN_THEMES, TERM_FONTS, CUSTOM_THEME_ID } from '../../lib/builtinThemes';
import styles from './TerminalAppearance.module.css';

export interface TerminalAppearanceProps {
  isOpen: boolean;
  onClose: () => void;
  fontStack: string;
  onFontChange: (stack: string) => void;
  fontSize: number;
  onFontSizeChange: (delta: -1 | 1) => void;
  themeId: string;
  onThemeSelect: (id: string) => void;
  onThemeImport: (theme: ITheme) => void;
  onThemeError: (msg: string) => void;
}

/** Appearance settings for the terminal: font, text size, and theme presets. */
export function TerminalAppearance({
  isOpen,
  onClose,
  fontStack,
  onFontChange,
  fontSize,
  onFontSizeChange,
  themeId,
  onThemeSelect,
  onThemeImport,
  onThemeError,
}: TerminalAppearanceProps): JSX.Element {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      onThemeImport(await loadThemeFromFile(file));
    } catch (err) {
      onThemeError(err instanceof Error ? err.message : 'Failed to import theme.');
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Terminal Appearance" size="md">
      <div className={styles.section}>
        <Select
          label="Font"
          value={fontStack}
          onChange={(e) => onFontChange(e.target.value)}
          options={TERM_FONTS.map((f) => ({ value: f.stack, label: f.name }))}
        />

        <div className={styles.sizeRow}>
          <span className={styles.label}>Text size</span>
          <div className={styles.stepper}>
            <button
              type="button"
              className={styles.stepBtn}
              onClick={() => onFontSizeChange(-1)}
              aria-label="Decrease font size"
            >
              <Minus size={14} />
            </button>
            <span className={styles.sizeValue} aria-live="polite">{fontSize}</span>
            <button
              type="button"
              className={styles.stepBtn}
              onClick={() => onFontSizeChange(1)}
              aria-label="Increase font size"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.themesHeader}>
          <span className={styles.label}>Themes</span>
          <Button variant="ghost" size="sm" leftIcon={<Upload size={13} />} onClick={() => fileInputRef.current?.click()}>
            Import
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".itermcolors,.json"
            className={styles.hiddenInput}
            onChange={handleFileChange}
            aria-hidden="true"
            tabIndex={-1}
          />
        </div>

        <div className={styles.grid} role="radiogroup" aria-label="Terminal theme">
          {themeId === CUSTOM_THEME_ID && (
            <div className={`${styles.swatch} ${styles.selected}`} role="radio" aria-checked="true">
              <span className={styles.preview} style={{ background: '#111', color: '#0f0' }}>Aa</span>
              <span className={styles.swatchName}>Custom (imported)</span>
              <Check size={14} className={styles.check} />
            </div>
          )}
          {BUILTIN_THEMES.map((t) => {
            const isSelected = t.id === themeId;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`${styles.swatch} ${isSelected ? styles.selected : ''}`}
                onClick={() => onThemeSelect(t.id)}
              >
                <span
                  className={styles.preview}
                  style={{ background: t.theme.background, color: t.theme.green }}
                >
                  <span style={{ color: t.theme.red }}>A</span>
                  <span style={{ color: t.theme.blue }}>a</span>
                  <span style={{ color: t.theme.yellow }}>1</span>
                </span>
                <span className={styles.swatchName}>{t.name}</span>
                {isSelected && <Check size={14} className={styles.check} />}
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
