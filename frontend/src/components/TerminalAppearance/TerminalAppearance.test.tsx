import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TerminalAppearance } from './TerminalAppearance';

function renderPanel(overrides: Partial<React.ComponentProps<typeof TerminalAppearance>> = {}) {
  const props = {
    isOpen: true,
    onClose: vi.fn(),
    fontStack: "'JetBrains Mono', monospace",
    onFontChange: vi.fn(),
    fontSize: 14,
    onFontSizeChange: vi.fn(),
    themeId: 'omniterm-dark',
    onThemeSelect: vi.fn(),
    onThemeImport: vi.fn(),
    onThemeError: vi.fn(),
    ...overrides,
  };
  render(<TerminalAppearance {...props} />);
  return props;
}

describe('TerminalAppearance', () => {
  it('lists built-in themes and marks the active one', () => {
    renderPanel();
    const active = screen.getByRole('radio', { name: /OmniTerm Dark/i });
    expect(active.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: /Dracula/i })).toBeTruthy();
  });

  it('emits the chosen theme id', () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole('radio', { name: /Nord/i }));
    expect(props.onThemeSelect).toHaveBeenCalledWith('nord');
  });

  it('adjusts text size', () => {
    const props = renderPanel();
    fireEvent.click(screen.getByLabelText('Increase font size'));
    fireEvent.click(screen.getByLabelText('Decrease font size'));
    expect(props.onFontSizeChange).toHaveBeenNthCalledWith(1, 1);
    expect(props.onFontSizeChange).toHaveBeenNthCalledWith(2, -1);
  });

  it('changes the font family', () => {
    const props = renderPanel();
    fireEvent.change(screen.getByLabelText('Font'), {
      target: { value: 'Menlo, monospace' },
    });
    expect(props.onFontChange).toHaveBeenCalledWith('Menlo, monospace');
  });
});
