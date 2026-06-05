import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TerminalToolbar } from './TerminalToolbar';

function renderToolbar(overrides: Partial<React.ComponentProps<typeof TerminalToolbar>> = {}) {
  const props = {
    fontSize: 14,
    onFontSizeChange: vi.fn(),
    fontStack: "'JetBrains Mono', monospace",
    onFontChange: vi.fn(),
    themeId: 'omniterm-dark',
    onThemeSelect: vi.fn(),
    isBroadcasting: false,
    onBroadcastToggle: vi.fn(),
    onThemeImport: vi.fn(),
    onThemeError: vi.fn(),
    ...overrides,
  };
  render(<TerminalToolbar {...props} />);
  return props;
}

describe('TerminalToolbar', () => {
  it('shows the current font size', () => {
    renderToolbar({ fontSize: 18 });
    expect(screen.getByText('18')).toBeTruthy();
  });

  it('emits a -1 delta on decrease and +1 on increase', () => {
    const props = renderToolbar();
    fireEvent.click(screen.getByLabelText('Decrease font size'));
    fireEvent.click(screen.getByLabelText('Increase font size'));
    expect(props.onFontSizeChange).toHaveBeenNthCalledWith(1, -1);
    expect(props.onFontSizeChange).toHaveBeenNthCalledWith(2, 1);
  });

  it('reflects broadcast state via aria-pressed and label', () => {
    renderToolbar({ isBroadcasting: true });
    const toggle = screen.getByRole('button', { name: /broadcast on/i });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });

  it('toggles broadcast when pressed', () => {
    const props = renderToolbar();
    fireEvent.click(screen.getByRole('button', { name: /broadcast off/i }));
    expect(props.onBroadcastToggle).toHaveBeenCalledTimes(1);
  });
});
